import { Injectable, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';
import type {
  CreateBroadcastInput,
  PreviewRecipientsInput,
  RecipientFilter,
} from './dto/broadcast.dto';

@Injectable()
export class BroadcastsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    @InjectQueue('broadcast.line.send') private readonly queue: Queue,
  ) {}

  list(tenantId: string) {
    return this.db
      .select()
      .from(schema.broadcasts)
      .where(eq(schema.broadcasts.tenantId, tenantId))
      .orderBy(desc(schema.broadcasts.createdAt))
      .limit(100);
  }

  async findOne(tenantId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(schema.broadcasts)
      .where(and(
        eq(schema.broadcasts.id, id),
        eq(schema.broadcasts.tenantId, tenantId),
      ))
      .limit(1);
    if (!row) throw new NotFoundException('Broadcast not found');
    return row;
  }

  async previewRecipients(tenantId: string, input: PreviewRecipientsInput): Promise<{ count: number }> {
    await this.assertChannel(tenantId, input.channelId);
    const rows = await this.db.execute<{ count: string }>(
      this.recipientCountQuery(tenantId, input.channelId, input.recipientFilter),
    );
    return { count: parseInt(rows[0]?.count ?? '0', 10) };
  }

  async create(tenantId: string, userId: string, input: CreateBroadcastInput) {
    await this.assertChannel(tenantId, input.channelId);
    const [row] = await this.db
      .insert(schema.broadcasts)
      .values({
        tenantId,
        channelId: input.channelId,
        name: input.name,
        status: 'draft',
        content: input.content,
        recipientFilter: input.recipientFilter,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
        createdByUserId: userId,
      })
      .returning();
    return row;
  }

  async start(tenantId: string, id: string) {
    const broadcast = await this.findOne(tenantId, id);
    if (broadcast.status !== 'draft') {
      throw new BadRequestException(`Broadcast cannot be started in status "${broadcast.status}"`);
    }

    // Resolve recipients into broadcast_recipients table.
    const filter = (broadcast.recipientFilter as RecipientFilter | null) ?? {
      tags: [],
      tagMode: 'any',
      includeBlocked: false,
    };
    const insertedRows = await this.db.execute<{ inserted: string }>(sql`
      WITH ins AS (
        INSERT INTO broadcast_recipients (tenant_id, broadcast_id, contact_id)
        SELECT ${tenantId}, ${broadcast.id}, c.id
        FROM contacts c
        WHERE c.tenant_id = ${tenantId}
          AND c.channel_id = ${broadcast.channelId}
          ${filter.includeBlocked ? sql`` : sql`AND c.is_blocked = false`}
          ${this.tagsFilterFragment(filter)}
        ON CONFLICT (broadcast_id, contact_id) DO NOTHING
        RETURNING 1
      )
      SELECT COUNT(*)::text AS inserted FROM ins
    `);
    const totalRecipients = parseInt(insertedRows[0]?.inserted ?? '0', 10);

    if (totalRecipients === 0) {
      throw new BadRequestException('No recipients match the recipient filter');
    }

    await this.db
      .update(schema.broadcasts)
      .set({
        status: 'queued',
        totalRecipients,
        updatedAt: new Date(),
      })
      .where(eq(schema.broadcasts.id, broadcast.id));

    await this.queue.add(
      'send',
      { broadcastId: broadcast.id },
      {
        jobId: `broadcast-${broadcast.id}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
      },
    );

    return { id: broadcast.id, status: 'queued', totalRecipients };
  }

  async cancel(tenantId: string, id: string) {
    const broadcast = await this.findOne(tenantId, id);
    if (!['draft', 'queued'].includes(broadcast.status)) {
      throw new BadRequestException(`Cannot cancel broadcast in status "${broadcast.status}"`);
    }
    await this.db
      .update(schema.broadcasts)
      .set({ status: 'canceled', finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.broadcasts.id, id));
    return { id, status: 'canceled' };
  }

  private async assertChannel(tenantId: string, channelId: string) {
    const [ch] = await this.db
      .select({ id: schema.channels.id })
      .from(schema.channels)
      .where(and(eq(schema.channels.id, channelId), eq(schema.channels.tenantId, tenantId)))
      .limit(1);
    if (!ch) throw new NotFoundException('Channel not found');
  }

  private recipientCountQuery(tenantId: string, channelId: string, filter: RecipientFilter) {
    return sql`
      SELECT COUNT(*)::text AS count
      FROM contacts c
      WHERE c.tenant_id = ${tenantId}
        AND c.channel_id = ${channelId}
        ${filter.includeBlocked ? sql`` : sql`AND c.is_blocked = false`}
        ${this.tagsFilterFragment(filter)}
    `;
  }

  private tagsFilterFragment(filter: RecipientFilter) {
    if (!filter.tags || filter.tags.length === 0) return sql``;
    if (filter.tagMode === 'all') {
      return sql`AND c.tags @> ${filter.tags}::text[]`;
    }
    return sql`AND c.tags && ${filter.tags}::text[]`;
  }
}
