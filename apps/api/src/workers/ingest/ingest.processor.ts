import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { sql, eq, and } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type Redis from 'ioredis';
import { DRIZZLE } from '../../infra/database/database.module';
import { REDIS } from '../../infra/redis/redis.module';
import * as schema from '../../db/schema';
import { NormalizerService } from '../../messages/normalizer.service';
import { ContactsService } from '../../contacts/contacts.service';
import { AssignmentService } from '../../conversations/assignment.service';
import { withJobTraceContext } from '../../infra/otel-propagation';

interface IngestJobData {
  eventId: string;
  traceContext?: Record<string, string>;
}

@Processor('ingest.webhook.line', { concurrency: 30 })
export class IngestProcessor extends WorkerHost {
  private readonly logger = new Logger(IngestProcessor.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly normalizer: NormalizerService,
    private readonly contacts: ContactsService,
    private readonly assignment: AssignmentService,
    @InjectQueue('attachments.fetch') private readonly attachmentQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<IngestJobData>): Promise<void> {
    return withJobTraceContext(job.data.traceContext, 'ingest.process', () => this._process(job));
  }

  private async _process(job: Job<IngestJobData>): Promise<void> {
    const { eventId } = job.data;

    // Load event — skip if already processed (defensive idempotency)
    const [event] = await this.db
      .select()
      .from(schema.inboundEvents)
      .where(eq(schema.inboundEvents.id, eventId))
      .limit(1);

    if (!event) {
      this.logger.warn(`IngestProcessor: event ${eventId} not found, skipping`);
      return;
    }
    if (event.processedAt) {
      this.logger.debug(`IngestProcessor: event ${eventId} already processed, skipping`);
      return;
    }
    if (!event.signatureValid) {
      this.logger.warn(`IngestProcessor: event ${eventId} has invalid signature, marking processed`);
      await this.db.update(schema.inboundEvents)
        .set({ processedAt: new Date(), processingError: 'invalid_signature' })
        .where(eq(schema.inboundEvents.id, eventId));
      return;
    }
    if (!event.tenantId || !event.channelId) {
      this.logger.warn(`IngestProcessor: event ${eventId} missing tenantId/channelId`);
      return;
    }

    const rawEvent = event.rawPayload as Record<string, unknown>;
    const normalized = this.normalizer.normalize(rawEvent as Parameters<NormalizerService['normalize']>[0]);

    let messageId: string | undefined;
    let convId: string | undefined;

    try {
      await (this.db as unknown as { transaction: (fn: (tx: PostgresJsDatabase<typeof schema>) => Promise<void>) => Promise<void> }).transaction(async (tx) => {
        // 1. Upsert contact
        const contact = await this.contacts.upsertFromLineSource(tx, {
          tenantId: event.tenantId!,
          channelId: event.channelId!,
          rawPayload: event.rawPayload,
        });

        // 2. Find or create open conversation
        const [existingConv] = await tx
          .select()
          .from(schema.conversations)
          .where(and(
            eq(schema.conversations.channelId, event.channelId!),
            eq(schema.conversations.contactId, contact.id),
            eq(schema.conversations.status, 'open'),
          ))
          .limit(1);

        let conv: typeof schema.conversations.$inferSelect;
        if (existingConv) {
          conv = existingConv;
        } else {
          const [newConv] = await tx
            .insert(schema.conversations)
            .values({
              tenantId: event.tenantId!,
              channelId: event.channelId!,
              contactId: contact.id,
              status: 'open',
              openedAt: new Date(),
              lastMessageAt: new Date(),
            })
            .returning();
          if (!newConv) throw new Error('Failed to create conversation');
          conv = newConv;
        }
        convId = conv.id;

        // 3. Claim next seq atomically
        const seqRows = await tx.execute<{ next_seq: string }>(
          sql`UPDATE conversations SET next_seq = next_seq + 1, updated_at = now()
              WHERE id = ${conv.id} RETURNING next_seq`,
        );
        const seq = parseInt(seqRows[0]?.next_seq ?? '0', 10);

        // 4. Insert message
        const msgValues: typeof schema.messages.$inferInsert = {
          tenantId: event.tenantId!,
          conversationId: conv.id,
          seq,
          direction: 'inbound',
          senderType: 'contact',
          senderId: contact.id,
          contentType: normalized.contentType,
          content: normalized.content,
          status: 'sent',
        };
        if (normalized.lineMessageId) msgValues.lineMessageId = normalized.lineMessageId;
        if (normalized.replyToken) msgValues.replyToken = normalized.replyToken;
        if (normalized.replyTokenExpiresAt) msgValues.replyTokenExpiresAt = normalized.replyTokenExpiresAt;

        const [msg] = await tx
          .insert(schema.messages)
          .values(msgValues)
          .onConflictDoNothing()
          .returning();

        if (!msg) {
          // Conflict — already inserted
          await tx.update(schema.inboundEvents)
            .set({ processedAt: new Date() })
            .where(eq(schema.inboundEvents.id, eventId));
          return;
        }
        messageId = msg.id;

        // 5. Cache reply token for 30s (NX = only if not already set) so OutboundProcessor
        // can use the free Reply API instead of the paid Push API if agent responds within window.
        if (normalized.replyToken) {
          await this.redis.set(`conv:${conv.id}:reply_token`, normalized.replyToken, 'EX', 30, 'NX');
        }

        // 6. Auto-assign if unassigned
        if (!conv.assigneeId) {
          await this.assignment.autoAssign(tx, conv.id);
        }

        // 6. Update last_message_at
        await tx.update(schema.conversations)
          .set({ lastMessageAt: new Date(), updatedAt: new Date() })
          .where(eq(schema.conversations.id, conv.id));

        // 7. Mark processed
        await tx.update(schema.inboundEvents)
          .set({ processedAt: new Date() })
          .where(eq(schema.inboundEvents.id, eventId));
      });
    } catch (err) {
      await this.db.update(schema.inboundEvents)
        .set({ processingError: String(err) })
        .where(eq(schema.inboundEvents.id, eventId));
      throw err;
    }

    // 8. Enqueue attachment fetch if binary content
    if (messageId && normalized.hasBinaryContent) {
      await this.attachmentQueue.add('fetch', { messageId }, {
        jobId: `attach-${messageId}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      });
    }

    // 9. Publish to Redis pub/sub for WebSocket fan-out (after transaction committed)
    if (convId && messageId) {
      await this.redis.publish(`conv:${convId}`, JSON.stringify({
        type: 'message:new',
        conversationId: convId,
        messageId,
      }));
    }
  }
}
