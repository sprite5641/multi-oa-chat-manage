import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';
import type { CreateAutoTagRuleInput, UpdateAutoTagRuleInput } from './dto/auto-tag.dto';

@Injectable()
export class AutoTagsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  list(tenantId: string) {
    return this.db
      .select({
        id: schema.autoTagRules.id,
        keyword: schema.autoTagRules.keyword,
        tag: schema.autoTagRules.tag,
        matchMode: schema.autoTagRules.matchMode,
        caseSensitive: schema.autoTagRules.caseSensitive,
        isActive: schema.autoTagRules.isActive,
        createdAt: schema.autoTagRules.createdAt,
        updatedAt: schema.autoTagRules.updatedAt,
      })
      .from(schema.autoTagRules)
      .where(eq(schema.autoTagRules.tenantId, tenantId))
      .orderBy(asc(schema.autoTagRules.tag), asc(schema.autoTagRules.keyword));
  }

  async create(tenantId: string, userId: string, input: CreateAutoTagRuleInput) {
    const [row] = await this.db
      .insert(schema.autoTagRules)
      .values({
        tenantId,
        keyword: input.keyword,
        tag: input.tag,
        matchMode: input.matchMode,
        caseSensitive: input.caseSensitive,
        isActive: input.isActive,
        createdByUserId: userId,
      })
      .returning();
    return row;
  }

  async update(tenantId: string, id: string, input: UpdateAutoTagRuleInput) {
    await this.assertOwned(tenantId, id);
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (input.keyword !== undefined) patch['keyword'] = input.keyword;
    if (input.tag !== undefined) patch['tag'] = input.tag;
    if (input.matchMode !== undefined) patch['matchMode'] = input.matchMode;
    if (input.caseSensitive !== undefined) patch['caseSensitive'] = input.caseSensitive;
    if (input.isActive !== undefined) patch['isActive'] = input.isActive;
    const [row] = await this.db
      .update(schema.autoTagRules)
      .set(patch)
      .where(and(
        eq(schema.autoTagRules.id, id),
        eq(schema.autoTagRules.tenantId, tenantId),
      ))
      .returning();
    return row;
  }

  async remove(tenantId: string, id: string) {
    await this.assertOwned(tenantId, id);
    await this.db
      .delete(schema.autoTagRules)
      .where(and(
        eq(schema.autoTagRules.id, id),
        eq(schema.autoTagRules.tenantId, tenantId),
      ));
    return { id };
  }

  private async assertOwned(tenantId: string, id: string) {
    const [row] = await this.db
      .select({ id: schema.autoTagRules.id })
      .from(schema.autoTagRules)
      .where(and(
        eq(schema.autoTagRules.id, id),
        eq(schema.autoTagRules.tenantId, tenantId),
      ))
      .limit(1);
    if (!row) throw new NotFoundException('Auto-tag rule not found');
  }
}
