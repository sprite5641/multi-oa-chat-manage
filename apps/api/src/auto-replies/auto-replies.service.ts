import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { and, asc, eq, max } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';
import type { CreateAutoReplyRuleInput, UpdateAutoReplyRuleInput } from './dto/auto-reply.dto';

type Tx = PostgresJsDatabase<typeof schema>;

@Injectable()
export class AutoRepliesService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  list(tenantId: string) {
    return this.db
      .select({
        id: schema.autoReplyRules.id,
        name: schema.autoReplyRules.name,
        trigger: schema.autoReplyRules.trigger,
        keyword: schema.autoReplyRules.keyword,
        matchMode: schema.autoReplyRules.matchMode,
        caseSensitive: schema.autoReplyRules.caseSensitive,
        replyBody: schema.autoReplyRules.replyBody,
        cooldownSeconds: schema.autoReplyRules.cooldownSeconds,
        isActive: schema.autoReplyRules.isActive,
        createdAt: schema.autoReplyRules.createdAt,
        updatedAt: schema.autoReplyRules.updatedAt,
      })
      .from(schema.autoReplyRules)
      .where(eq(schema.autoReplyRules.tenantId, tenantId))
      .orderBy(asc(schema.autoReplyRules.createdAt));
  }

  async create(tenantId: string, userId: string, input: CreateAutoReplyRuleInput) {
    const [row] = await this.db
      .insert(schema.autoReplyRules)
      .values({
        tenantId,
        name: input.name,
        trigger: input.trigger,
        keyword: input.keyword ?? null,
        matchMode: input.matchMode,
        caseSensitive: input.caseSensitive,
        replyBody: input.replyBody,
        cooldownSeconds: input.cooldownSeconds,
        isActive: input.isActive,
        createdByUserId: userId,
      })
      .returning();
    return row;
  }

  async update(tenantId: string, id: string, input: UpdateAutoReplyRuleInput) {
    await this.assertOwned(tenantId, id);
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (input.name !== undefined) patch['name'] = input.name;
    if (input.trigger !== undefined) patch['trigger'] = input.trigger;
    if (input.keyword !== undefined) patch['keyword'] = input.keyword;
    if (input.matchMode !== undefined) patch['matchMode'] = input.matchMode;
    if (input.caseSensitive !== undefined) patch['caseSensitive'] = input.caseSensitive;
    if (input.replyBody !== undefined) patch['replyBody'] = input.replyBody;
    if (input.cooldownSeconds !== undefined) patch['cooldownSeconds'] = input.cooldownSeconds;
    if (input.isActive !== undefined) patch['isActive'] = input.isActive;
    const [row] = await this.db
      .update(schema.autoReplyRules)
      .set(patch)
      .where(and(
        eq(schema.autoReplyRules.id, id),
        eq(schema.autoReplyRules.tenantId, tenantId),
      ))
      .returning();
    return row;
  }

  async remove(tenantId: string, id: string) {
    await this.assertOwned(tenantId, id);
    await this.db
      .delete(schema.autoReplyRules)
      .where(and(
        eq(schema.autoReplyRules.id, id),
        eq(schema.autoReplyRules.tenantId, tenantId),
      ));
    return { id };
  }

  /**
   * Evaluate active rules against an inbound event and return rule IDs that
   * should fire (cooldown-checked). Called from IngestProcessor.
   */
  async evaluateAndFire(
    tx: Tx,
    params: {
      tenantId: string;
      contactId: string;
      conversationId: string;
      triggerType: 'keyword' | 'follow' | 'any_inbound';
      text: string | undefined;
    },
  ): Promise<string[]> {
    const { tenantId, contactId, conversationId, triggerType, text } = params;

    // Load active rules that could match
    const rules = await tx
      .select()
      .from(schema.autoReplyRules)
      .where(and(
        eq(schema.autoReplyRules.tenantId, tenantId),
        eq(schema.autoReplyRules.isActive, true),
      ))
      .orderBy(asc(schema.autoReplyRules.createdAt));

    const matched: typeof schema.autoReplyRules.$inferSelect[] = [];

    for (const rule of rules) {
      if (!this.matchesTrigger(rule, triggerType, text)) continue;
      if (!(await this.cooldownPassed(tx, rule, contactId))) continue;
      matched.push(rule);
    }

    if (matched.length === 0) return [];

    // Record fires and return reply bodies
    const now = new Date();
    for (const rule of matched) {
      await tx.insert(schema.autoReplyFires).values({
        tenantId,
        ruleId: rule.id,
        contactId,
        conversationId,
        firedAt: now,
      });
    }

    return matched.map((r) => r.replyBody);
  }

  private matchesTrigger(
    rule: typeof schema.autoReplyRules.$inferSelect,
    triggerType: 'keyword' | 'follow' | 'any_inbound',
    text: string | undefined,
  ): boolean {
    if (rule.trigger === 'follow') return triggerType === 'follow';
    if (rule.trigger === 'any_inbound') return triggerType === 'any_inbound' || triggerType === 'keyword';
    // keyword trigger
    if (triggerType !== 'keyword') return false;
    if (!text || !rule.keyword) return false;
    return this.matchesKeyword(rule.keyword, text, rule.matchMode, rule.caseSensitive);
  }

  private matchesKeyword(
    keyword: string,
    text: string,
    matchMode: string,
    caseSensitive: boolean,
  ): boolean {
    const needle = caseSensitive ? keyword : keyword.toLowerCase();
    const haystack = caseSensitive ? text : text.toLowerCase();
    switch (matchMode) {
      case 'equals':
        return haystack === needle;
      case 'startsWith':
        return haystack.startsWith(needle);
      case 'regex': {
        try {
          const flags = caseSensitive ? '' : 'i';
          return new RegExp(keyword, flags).test(text);
        } catch {
          return false;
        }
      }
      case 'contains':
      default:
        return haystack.includes(needle);
    }
  }

  private async cooldownPassed(
    tx: Tx,
    rule: typeof schema.autoReplyRules.$inferSelect,
    contactId: string,
  ): Promise<boolean> {
    if (rule.cooldownSeconds <= 0) return true;

    const [row] = await tx
      .select({ lastFiredAt: max(schema.autoReplyFires.firedAt) })
      .from(schema.autoReplyFires)
      .where(and(
        eq(schema.autoReplyFires.ruleId, rule.id),
        eq(schema.autoReplyFires.contactId, contactId),
      ));

    if (!row?.lastFiredAt) return true;

    const elapsed = (Date.now() - row.lastFiredAt.getTime()) / 1000;
    return elapsed >= rule.cooldownSeconds;
  }

  private async assertOwned(tenantId: string, id: string): Promise<void> {
    const [row] = await this.db
      .select({ id: schema.autoReplyRules.id })
      .from(schema.autoReplyRules)
      .where(and(
        eq(schema.autoReplyRules.id, id),
        eq(schema.autoReplyRules.tenantId, tenantId),
      ))
      .limit(1);
    if (!row) throw new NotFoundException('Auto-reply rule not found');
  }
}
