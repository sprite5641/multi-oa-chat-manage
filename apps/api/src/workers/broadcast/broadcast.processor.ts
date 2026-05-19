import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { and, eq, inArray } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../../infra/database/database.module';
import * as schema from '../../db/schema';
import { LineTokenService } from '../../channels/line-token.service';
import { ChannelsService } from '../../channels/channels.service';

const MULTICAST_BATCH = 500;

interface BroadcastJobData {
  broadcastId: string;
}

interface MessagePayload {
  type: 'text';
  text: string;
}

@Processor('broadcast.line.send', {
  concurrency: 2,
  limiter: { max: 4, duration: 1000 },
})
export class BroadcastProcessor extends WorkerHost {
  private readonly logger = new Logger(BroadcastProcessor.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly lineToken: LineTokenService,
    private readonly channels: ChannelsService,
  ) {
    super();
  }

  async process(job: Job<BroadcastJobData>): Promise<void> {
    const { broadcastId } = job.data;

    const [broadcast] = await this.db
      .select()
      .from(schema.broadcasts)
      .where(eq(schema.broadcasts.id, broadcastId))
      .limit(1);

    if (!broadcast) {
      this.logger.warn(`Broadcast ${broadcastId} not found`);
      return;
    }
    if (broadcast.status === 'canceled') {
      this.logger.log(`Broadcast ${broadcastId} was canceled, skipping`);
      return;
    }
    if (broadcast.status !== 'queued') {
      this.logger.warn(`Broadcast ${broadcastId} in unexpected status "${broadcast.status}"`);
      return;
    }

    const [channel] = await this.db
      .select()
      .from(schema.channels)
      .where(eq(schema.channels.id, broadcast.channelId))
      .limit(1);
    if (!channel) throw new Error(`Channel ${broadcast.channelId} missing`);

    await this.db
      .update(schema.broadcasts)
      .set({ status: 'sending', startedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.broadcasts.id, broadcastId));

    const content = broadcast.content as { messages?: MessagePayload[] } | null;
    const messages = (content?.messages ?? []).map((m) => ({ type: m.type, text: m.text }));
    if (messages.length === 0) {
      await this.fail(broadcastId, 'broadcast has no messages');
      return;
    }

    const client = this.lineToken.getClientForChannel(channel);

    let totalSent = 0;
    let totalFailed = 0;

    while (true) {
      // Reload to honor cancellation requests.
      const [refreshed] = await this.db
        .select({ status: schema.broadcasts.status })
        .from(schema.broadcasts)
        .where(eq(schema.broadcasts.id, broadcastId))
        .limit(1);
      if (!refreshed || refreshed.status === 'canceled') {
        this.logger.log(`Broadcast ${broadcastId} canceled mid-flight`);
        return;
      }

      const pending = await this.db
        .select({
          id: schema.broadcastRecipients.id,
          contactId: schema.broadcastRecipients.contactId,
          lineUserId: schema.contacts.lineUserId,
        })
        .from(schema.broadcastRecipients)
        .innerJoin(schema.contacts, eq(schema.contacts.id, schema.broadcastRecipients.contactId))
        .where(and(
          eq(schema.broadcastRecipients.broadcastId, broadcastId),
          eq(schema.broadcastRecipients.status, 'pending'),
        ))
        .limit(MULTICAST_BATCH);

      if (pending.length === 0) break;

      const ids = pending.map((r) => r.id);
      const userIds = pending.map((r) => r.lineUserId);

      try {
        await client.multicast(
          userIds,
          messages as unknown as Parameters<typeof client.multicast>[1],
        );

        // Each recipient counts as 1 push toward quota.
        for (let i = 0; i < userIds.length; i++) {
          await this.channels.incrementPushCount(channel.id);
        }

        await this.db
          .update(schema.broadcastRecipients)
          .set({ status: 'sent', sentAt: new Date() })
          .where(inArray(schema.broadcastRecipients.id, ids));
        totalSent += ids.length;
      } catch (err: unknown) {
        const error = err as { status?: number; statusCode?: number; message?: string };
        const httpStatus = error.status ?? error.statusCode ?? 0;
        const reason = error.message ?? `LINE multicast error ${httpStatus}`;

        if (httpStatus === 429 || httpStatus >= 500) {
          // Transient — rethrow so BullMQ retries the whole job.
          throw err;
        }

        await this.db
          .update(schema.broadcastRecipients)
          .set({ status: 'failed', failureReason: reason })
          .where(inArray(schema.broadcastRecipients.id, ids));
        totalFailed += ids.length;
      }

      // Persist running totals each batch for live progress.
      await this.db
        .update(schema.broadcasts)
        .set({
          sentCount: totalSent,
          failedCount: totalFailed,
          updatedAt: new Date(),
        })
        .where(eq(schema.broadcasts.id, broadcastId));
    }

    const status = totalFailed > 0 && totalSent === 0 ? 'failed' : 'completed';
    await this.db
      .update(schema.broadcasts)
      .set({ status, finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.broadcasts.id, broadcastId));

    this.logger.log(`Broadcast ${broadcastId} ${status}: ${totalSent} sent, ${totalFailed} failed`);
  }

  private async fail(broadcastId: string, reason: string) {
    this.logger.error(`Broadcast ${broadcastId} failed: ${reason}`);
    await this.db
      .update(schema.broadcasts)
      .set({ status: 'failed', finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.broadcasts.id, broadcastId));
  }
}
