import { Injectable, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';

export interface InsertInboundEventDto {
  tenantId: string | null;
  channelId: string | null;
  lineWebhookEventId: string | null;
  eventType: string;
  rawPayload: unknown;
  signature: string;
  signatureValid: boolean;
}

export interface InsertResult {
  inserted: boolean;
  id: string;
}

@Injectable()
export class InboundEventsRepository {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async insertIfAbsent(dto: InsertInboundEventDto): Promise<InsertResult> {
    // xmax=0 means the row was just inserted (not updated by ON CONFLICT)
    const rows = await this.db.execute<{ id: string; xmax: string }>(
      sql`
        INSERT INTO inbound_events
          (tenant_id, channel_id, line_webhook_event_id, event_type, raw_payload, signature, signature_valid)
        VALUES
          (${dto.tenantId}, ${dto.channelId}, ${dto.lineWebhookEventId},
           ${dto.eventType}, ${JSON.stringify(dto.rawPayload)}::jsonb,
           ${dto.signature}, ${dto.signatureValid})
        ON CONFLICT (channel_id, line_webhook_event_id) DO NOTHING
        RETURNING id, xmax::text
      `,
    );

    if (rows.length === 0) {
      // Conflict — row already existed; fetch existing id
      const existing = await this.db.execute<{ id: string }>(
        sql`
          SELECT id FROM inbound_events
          WHERE channel_id = ${dto.channelId}
            AND line_webhook_event_id = ${dto.lineWebhookEventId}
          LIMIT 1
        `,
      );
      return { inserted: false, id: existing[0]?.id ?? '' };
    }

    const row = rows[0]!;
    return { inserted: row.xmax === '0', id: row.id };
  }
}
