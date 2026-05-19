import { Injectable, Inject } from '@nestjs/common';
import { sql, eq, and } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';

@Injectable()
export class AssignmentService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async autoAssign(
    tx: PostgresJsDatabase<typeof schema>,
    conversationId: string,
  ): Promise<void> {
    // Get tenant_id for this conversation
    const [conv] = await tx
      .select({ tenantId: schema.conversations.tenantId })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId))
      .limit(1);

    if (!conv) return;

    // Round-robin: pick active agent with fewest open assigned conversations
    const agents = await tx.execute<{ user_id: string }>(
      sql`
        SELECT m.user_id
        FROM memberships m
        WHERE m.tenant_id = ${conv.tenantId}
          AND m.role = 'agent'
          AND m.status = 'active'
        ORDER BY (
          SELECT count(*) FROM conversations c
          WHERE c.tenant_id = ${conv.tenantId}
            AND c.assignee_id = m.user_id
            AND c.status = 'open'
        ) ASC
        LIMIT 1
      `,
    );

    const assigneeId = agents[0]?.user_id;
    if (!assigneeId) return;

    await tx
      .update(schema.conversations)
      .set({ assigneeId, updatedAt: new Date() })
      .where(and(
        eq(schema.conversations.id, conversationId),
        sql`assignee_id IS NULL`,
      ));
  }
}
