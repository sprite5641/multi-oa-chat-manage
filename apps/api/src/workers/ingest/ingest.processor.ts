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
import { ExtractionService } from '../../auto-tags/extraction.service';
import { AutoRepliesService } from '../../auto-replies/auto-replies.service';
import { withJobTraceContext } from '../../infra/otel-propagation';

const SEGMENT_DEBOUNCE_TTL_SECONDS = 30;

interface IngestJobData {
  eventId: string;
  traceContext?: Record<string, string>;
}

interface AutoReplyContext {
  triggerType: 'keyword' | 'follow' | 'any_inbound';
  text: string | undefined;
  contactId: string;
  conversationId: string;
  tenantId: string;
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
    private readonly extraction: ExtractionService,
    private readonly autoReplies: AutoRepliesService,
    @InjectQueue('attachments.fetch') private readonly attachmentQueue: Queue,
    @InjectQueue('outbound.line.send') private readonly outboundQueue: Queue,
    @InjectQueue('segments.recompute') private readonly segmentsQueue: Queue,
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
    let autoReplyCtx: AutoReplyContext | undefined;

    try {
      await (this.db as unknown as { transaction: (fn: (tx: PostgresJsDatabase<typeof schema>) => Promise<void>) => Promise<void> }).transaction(async (tx) => {

        // ── GROUP / ROOM path ──────────────────────────────────────────────────
        if (normalized.sourceType === 'group' || normalized.sourceType === 'room') {
          const lineGroupId = normalized.lineGroupId;
          if (!lineGroupId) {
            this.logger.warn(`IngestProcessor: group/room event ${eventId} missing lineGroupId, skipping`);
            await tx.update(schema.inboundEvents)
              .set({ processedAt: new Date(), processingError: 'missing_group_id' })
              .where(eq(schema.inboundEvents.id, eventId));
            return;
          }

          // 1g. Upsert line_groups record
          const groupRows = await tx.execute<{ id: string }>(
            sql`
              INSERT INTO line_groups (tenant_id, channel_id, line_group_id, source_type)
              VALUES (${event.tenantId!}, ${event.channelId!}, ${lineGroupId}, ${normalized.sourceType})
              ON CONFLICT (channel_id, line_group_id) DO UPDATE
                SET updated_at = now()
              RETURNING id
            `,
          );
          const groupRow = groupRows[0];
          if (!groupRow) throw new Error('Failed to upsert line_group');
          const lineGroupDbId = groupRow.id;

          // 2g. Find or create open group conversation
          const [existingGroupConv] = await tx
            .select()
            .from(schema.conversations)
            .where(and(
              eq(schema.conversations.channelId, event.channelId!),
              eq(schema.conversations.groupId, lineGroupDbId),
              eq(schema.conversations.status, 'open'),
            ))
            .limit(1);

          let conv: typeof schema.conversations.$inferSelect;
          if (existingGroupConv) {
            conv = existingGroupConv;
          } else {
            const [newConv] = await tx
              .insert(schema.conversations)
              .values({
                tenantId: event.tenantId!,
                channelId: event.channelId!,
                sourceType: normalized.sourceType,
                groupId: lineGroupDbId,
                status: 'open',
                openedAt: new Date(),
                lastMessageAt: new Date(),
              })
              .returning();
            if (!newConv) throw new Error('Failed to create group conversation');
            conv = newConv;
          }
          convId = conv.id;

          // 3g. Claim next seq atomically
          const seqRows = await tx.execute<{ next_seq: string }>(
            sql`UPDATE conversations SET next_seq = next_seq + 1, updated_at = now()
                WHERE id = ${conv.id} RETURNING next_seq`,
          );
          const seq = parseInt(seqRows[0]?.next_seq ?? '0', 10);

          // 4g. Insert message (no senderId UUID — use senderLineUserId text field)
          const msgValues: typeof schema.messages.$inferInsert = {
            tenantId: event.tenantId!,
            conversationId: conv.id,
            seq,
            direction: 'inbound',
            senderType: 'contact',
            contentType: normalized.contentType,
            content: normalized.content,
            status: 'sent',
          };
          if (normalized.senderLineUserId) msgValues.senderLineUserId = normalized.senderLineUserId;
          if (normalized.lineMessageId) msgValues.lineMessageId = normalized.lineMessageId;
          if (normalized.replyToken) msgValues.replyToken = normalized.replyToken;
          if (normalized.replyTokenExpiresAt) msgValues.replyTokenExpiresAt = normalized.replyTokenExpiresAt;

          const [msg] = await tx
            .insert(schema.messages)
            .values(msgValues)
            .onConflictDoNothing()
            .returning();

          if (!msg) {
            await tx.update(schema.inboundEvents)
              .set({ processedAt: new Date() })
              .where(eq(schema.inboundEvents.id, eventId));
            return;
          }
          messageId = msg.id;

          // 5g. Cache reply token
          if (normalized.replyToken) {
            await this.redis.set(`conv:${conv.id}:reply_token`, normalized.replyToken, 'EX', 30, 'NX');
          }

          // 6g. Auto-assign if unassigned
          if (!conv.assigneeId) {
            await this.assignment.autoAssign(tx, conv.id);
          }

          // 7g. Update last_message_at + mark processed
          await tx.update(schema.conversations)
            .set({ lastMessageAt: new Date(), updatedAt: new Date() })
            .where(eq(schema.conversations.id, conv.id));

          await tx.update(schema.inboundEvents)
            .set({ processedAt: new Date() })
            .where(eq(schema.inboundEvents.id, eventId));

          return; // group path complete — no auto-reply for group convs
        }

        // ── USER (1:1) path ────────────────────────────────────────────────────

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
              sourceType: 'user',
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
        if (normalized.senderLineUserId) msgValues.senderLineUserId = normalized.senderLineUserId;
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

        // 4b. Auto-extract phone/email + apply tag rules (text only).
        if (normalized.contentType === 'text') {
          const text = typeof normalized.content['text'] === 'string'
            ? (normalized.content['text'] as string)
            : '';
          if (text) {
            try {
              await this.extraction.applyToInboundText(tx, {
                tenantId: event.tenantId!,
                contactId: contact.id,
                text,
              });
            } catch (err) {
              // Extraction failures should not abort ingest — log and continue.
              this.logger.warn(`Extraction failed for message ${msg.id}: ${String(err)}`);
            }
          }
        }

        // 4c. Capture context for auto-reply evaluation (runs after tx commits).
        if (normalized.contentType === 'follow') {
          autoReplyCtx = {
            triggerType: 'follow',
            text: undefined,
            contactId: contact.id,
            conversationId: conv.id,
            tenantId: event.tenantId!,
          };
        } else if (normalized.contentType === 'text') {
          const inboundText = typeof normalized.content['text'] === 'string'
            ? (normalized.content['text'] as string)
            : undefined;
          autoReplyCtx = {
            triggerType: 'keyword',
            text: inboundText,
            contactId: contact.id,
            conversationId: conv.id,
            tenantId: event.tenantId!,
          };
        } else if (['sticker', 'image', 'video', 'audio', 'location', 'file', 'postback'].includes(normalized.contentType)) {
          autoReplyCtx = {
            triggerType: 'any_inbound',
            text: undefined,
            contactId: contact.id,
            conversationId: conv.id,
            tenantId: event.tenantId!,
          };
        }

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

    // 10. Debounce-enqueue segment recompute for this contact
    if (autoReplyCtx) {
      const debounceKey = `seg:recompute-debounce:${autoReplyCtx.tenantId}:${autoReplyCtx.contactId}`;
      // SETNX-style: only enqueue if no debounce key exists (30s window)
      const set = await this.redis.set(debounceKey, '1', 'EX', SEGMENT_DEBOUNCE_TTL_SECONDS, 'NX');
      if (set === 'OK') {
        await this.segmentsQueue.add(
          'recompute',
          { tenantId: autoReplyCtx.tenantId, contactId: autoReplyCtx.contactId },
          {
            jobId: `seg-recompute-${autoReplyCtx.tenantId}-${autoReplyCtx.contactId}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
          },
        );
      }
    }

    // 11. Evaluate and fire auto-reply rules (outside transaction for cooldown correctness)
    if (autoReplyCtx) {
      try {
        const replyBodies = await this.autoReplies.evaluateAndFire(
          this.db,
          autoReplyCtx,
        );

        for (const replyBody of replyBodies) {
          // Insert outbound message record then enqueue for delivery
          const [outMsg] = await this.db
            .insert(schema.messages)
            .values({
              tenantId: autoReplyCtx.tenantId,
              conversationId: autoReplyCtx.conversationId,
              seq: await this.claimNextSeq(autoReplyCtx.conversationId),
              direction: 'outbound',
              senderType: 'bot',
              contentType: 'text',
              content: { text: replyBody },
              status: 'pending',
            })
            .returning();

          if (outMsg) {
            await this.outboundQueue.add(
              'send',
              { messageId: outMsg.id },
              {
                jobId: `auto-reply-${outMsg.id}`,
                attempts: 3,
                backoff: { type: 'exponential', delay: 1000 },
              },
            );

            await this.redis.publish(`conv:${autoReplyCtx.conversationId}`, JSON.stringify({
              type: 'message:new',
              conversationId: autoReplyCtx.conversationId,
              messageId: outMsg.id,
            }));
          }
        }
      } catch (err) {
        // Auto-reply failures must not fail ingest
        this.logger.warn(`Auto-reply evaluation failed for event ${eventId}: ${String(err)}`);
      }
    }
  }

  private async claimNextSeq(conversationId: string): Promise<number> {
    const rows = await this.db.execute<{ next_seq: string }>(
      sql`UPDATE conversations SET next_seq = next_seq + 1, updated_at = now()
          WHERE id = ${conversationId} RETURNING next_seq`,
    );
    return parseInt(rows[0]?.next_seq ?? '0', 10);
  }
}
