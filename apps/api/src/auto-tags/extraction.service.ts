import { Injectable, Inject, Logger } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';

// E.164-ish or Thai phone numbers. Allows optional +country, spaces, dashes, parens.
// Minimum 8 digits to avoid false positives.
const PHONE_REGEX = /(?:\+?\d{1,3}[\s-]?)?(?:\(\d{1,4}\)[\s-]?)?\d{2,4}[\s-]?\d{2,4}[\s-]?\d{2,4}/g;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

interface RuleRow {
  id: string;
  keyword: string;
  tag: string;
  matchMode: string;
  caseSensitive: boolean;
}

interface ContactMeta {
  extractedEmails?: string[];
  extractedPhones?: string[];
  [key: string]: unknown;
}

@Injectable()
export class ExtractionService {
  private readonly logger = new Logger(ExtractionService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  /**
   * Apply extraction + auto-tag rules to a freshly-inserted inbound text message.
   * Idempotent: re-running on the same text yields the same metadata/tags.
   *
   * @param tx The active drizzle transaction.
   */
  async applyToInboundText(
    tx: PostgresJsDatabase<typeof schema>,
    params: { tenantId: string; contactId: string; text: string },
  ): Promise<{ extractedEmails: string[]; extractedPhones: string[]; addedTags: string[] }> {
    const { tenantId, contactId, text } = params;
    if (!text || text.trim().length === 0) {
      return { extractedEmails: [], extractedPhones: [], addedTags: [] };
    }

    const emails = uniq(matchAll(text, EMAIL_REGEX).map((m) => m.toLowerCase()));
    const phonesRaw = matchAll(text, PHONE_REGEX)
      .map(normalizePhone)
      .filter((p): p is string => !!p);
    const phones = uniq(phonesRaw);

    // Load active rules for this tenant.
    const rules: RuleRow[] = await tx
      .select({
        id: schema.autoTagRules.id,
        keyword: schema.autoTagRules.keyword,
        tag: schema.autoTagRules.tag,
        matchMode: schema.autoTagRules.matchMode,
        caseSensitive: schema.autoTagRules.caseSensitive,
      })
      .from(schema.autoTagRules)
      .where(and(
        eq(schema.autoTagRules.tenantId, tenantId),
        eq(schema.autoTagRules.isActive, true),
      ));

    const matchedTags = uniq(rules
      .filter((r) => matchRule(text, r))
      .map((r) => r.tag));

    if (emails.length === 0 && phones.length === 0 && matchedTags.length === 0) {
      return { extractedEmails: [], extractedPhones: [], addedTags: [] };
    }

    // Merge metadata and tags into the contact row.
    const [existing] = await tx
      .select({ tags: schema.contacts.tags, metadata: schema.contacts.metadata })
      .from(schema.contacts)
      .where(and(
        eq(schema.contacts.id, contactId),
        eq(schema.contacts.tenantId, tenantId),
      ))
      .limit(1);
    if (!existing) return { extractedEmails: [], extractedPhones: [], addedTags: [] };

    const meta: ContactMeta = { ...((existing.metadata as ContactMeta | null) ?? {}) };
    const mergedEmails = uniq([...(meta.extractedEmails ?? []), ...emails]);
    const mergedPhones = uniq([...(meta.extractedPhones ?? []), ...phones]);
    if (mergedEmails.length > 0) meta.extractedEmails = mergedEmails;
    if (mergedPhones.length > 0) meta.extractedPhones = mergedPhones;

    const mergedTags = uniq([...(existing.tags ?? []), ...matchedTags]);

    await tx
      .update(schema.contacts)
      .set({
        metadata: meta,
        tags: mergedTags,
        updatedAt: new Date(),
      })
      .where(and(
        eq(schema.contacts.id, contactId),
        eq(schema.contacts.tenantId, tenantId),
      ));

    return {
      extractedEmails: emails,
      extractedPhones: phones,
      addedTags: matchedTags.filter((t) => !(existing.tags ?? []).includes(t)),
    };
  }
}

function matchAll(text: string, re: RegExp): string[] {
  // Reset before exec — RegExp with `g` flag carries state.
  re.lastIndex = 0;
  return Array.from(text.matchAll(re), (m) => m[0]);
}

function uniq<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

/** Strip non-digits and require >=8 digits to count as a phone. */
function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return raw.startsWith('+') ? '+' + digits : digits;
}

function matchRule(text: string, rule: RuleRow): boolean {
  const haystack = rule.caseSensitive ? text : text.toLowerCase();
  const needle = rule.caseSensitive ? rule.keyword : rule.keyword.toLowerCase();
  switch (rule.matchMode) {
    case 'equals':
      return haystack.trim() === needle.trim();
    case 'startsWith':
      return haystack.startsWith(needle);
    case 'regex':
      try {
        return new RegExp(rule.keyword, rule.caseSensitive ? '' : 'i').test(text);
      } catch {
        return false;
      }
    case 'contains':
    default:
      return haystack.includes(needle);
  }
}
