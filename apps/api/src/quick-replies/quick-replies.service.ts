import { Injectable, Inject, NotFoundException, ConflictException } from '@nestjs/common';
import { and, asc, eq, ilike, isNull, or } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';
import type {
  CreateQuickReplyInput,
  UpdateQuickReplyInput,
  ListQuickRepliesQuery,
} from './dto/quick-reply.dto';

@Injectable()
export class QuickRepliesService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async list(tenantId: string, userId: string, query: ListQuickRepliesQuery) {
    const conditions = [
      eq(schema.quickReplies.tenantId, tenantId),
      or(
        isNull(schema.quickReplies.ownerUserId),
        eq(schema.quickReplies.ownerUserId, userId),
      )!,
    ];
    if (query.q) {
      const term = `%${query.q}%`;
      const match = or(
        ilike(schema.quickReplies.title, term),
        ilike(schema.quickReplies.shortcut, term),
        ilike(schema.quickReplies.body, term),
      );
      if (match) conditions.push(match);
    }
    return this.db
      .select({
        id: schema.quickReplies.id,
        ownerUserId: schema.quickReplies.ownerUserId,
        shortcut: schema.quickReplies.shortcut,
        title: schema.quickReplies.title,
        body: schema.quickReplies.body,
        sortOrder: schema.quickReplies.sortOrder,
        createdAt: schema.quickReplies.createdAt,
        updatedAt: schema.quickReplies.updatedAt,
      })
      .from(schema.quickReplies)
      .where(and(...conditions))
      .orderBy(asc(schema.quickReplies.sortOrder), asc(schema.quickReplies.title));
  }

  async create(tenantId: string, userId: string, input: CreateQuickReplyInput) {
    const ownerUserId = input.scope === 'shared' ? null : userId;
    try {
      const [row] = await this.db
        .insert(schema.quickReplies)
        .values({
          tenantId,
          ownerUserId,
          shortcut: input.shortcut,
          title: input.title,
          body: input.body,
          sortOrder: input.sortOrder ?? 0,
          createdByUserId: userId,
        })
        .returning();
      return row;
    } catch (err: unknown) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('Shortcut already exists in this scope');
      }
      throw err;
    }
  }

  async update(tenantId: string, userId: string, id: string, input: UpdateQuickReplyInput) {
    const existing = await this.findOwned(tenantId, userId, id);
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (input.shortcut !== undefined) patch['shortcut'] = input.shortcut;
    if (input.title !== undefined) patch['title'] = input.title;
    if (input.body !== undefined) patch['body'] = input.body;
    if (input.sortOrder !== undefined) patch['sortOrder'] = input.sortOrder;
    if (input.scope !== undefined) {
      patch['ownerUserId'] = input.scope === 'shared' ? null : userId;
    }
    try {
      const [row] = await this.db
        .update(schema.quickReplies)
        .set(patch)
        .where(and(
          eq(schema.quickReplies.id, existing.id),
          eq(schema.quickReplies.tenantId, tenantId),
        ))
        .returning();
      return row;
    } catch (err: unknown) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('Shortcut already exists in this scope');
      }
      throw err;
    }
  }

  async remove(tenantId: string, userId: string, id: string) {
    const existing = await this.findOwned(tenantId, userId, id);
    await this.db
      .delete(schema.quickReplies)
      .where(and(
        eq(schema.quickReplies.id, existing.id),
        eq(schema.quickReplies.tenantId, tenantId),
      ));
    return { id };
  }

  /** Find a row visible to this user (either shared or owned). */
  private async findOwned(tenantId: string, userId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(schema.quickReplies)
      .where(and(
        eq(schema.quickReplies.id, id),
        eq(schema.quickReplies.tenantId, tenantId),
        or(
          isNull(schema.quickReplies.ownerUserId),
          eq(schema.quickReplies.ownerUserId, userId),
        )!,
      ))
      .limit(1);
    if (!row) throw new NotFoundException('Quick reply not found');
    return row;
  }
}

function isUniqueViolation(err: unknown): boolean {
  return !!err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === '23505';
}
