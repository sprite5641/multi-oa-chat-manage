import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { and, eq, lt, desc } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';
import type { ListConversationsQuery } from './dto/conversation.dto';

@Injectable()
export class ConversationsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async list(tenantId: string, query: ListConversationsQuery) {
    const conditions = [eq(schema.conversations.tenantId, tenantId)];

    if (query.status) {
      conditions.push(eq(schema.conversations.status, query.status));
    }
    if (query.assigneeId) {
      conditions.push(eq(schema.conversations.assigneeId, query.assigneeId));
    }
    if (query.cursor) {
      conditions.push(lt(schema.conversations.lastMessageAt, new Date(query.cursor)));
    }

    return this.db
      .select()
      .from(schema.conversations)
      .where(and(...conditions))
      .orderBy(desc(schema.conversations.lastMessageAt))
      .limit(query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const [conv] = await this.db
      .select()
      .from(schema.conversations)
      .where(and(eq(schema.conversations.id, id), eq(schema.conversations.tenantId, tenantId)))
      .limit(1);

    if (!conv) throw new NotFoundException('Conversation not found');
    return conv;
  }

  async assign(tenantId: string, id: string, assigneeId: string) {
    const conv = await this.findOne(tenantId, id);
    const [updated] = await this.db
      .update(schema.conversations)
      .set({ assigneeId, updatedAt: new Date() })
      .where(and(eq(schema.conversations.id, conv.id), eq(schema.conversations.tenantId, tenantId)))
      .returning();
    return updated;
  }

  async snooze(tenantId: string, id: string, snoozedUntil: Date) {
    const conv = await this.findOne(tenantId, id);
    const [updated] = await this.db
      .update(schema.conversations)
      .set({ status: 'snoozed', snoozedUntil, updatedAt: new Date() })
      .where(and(eq(schema.conversations.id, conv.id), eq(schema.conversations.tenantId, tenantId)))
      .returning();
    return updated;
  }

  async resolve(tenantId: string, id: string) {
    const conv = await this.findOne(tenantId, id);
    const [updated] = await this.db
      .update(schema.conversations)
      .set({ status: 'resolved', resolvedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(schema.conversations.id, conv.id), eq(schema.conversations.tenantId, tenantId)))
      .returning();
    return updated;
  }

  async reopen(tenantId: string, id: string) {
    const conv = await this.findOne(tenantId, id);
    const [updated] = await this.db
      .update(schema.conversations)
      .set({ status: 'open', resolvedAt: null, snoozedUntil: null, updatedAt: new Date() })
      .where(and(eq(schema.conversations.id, conv.id), eq(schema.conversations.tenantId, tenantId)))
      .returning();
    return updated;
  }
}
