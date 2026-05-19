import { Injectable, Inject } from '@nestjs/common';
import { and, desc, eq, gte, lte, lt, sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';

export interface AuditEventDto {
  tenantId: string;
  actorUserId?: string | null;
  actorKind: string;
  action: string;
  resource: string;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
}

export interface AuditQuery {
  actor?: string;
  action?: string;
  resource?: string;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
}

@Injectable()
export class AuditService {
  constructor(
    @Inject(DRIZZLE)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async log(dto: AuditEventDto): Promise<void> {
    await this.db.insert(schema.auditEvents).values({
      tenantId: dto.tenantId,
      actorUserId: dto.actorUserId ?? null,
      actorKind: dto.actorKind,
      action: dto.action,
      resource: dto.resource,
      metadata: dto.metadata ?? null,
      ip: dto.ip ?? null,
      userAgent: dto.userAgent ?? null,
    });
  }

  async query(tenantId: string, q: AuditQuery) {
    const limit = Math.min(q.limit ?? 50, 200);
    const conditions: SQL[] = [eq(schema.auditEvents.tenantId, tenantId)];

    if (q.actor) conditions.push(eq(schema.auditEvents.actorUserId, q.actor));
    if (q.action) conditions.push(eq(schema.auditEvents.action, q.action));
    if (q.resource) conditions.push(eq(schema.auditEvents.resource, q.resource));
    if (q.from) conditions.push(gte(schema.auditEvents.occurredAt, new Date(q.from)));
    if (q.to) conditions.push(lte(schema.auditEvents.occurredAt, new Date(q.to)));
    if (q.cursor) conditions.push(lt(schema.auditEvents.occurredAt, new Date(q.cursor)));

    const rows = await this.db
      .select()
      .from(schema.auditEvents)
      .where(and(...conditions))
      .orderBy(desc(schema.auditEvents.occurredAt))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const data = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? (data[data.length - 1]?.occurredAt.toISOString() ?? null) : null;

    return { data, nextCursor };
  }

  async createNextMonthPartition(): Promise<void> {
    const now = new Date();
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const monthAfter = new Date(now.getFullYear(), now.getMonth() + 2, 1);

    const year = nextMonth.getFullYear();
    const month = String(nextMonth.getMonth() + 1).padStart(2, '0');
    const partName = `audit_events_${year}_${month}`;
    // Values are date strings derived from Date() arithmetic — no user input
    const fromStr = nextMonth.toISOString().slice(0, 10);
    const toStr = monthAfter.toISOString().slice(0, 10);

    await this.db.execute(
      sql.raw(
        `CREATE TABLE IF NOT EXISTS ${partName} PARTITION OF audit_events FOR VALUES FROM ('${fromStr}') TO ('${toStr}')`,
      ),
    );
  }
}
