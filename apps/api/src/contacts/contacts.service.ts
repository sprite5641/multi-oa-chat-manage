import { Injectable, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';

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
}
