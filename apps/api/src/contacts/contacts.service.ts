import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { and, desc, eq, ilike, lt, or, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';
import type { ListContactsQuery } from './dto/contact.dto';

interface LineEventSource {
  type?: string;
  userId?: string;
  groupId?: string;
  roomId?: string;
}

interface LineEventForContact {
  source?: LineEventSource;
  [key: string]: unknown;
}

export interface UpsertContactResult {
  id: string;
  tenantId: string;
  channelId: string;
  lineUserId: string;
}

@Injectable()
export class ContactsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async upsertFromLineSource(
    tx: PostgresJsDatabase<typeof schema>,
    event: { tenantId: string; channelId: string; rawPayload: unknown },
  ): Promise<UpsertContactResult> {
    const payload = event.rawPayload as LineEventForContact;
    const lineUserId = payload.source?.userId ?? 'unknown';

    const rows = await tx.execute<{ id: string; tenant_id: string; channel_id: string; line_user_id: string }>(
      sql`
        INSERT INTO contacts (tenant_id, channel_id, line_user_id)
        VALUES (${event.tenantId}, ${event.channelId}, ${lineUserId})
        ON CONFLICT (channel_id, line_user_id) DO UPDATE
          SET updated_at = now()
        RETURNING id, tenant_id, channel_id, line_user_id
      `,
    );

    const row = rows[0];
    if (!row) throw new Error('Failed to upsert contact');

    return {
      id: row.id,
      tenantId: row.tenant_id,
      channelId: row.channel_id,
      lineUserId: row.line_user_id,
    };
  }

  async list(tenantId: string, query: ListContactsQuery) {
    const conditions = [eq(schema.contacts.tenantId, tenantId)];

    if (query.channelId) {
      conditions.push(eq(schema.contacts.channelId, query.channelId));
    }
    if (query.isBlocked !== undefined) {
      conditions.push(eq(schema.contacts.isBlocked, query.isBlocked));
    }
    if (query.q) {
      const term = `%${query.q}%`;
      const match = or(
        ilike(schema.contacts.displayName, term),
        ilike(schema.contacts.lineUserId, term),
      );
      if (match) conditions.push(match);
    }
    if (query.cursor) {
      conditions.push(lt(schema.contacts.createdAt, new Date(query.cursor)));
    }

    const rows = await this.db
      .select({
        id: schema.contacts.id,
        channelId: schema.contacts.channelId,
        lineUserId: schema.contacts.lineUserId,
        displayName: schema.contacts.displayName,
        pictureUrl: schema.contacts.pictureUrl,
        statusMessage: schema.contacts.statusMessage,
        language: schema.contacts.language,
        isBlocked: schema.contacts.isBlocked,
        tags: schema.contacts.tags,
        createdAt: schema.contacts.createdAt,
        updatedAt: schema.contacts.updatedAt,
      })
      .from(schema.contacts)
      .where(and(...conditions))
      .orderBy(desc(schema.contacts.createdAt))
      .limit(query.limit + 1);

    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? items[items.length - 1]?.createdAt.toISOString() : null;

    return { items, nextCursor };
  }

  async findOne(tenantId: string, id: string) {
    const [contact] = await this.db
      .select()
      .from(schema.contacts)
      .where(and(eq(schema.contacts.id, id), eq(schema.contacts.tenantId, tenantId)))
      .limit(1);
    if (!contact) throw new NotFoundException('Contact not found');
    return contact;
  }
}
