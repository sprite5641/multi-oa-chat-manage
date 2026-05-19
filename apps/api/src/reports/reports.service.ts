import { Injectable, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';

export interface ReportOverview {
  range: { from: string; to: string; days: number };
  totals: {
    openConversations: number;
    resolvedConversations: number;
    newConversations: number;
    inboundMessages: number;
    outboundMessages: number;
  };
  responseTime: {
    avgFirstResponseSeconds: number | null;
    p50FirstResponseSeconds: number | null;
    samples: number;
  };
  agents: Array<{
    userId: string | null;
    displayName: string | null;
    email: string | null;
    resolved: number;
    avgFirstResponseSeconds: number | null;
  }>;
}

export interface DashboardData {
  range: { from: string; to: string; days: number };
  totals: {
    openConversations: number;
    resolvedConversations: number;
    newConversations: number;
    inboundMessages: number;
    outboundMessages: number;
    totalContacts: number;
  };
  deltas: {
    openConversations: number | null;
    resolvedConversations: number | null;
    newConversations: number | null;
    inboundMessages: number | null;
    outboundMessages: number | null;
    totalContacts: number | null;
  };
  trend: Array<{ date: string; inbound: number; outbound: number; newConversations: number }>;
  heatmap: Array<{ dow: number; hour: number; count: number }>;
  topTags: Array<{ tag: string; count: number }>;
  channelBreakdown: Array<{ channelId: string; displayName: string | null; inbound: number; outbound: number }>;
  agentLeaderboard: Array<{
    userId: string | null;
    displayName: string | null;
    email: string | null;
    resolved: number;
    avgFirstResponseSeconds: number | null;
  }>;
}

type OverviewRow = {
  open_conversations: string;
  resolved_conversations: string;
  new_conversations: string;
  inbound_messages: string;
  outbound_messages: string;
} & Record<string, unknown>;

type RtRow = {
  avg_seconds: string | null;
  p50_seconds: string | null;
  samples: string;
} & Record<string, unknown>;

type AgentRow = {
  user_id: string | null;
  display_name: string | null;
  email: string | null;
  resolved: string;
  avg_seconds: string | null;
} & Record<string, unknown>;

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async overview(tenantId: string, days: number): Promise<ReportOverview> {
    const safeDays = Math.min(Math.max(days, 1), 90);
    const to = new Date();
    const from = new Date(to.getTime() - safeDays * 24 * 60 * 60 * 1000);

    const totalsRows = await this.db.execute<OverviewRow>(sql`
      SELECT
        COUNT(*) FILTER (WHERE c.status = 'open') AS open_conversations,
        COUNT(*) FILTER (WHERE c.status = 'resolved' AND c.resolved_at >= ${from}) AS resolved_conversations,
        COUNT(*) FILTER (WHERE c.opened_at >= ${from}) AS new_conversations,
        (
          SELECT COUNT(*) FROM messages m
          WHERE m.tenant_id = ${tenantId}
            AND m.direction = 'inbound'
            AND m.created_at >= ${from}
        ) AS inbound_messages,
        (
          SELECT COUNT(*) FROM messages m
          WHERE m.tenant_id = ${tenantId}
            AND m.direction = 'outbound'
            AND m.created_at >= ${from}
        ) AS outbound_messages
      FROM conversations c
      WHERE c.tenant_id = ${tenantId}
    `);
    const totalsRow = totalsRows[0];

    const rtRows = await this.db.execute<RtRow>(sql`
      SELECT
        AVG(EXTRACT(EPOCH FROM (first_response_at - opened_at))) AS avg_seconds,
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (first_response_at - opened_at))) AS p50_seconds,
        COUNT(*) AS samples
      FROM conversations
      WHERE tenant_id = ${tenantId}
        AND first_response_at IS NOT NULL
        AND opened_at >= ${from}
    `);
    const rtRow = rtRows[0];

    const agentRows = await this.db.execute<AgentRow>(sql`
      SELECT
        u.id AS user_id,
        u.display_name,
        u.email::text AS email,
        COUNT(c.id) FILTER (WHERE c.status = 'resolved' AND c.resolved_at >= ${from}) AS resolved,
        AVG(EXTRACT(EPOCH FROM (c.first_response_at - c.opened_at)))
          FILTER (WHERE c.first_response_at IS NOT NULL AND c.opened_at >= ${from}) AS avg_seconds
      FROM conversations c
      LEFT JOIN users u ON u.id = c.assignee_id
      WHERE c.tenant_id = ${tenantId}
        AND c.assignee_id IS NOT NULL
        AND c.opened_at >= ${from}
      GROUP BY u.id, u.display_name, u.email
      ORDER BY resolved DESC NULLS LAST
      LIMIT 50
    `);

    return {
      range: { from: from.toISOString(), to: to.toISOString(), days: safeDays },
      totals: {
        openConversations: toNum(totalsRow?.open_conversations),
        resolvedConversations: toNum(totalsRow?.resolved_conversations),
        newConversations: toNum(totalsRow?.new_conversations),
        inboundMessages: toNum(totalsRow?.inbound_messages),
        outboundMessages: toNum(totalsRow?.outbound_messages),
      },
      responseTime: {
        avgFirstResponseSeconds: toFloat(rtRow?.avg_seconds),
        p50FirstResponseSeconds: toFloat(rtRow?.p50_seconds),
        samples: toNum(rtRow?.samples),
      },
      agents: agentRows.map((r) => ({
        userId: r.user_id,
        displayName: r.display_name,
        email: r.email,
        resolved: toNum(r.resolved),
        avgFirstResponseSeconds: toFloat(r.avg_seconds),
      })),
    };
  }

  async dashboard(tenantId: string, days: number): Promise<DashboardData> {
    const safeDays = Math.min(Math.max(days, 1), 90);
    const to = new Date();
    const from = new Date(to.getTime() - safeDays * 24 * 60 * 60 * 1000);
    const prevFrom = new Date(from.getTime() - safeDays * 24 * 60 * 60 * 1000);

    // ── Current period totals ────────────────────────────────────────────────
    type TotalsRow = {
      open_conversations: string;
      resolved_conversations: string;
      new_conversations: string;
      inbound_messages: string;
      outbound_messages: string;
    } & Record<string, unknown>;

    const totalsRows = await this.db.execute<TotalsRow>(sql`
      SELECT
        COUNT(*) FILTER (WHERE c.status = 'open') AS open_conversations,
        COUNT(*) FILTER (WHERE c.status = 'resolved' AND c.resolved_at >= ${from}) AS resolved_conversations,
        COUNT(*) FILTER (WHERE c.opened_at >= ${from}) AS new_conversations,
        (
          SELECT COUNT(*) FROM messages m
          WHERE m.tenant_id = ${tenantId}
            AND m.direction = 'inbound'
            AND m.created_at >= ${from}
        ) AS inbound_messages,
        (
          SELECT COUNT(*) FROM messages m
          WHERE m.tenant_id = ${tenantId}
            AND m.direction = 'outbound'
            AND m.created_at >= ${from}
        ) AS outbound_messages
      FROM conversations c
      WHERE c.tenant_id = ${tenantId}
    `);
    const cur = totalsRows[0];

    const contactsCountRows = await this.db.execute<{ total: string } & Record<string, unknown>>(sql`
      SELECT COUNT(*) AS total FROM contacts WHERE tenant_id = ${tenantId}
    `);
    const curContacts = toNum(contactsCountRows[0]?.total);

    // ── Prior period totals for deltas ──────────────────────────────────────
    const prevTotalsRows = await this.db.execute<TotalsRow>(sql`
      SELECT
        COUNT(*) FILTER (WHERE c.status = 'open') AS open_conversations,
        COUNT(*) FILTER (WHERE c.status = 'resolved' AND c.resolved_at >= ${prevFrom} AND c.resolved_at < ${from}) AS resolved_conversations,
        COUNT(*) FILTER (WHERE c.opened_at >= ${prevFrom} AND c.opened_at < ${from}) AS new_conversations,
        (
          SELECT COUNT(*) FROM messages m
          WHERE m.tenant_id = ${tenantId}
            AND m.direction = 'inbound'
            AND m.created_at >= ${prevFrom}
            AND m.created_at < ${from}
        ) AS inbound_messages,
        (
          SELECT COUNT(*) FROM messages m
          WHERE m.tenant_id = ${tenantId}
            AND m.direction = 'outbound'
            AND m.created_at >= ${prevFrom}
            AND m.created_at < ${from}
        ) AS outbound_messages
      FROM conversations c
      WHERE c.tenant_id = ${tenantId}
        AND c.opened_at >= ${prevFrom}
        AND c.opened_at < ${from}
    `);
    const prev = prevTotalsRows[0];

    const prevContactsRows = await this.db.execute<{ total: string } & Record<string, unknown>>(sql`
      SELECT COUNT(*) AS total FROM contacts WHERE tenant_id = ${tenantId} AND created_at < ${from}
    `);
    const prevContacts = toNum(prevContactsRows[0]?.total);

    // ── Trend: messages per day using generate_series ─────────────────────
    type TrendRow = {
      date: string;
      inbound: string;
      outbound: string;
      new_conversations: string;
    } & Record<string, unknown>;

    const trendRows = await this.db.execute<TrendRow>(sql`
      SELECT
        gs.day::date::text AS date,
        COALESCE(SUM(CASE WHEN m.direction = 'inbound' THEN 1 ELSE 0 END), 0) AS inbound,
        COALESCE(SUM(CASE WHEN m.direction = 'outbound' THEN 1 ELSE 0 END), 0) AS outbound,
        COALESCE((
          SELECT COUNT(*) FROM conversations c2
          WHERE c2.tenant_id = ${tenantId}
            AND c2.opened_at::date = gs.day::date
        ), 0) AS new_conversations
      FROM generate_series(${from}::timestamptz, ${to}::timestamptz, '1 day'::interval) AS gs(day)
      LEFT JOIN messages m
        ON m.tenant_id = ${tenantId}
        AND m.created_at::date = gs.day::date
      GROUP BY gs.day
      ORDER BY gs.day
    `);

    // ── Heatmap: inbound messages by day-of-week × hour ──────────────────
    type HeatmapRow = {
      dow: string;
      hour: string;
      count: string;
    } & Record<string, unknown>;

    const heatmapRows = await this.db.execute<HeatmapRow>(sql`
      SELECT
        EXTRACT(dow FROM created_at)::int AS dow,
        EXTRACT(hour FROM created_at)::int AS hour,
        COUNT(*) AS count
      FROM messages
      WHERE tenant_id = ${tenantId}
        AND direction = 'inbound'
        AND created_at >= ${from}
      GROUP BY 1, 2
      ORDER BY 1, 2
    `);

    // ── Top tags ─────────────────────────────────────────────────────────
    type TagRow = { tag: string; count: string } & Record<string, unknown>;

    const tagRows = await this.db.execute<TagRow>(sql`
      SELECT unnest(tags) AS tag, COUNT(*) AS count
      FROM contacts
      WHERE tenant_id = ${tenantId}
      GROUP BY 1
      ORDER BY 2 DESC
      LIMIT 10
    `);

    // ── Channel breakdown ─────────────────────────────────────────────────
    type ChannelRow = {
      channel_id: string;
      display_name: string | null;
      inbound: string;
      outbound: string;
    } & Record<string, unknown>;

    const channelRows = await this.db.execute<ChannelRow>(sql`
      SELECT
        ch.id AS channel_id,
        ch.display_name,
        COUNT(m.id) FILTER (WHERE m.direction = 'inbound') AS inbound,
        COUNT(m.id) FILTER (WHERE m.direction = 'outbound') AS outbound
      FROM channels ch
      LEFT JOIN messages m ON m.tenant_id = ${tenantId}
        AND m.created_at >= ${from}
        AND m.conversation_id IN (
          SELECT id FROM conversations cv WHERE cv.channel_id = ch.id AND cv.tenant_id = ${tenantId}
        )
      WHERE ch.tenant_id = ${tenantId}
      GROUP BY ch.id, ch.display_name
      ORDER BY (COUNT(m.id) FILTER (WHERE m.direction = 'inbound')) DESC
    `);

    // ── Agent leaderboard ─────────────────────────────────────────────────
    type AgentRow = {
      user_id: string | null;
      display_name: string | null;
      email: string | null;
      resolved: string;
      avg_seconds: string | null;
    } & Record<string, unknown>;

    const agentRows = await this.db.execute<AgentRow>(sql`
      SELECT
        u.id AS user_id,
        u.display_name,
        u.email::text AS email,
        COUNT(c.id) FILTER (WHERE c.status = 'resolved' AND c.resolved_at >= ${from}) AS resolved,
        AVG(EXTRACT(EPOCH FROM (c.first_response_at - c.opened_at)))
          FILTER (WHERE c.first_response_at IS NOT NULL AND c.opened_at >= ${from}) AS avg_seconds
      FROM conversations c
      LEFT JOIN users u ON u.id = c.assignee_id
      WHERE c.tenant_id = ${tenantId}
        AND c.assignee_id IS NOT NULL
        AND c.opened_at >= ${from}
      GROUP BY u.id, u.display_name, u.email
      ORDER BY resolved DESC NULLS LAST
      LIMIT 10
    `);

    const deltaPct = (curVal: number, prevVal: number): number | null => {
      if (prevVal === 0) return null;
      return Math.round(((curVal - prevVal) / prevVal) * 100);
    };

    const curOpen = toNum(cur?.open_conversations);
    const curResolved = toNum(cur?.resolved_conversations);
    const curNew = toNum(cur?.new_conversations);
    const curInbound = toNum(cur?.inbound_messages);
    const curOutbound = toNum(cur?.outbound_messages);

    const prevOpen = toNum(prev?.open_conversations);
    const prevResolved = toNum(prev?.resolved_conversations);
    const prevNew = toNum(prev?.new_conversations);
    const prevInbound = toNum(prev?.inbound_messages);
    const prevOutbound = toNum(prev?.outbound_messages);

    return {
      range: { from: from.toISOString(), to: to.toISOString(), days: safeDays },
      totals: {
        openConversations: curOpen,
        resolvedConversations: curResolved,
        newConversations: curNew,
        inboundMessages: curInbound,
        outboundMessages: curOutbound,
        totalContacts: curContacts,
      },
      deltas: {
        openConversations: deltaPct(curOpen, prevOpen),
        resolvedConversations: deltaPct(curResolved, prevResolved),
        newConversations: deltaPct(curNew, prevNew),
        inboundMessages: deltaPct(curInbound, prevInbound),
        outboundMessages: deltaPct(curOutbound, prevOutbound),
        totalContacts: deltaPct(curContacts, prevContacts),
      },
      trend: trendRows.map((r) => ({
        date: r.date,
        inbound: toNum(r.inbound),
        outbound: toNum(r.outbound),
        newConversations: toNum(r.new_conversations),
      })),
      heatmap: heatmapRows.map((r) => ({
        dow: toNum(r.dow),
        hour: toNum(r.hour),
        count: toNum(r.count),
      })),
      topTags: tagRows.map((r) => ({ tag: r.tag, count: toNum(r.count) })),
      channelBreakdown: channelRows.map((r) => ({
        channelId: r.channel_id,
        displayName: r.display_name,
        inbound: toNum(r.inbound),
        outbound: toNum(r.outbound),
      })),
      agentLeaderboard: agentRows.map((r) => ({
        userId: r.user_id,
        displayName: r.display_name,
        email: r.email,
        resolved: toNum(r.resolved),
        avgFirstResponseSeconds: toFloat(r.avg_seconds),
      })),
    };
  }
}

function toNum(v: string | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = typeof v === 'number' ? v : parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}
function toFloat(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
}
