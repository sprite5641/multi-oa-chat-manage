import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { eq, and } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type Redis from 'ioredis';
import { DRIZZLE } from '../../infra/database/database.module';
import { REDIS } from '../../infra/redis/redis.module';
import * as schema from '../../db/schema';
import { LineTokenService } from '../../channels/line-token.service';
import { ChannelsService } from '../../channels/channels.service';
import { PayloadMapperService } from '../../messages/payload-mapper.service';

interface OutboundJobData {
  messageId: string;
}

@Processor('outbound.line.send', {
  concurrency: 15,
  limiter: { max: 10, duration: 1000 },
})
export class OutboundProcessor extends WorkerHost {
  private readonly logger = new Logger(OutboundProcessor.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly lineToken: LineTokenService,
    private readonly channels: ChannelsService,
    private readonly payloadMapper: PayloadMapperService,
  ) {
    super();
  }

  async process(job: Job<OutboundJobData>): Promise<void> {
    const { messageId } = job.data;

    // Load message with conversation and contact
    const [msg] = await this.db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.id, messageId))
      .limit(1);

    if (!msg) {
      this.logger.warn(`OutboundProcessor: message ${messageId} not found`);
      return;
    }
    if (msg.status === 'sent') {
      this.logger.debug(`OutboundProcessor: message ${messageId} already sent, skipping`);
      return;
    }

    const [conv] = await this.db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.id, msg.conversationId))
      .limit(1);
    if (!conv) throw new Error(`Conversation not found for message ${messageId}`);

    const channel = await this.db
      .select()
      .from(schema.channels)
      .where(eq(schema.channels.id, conv.channelId))
      .limit(1)
      .then((rows) => rows[0]);
    if (!channel) throw new Error(`Channel not found: ${conv.channelId}`);

    // Determine the LINE recipient ID (user, group, or room)
    let lineRecipientId: string;
    if (conv.sourceType === 'group' || conv.sourceType === 'room') {
      // For group/room conversations, push to the group/room ID
      if (!conv.groupId) throw new Error(`Group conversation ${conv.id} missing groupId`);
      const [lineGroup] = await this.db
        .select()
        .from(schema.lineGroups)
        .where(eq(schema.lineGroups.id, conv.groupId))
        .limit(1);
      if (!lineGroup) throw new Error(`LineGroup not found for conversation ${conv.id}`);
      lineRecipientId = lineGroup.lineGroupId;
    } else {
      // 1:1 user conversation — push to contact's LINE user ID
      if (!conv.contactId) throw new Error(`User conversation ${conv.id} missing contactId`);
      const [contact] = await this.db
        .select()
        .from(schema.contacts)
        .where(and(
          eq(schema.contacts.id, conv.contactId),
          eq(schema.contacts.channelId, conv.channelId),
        ))
        .limit(1);
      if (!contact) throw new Error(`Contact not found for conversation ${conv.id}`);
      lineRecipientId = contact.lineUserId;
    }

    const linePayload = this.payloadMapper.toLinePayload(
      msg.contentType,
      msg.content as Record<string, unknown>,
    );

    // Check reply-token lock (SET conv:<id>:reply_token NX EX 30 in IngestProcessor)
    // If the key exists and hasn't expired, we can use the free Reply API instead of paid Push API.
    // Reply tokens are set for 30s after inbound message; claimed once per token.
    // Note: group/room reply tokens work the same way — LINE accepts them for group events too.
    const replyTokenKey = `conv:${conv.id}:reply_token`;
    const replyToken = await this.redis.getdel(replyTokenKey);

    const client = this.lineToken.getClientForChannel(channel);

    try {
      if (replyToken) {
        // Use free Reply API (reply token valid for ~30s from inbound event)
        await client.replyMessage(replyToken, [linePayload as Parameters<typeof client.replyMessage>[1][0]]);
      } else {
        // Use Push API (billed) — lineRecipientId works for user, group, and room IDs
        await client.pushMessage(lineRecipientId, [linePayload as Parameters<typeof client.pushMessage>[1][0]]);
        await this.channels.incrementPushCount(channel.id);
      }

      await this.db
        .update(schema.messages)
        .set({ status: 'sent', sentAt: new Date() })
        .where(eq(schema.messages.id, messageId));

      await this.redis.publish(`conv:${conv.id}`, JSON.stringify({
        type: 'message:update',
        conversationId: conv.id,
        messageId,
        status: 'sent',
      }));
    } catch (err: unknown) {
      const error = err as { status?: number; statusCode?: number; message?: string };
      const httpStatus = error.status ?? error.statusCode ?? 0;

      if (httpStatus === 429) {
        this.logger.warn(`OutboundProcessor: LINE 429 for message ${messageId}, will retry`);
        throw err; // BullMQ retries with backoff
      }

      if (httpStatus >= 400 && httpStatus < 500) {
        const reason = error.message ?? `LINE API error ${httpStatus}`;
        this.logger.error(`OutboundProcessor: permanent failure for message ${messageId}: ${reason}`);

        await this.db
          .update(schema.messages)
          .set({ status: 'failed', failureReason: reason })
          .where(eq(schema.messages.id, messageId));

        await this.redis.publish(`conv:${conv.id}`, JSON.stringify({
          type: 'message:update',
          conversationId: conv.id,
          messageId,
          status: 'failed',
        }));

        // Do not rethrow — job moves to completed (failure recorded in DB)
        return;
      }

      // 5xx or network error — rethrow for BullMQ retry
      throw err;
    }
  }
}
