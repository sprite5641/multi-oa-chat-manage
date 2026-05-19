import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { and, asc, eq, sql, count } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';
import type { CreateSegmentInput, UpdateSegmentInput, SegmentDefinition, SegmentRule } from './dto/segment.dto';

type Db = PostgresJsDatabase<typeof schema>;

@Injectable()
export class SegmentsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
  ) {}

  list(tenantId: string) {
    return this.db
      .select({
        id: schema.segments.id,
        name: schema.segments.name,
        description: schema.segments.description,
        definition: schema.segments.definition,
        isActive: schema.segments.isActive,
        contactCount: schema.segments.contactCount,
        createdAt: schema.segments.createdAt,
        updatedAt: schema.segments.updatedAt,
      })
      .from(schema.segments)
      .where(eq(schema.segments.tenantId, tenantId))
      .orderBy(asc(schema.segments.createdAt));
  }

  async get(tenantId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(schema.segments)
      .where(and(
        eq(schema.segments.tenantId, tenantId),
        eq(schema.segments.id, id),
      ))
      .limit(1);
    if (!row) throw new NotFoundException('Segment not found');
    return row;
  }

  async create(tenantId: string, userId: string, input: CreateSegmentInput) {
    const [row] = await this.db
      .insert(schema.segments)
      .values({
        tenantId,
        name: input.name,
        description: input.description ?? null,
        definition: input.definition,
        isActive: input.isActive,
        createdByUserId: userId,
      })
      .returning();
    return row;
  }

  async update(tenantId: string, id: string, input: UpdateSegmentInput) {
    await this.assertOwned(tenantId, id);
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (input.name !== undefined) patch['name'] = input.name;
    if (input.description !== undefined) patch['description'] = input.description;
    if (input.definition !== undefined) patch['definition'] = input.definition;
    if (input.isActive !== undefined) patch['isActive'] = input.isActive;
    const [row] = await this.db
      .update(schema.segments)
      .set(patch)
      .where(and(
        eq(schema.segments.id, id),
        eq(schema.segments.tenantId, tenantId),
      ))
      .returning();
    return row;
  }

  async remove(tenantId: string, id: string) {
    await this.assertOwned(tenantId, id);
    await this.db
      .delete(schema.segments)
      .where(and(
        eq(schema.segments.id, id),
        eq(schema.segments.tenantId, tenantId),
      ));
    return { id };
  }

  /**
   * Recompute segment membership for a single contact.
   * Evaluates all active segments for the tenant and updates segment_contacts.
   */
  async recomputeContact(tenantId: string, contactId: string): Promise<void> {
    const [contact] = await this.db
      .select()
      .from(schema.contacts)
      .where(and(
        eq(schema.contacts.id, contactId),
        eq(schema.contacts.tenantId, tenantId),
      ))
      .limit(1);

    if (!contact) return;

    const activeSegments = await this.db
      .select()
      .from(schema.segments)
      .where(and(
        eq(schema.segments.tenantId, tenantId),
        eq(schema.segments.isActive, true),
      ));

    for (const segment of activeSegments) {
      const definition = segment.definition as SegmentDefinition;
      const matches = this.evaluateDefinition(contact, definition);

      if (matches) {
        // Upsert into segment_contacts
        await this.db.execute(
          sql`INSERT INTO segment_contacts (tenant_id, segment_id, contact_id)
              VALUES (${tenantId}, ${segment.id}, ${contactId})
              ON CONFLICT (segment_id, contact_id) DO NOTHING`,
        );
      } else {
        // Remove from segment_contacts if present
        await this.db
          .delete(schema.segmentContacts)
          .where(and(
            eq(schema.segmentContacts.segmentId, segment.id),
            eq(schema.segmentContacts.contactId, contactId),
          ));
      }
    }

    // Refresh contact_count for all affected segments
    await this.refreshCounts(tenantId, activeSegments.map((s) => s.id));
  }

  /**
   * Recompute ALL contacts for a single segment (used when segment definition changes).
   */
  async recomputeSegment(tenantId: string, segmentId: string): Promise<void> {
    const [segment] = await this.db
      .select()
      .from(schema.segments)
      .where(and(
        eq(schema.segments.id, segmentId),
        eq(schema.segments.tenantId, tenantId),
      ))
      .limit(1);

    if (!segment) return;

    const definition = segment.definition as SegmentDefinition;

    const allContacts = await this.db
      .select()
      .from(schema.contacts)
      .where(eq(schema.contacts.tenantId, tenantId));

    // Remove all existing memberships for this segment
    await this.db
      .delete(schema.segmentContacts)
      .where(and(
        eq(schema.segmentContacts.segmentId, segmentId),
        eq(schema.segmentContacts.tenantId, tenantId),
      ));

    // Reinsert matching contacts
    const matching = allContacts.filter((c) => this.evaluateDefinition(c, definition));
    if (matching.length > 0) {
      const values = matching.map((c) => ({
        tenantId,
        segmentId,
        contactId: c.id,
      }));
      await this.db.insert(schema.segmentContacts).values(values).onConflictDoNothing();
    }

    await this.refreshCounts(tenantId, [segmentId]);
  }

  /**
   * List contacts belonging to a segment (paginated).
   */
  async listContacts(tenantId: string, segmentId: string, cursor?: string, limit = 50) {
    await this.assertOwned(tenantId, segmentId);

    const rows = await this.db
      .select({
        id: schema.contacts.id,
        lineUserId: schema.contacts.lineUserId,
        displayName: schema.contacts.displayName,
        pictureUrl: schema.contacts.pictureUrl,
        isBlocked: schema.contacts.isBlocked,
        createdAt: schema.contacts.createdAt,
        addedAt: schema.segmentContacts.addedAt,
      })
      .from(schema.segmentContacts)
      .innerJoin(schema.contacts, eq(schema.segmentContacts.contactId, schema.contacts.id))
      .where(and(
        eq(schema.segmentContacts.segmentId, segmentId),
        eq(schema.segmentContacts.tenantId, tenantId),
        cursor ? sql`${schema.segmentContacts.addedAt} < ${cursor}::timestamptz` : undefined,
      ))
      .orderBy(asc(schema.segmentContacts.addedAt))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? items[items.length - 1]?.addedAt?.toISOString() ?? null : null;

    return { items, nextCursor };
  }

  // ─── Private helpers ──────────────────────────────────────────────────────

  private evaluateDefinition(
    contact: typeof schema.contacts.$inferSelect,
    definition: SegmentDefinition,
  ): boolean {
    if (!definition.rules || definition.rules.length === 0) return false;

    const results = definition.rules.map((rule) => this.evaluateRule(contact, rule));
    return definition.logic === 'and'
      ? results.every(Boolean)
      : results.some(Boolean);
  }

  private evaluateRule(
    contact: typeof schema.contacts.$inferSelect,
    rule: SegmentRule,
  ): boolean {
    const { field, op, value } = rule;

    switch (field) {
      case 'displayName': {
        const v = contact.displayName ?? '';
        return this.matchString(v, op, value);
      }
      case 'lineUserId': {
        return this.matchString(contact.lineUserId, op, value);
      }
      case 'language': {
        const v = contact.language ?? '';
        return this.matchString(v, op, value);
      }
      case 'tags': {
        const tags = (contact.tags ?? []) as string[];
        if (op === 'has_tag') return tags.includes(value);
        if (op === 'not_has_tag') return !tags.includes(value);
        return false;
      }
      case 'isBlocked': {
        if (op === 'is_true') return contact.isBlocked === true;
        if (op === 'is_false') return contact.isBlocked === false;
        return false;
      }
      case 'createdAt': {
        const contactDate = contact.createdAt?.getTime() ?? 0;
        const ruleDate = new Date(value).getTime();
        if (Number.isNaN(ruleDate)) return false;
        if (op === 'before') return contactDate < ruleDate;
        if (op === 'after') return contactDate > ruleDate;
        return false;
      }
      default:
        return false;
    }
  }

  private matchString(haystack: string, op: string, needle: string): boolean {
    const h = haystack.toLowerCase();
    const n = needle.toLowerCase();
    switch (op) {
      case 'equals': return h === n;
      case 'not_equals': return h !== n;
      case 'contains': return h.includes(n);
      case 'not_contains': return !h.includes(n);
      case 'starts_with': return h.startsWith(n);
      case 'ends_with': return h.endsWith(n);
      default: return false;
    }
  }

  private async refreshCounts(tenantId: string, segmentIds: string[]): Promise<void> {
    for (const segmentId of segmentIds) {
      const [row] = await this.db
        .select({ cnt: count() })
        .from(schema.segmentContacts)
        .where(and(
          eq(schema.segmentContacts.segmentId, segmentId),
          eq(schema.segmentContacts.tenantId, tenantId),
        ));
      const cnt = row?.cnt ?? 0;
      await this.db
        .update(schema.segments)
        .set({ contactCount: cnt })
        .where(eq(schema.segments.id, segmentId));
    }
  }

  private async assertOwned(tenantId: string, id: string): Promise<void> {
    const [row] = await this.db
      .select({ id: schema.segments.id })
      .from(schema.segments)
      .where(and(
        eq(schema.segments.id, id),
        eq(schema.segments.tenantId, tenantId),
      ))
      .limit(1);
    if (!row) throw new NotFoundException('Segment not found');
  }
}
