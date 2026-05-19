import { Inject, Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import type Redis from 'ioredis'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { REDIS } from '../infra/redis/redis.module'
import { DRIZZLE } from '../infra/database/database.module'
import { channels, channelPushHistory } from '../db/schema'
import { eq, sql } from 'drizzle-orm'

export const PLAN_QUOTA: Record<string, number> = {
  free: 500,
  light: 15000,
  standard: 35000,
  pro: 100000,
}

export interface QuotaInfo {
  channelId: string
  used: number
  plan: string
  planQuota: number
  percent: number
  daysIntoMonth: number
  daysInMonth: number
  projectedEom: number
  projectedOver: boolean
}

function redisKey(channelId: string, yearMonth: string): string {
  return `channel:${channelId}:push:${yearMonth}`
}

function currentYearMonth(): string {
  const d = new Date()
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function daysInMonth(yearMonth: string): number {
  const [y, m] = yearMonth.split('-').map(Number)
  return new Date(y!, m!, 0).getUTCDate()
}

function daysIntoMonth(): number {
  return new Date().getUTCDate()
}

@Injectable()
export class PushQuotaService {
  private readonly logger = new Logger(PushQuotaService.name)

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof import('../db/schema')>,
  ) {}

  /** Called by OutboundProcessor after each successful LINE push */
  async increment(channelId: string): Promise<void> {
    const key = redisKey(channelId, currentYearMonth())
    await this.redis.incr(key)
    // Set expiry to 35 days so old keys self-clean
    await this.redis.expire(key, 35 * 24 * 60 * 60)
  }

  async getCount(channelId: string, yearMonth?: string): Promise<number> {
    const ym = yearMonth ?? currentYearMonth()
    const val = await this.redis.get(redisKey(channelId, ym))
    return val ? parseInt(val, 10) : 0
  }

  async getQuota(channelId: string): Promise<QuotaInfo> {
    const [channel] = await this.db
      .select()
      .from(channels)
      .where(eq(channels.id, channelId))
      .limit(1)

    if (!channel) throw new Error(`Channel ${channelId} not found`)

    const plan = 'free'
    const planQuota = PLAN_QUOTA[plan] ?? PLAN_QUOTA.free!
    const ym = currentYearMonth()
    const used = await this.getCount(channelId, ym)
    const dim = daysInMonth(ym)
    const dayIn = daysIntoMonth()
    const projectedEom = dayIn > 0 ? Math.round((used / dayIn) * dim) : 0
    const percent = Math.round((used / planQuota) * 100)

    return {
      channelId,
      used,
      plan,
      planQuota,
      percent,
      daysIntoMonth: dayIn,
      daysInMonth: dim,
      projectedEom,
      projectedOver: projectedEom > planQuota,
    }
  }

  /** Nightly: persist Redis counts into the DB */
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async persistCountsToDB(): Promise<void> {
    this.logger.log('Running nightly push-quota persist job')
    const ym = currentYearMonth()

    const allChannels = await this.db.select({ id: channels.id }).from(channels)

    for (const { id } of allChannels) {
      const count = await this.getCount(id, ym)
      await this.db
        .update(channels)
        .set({
          pushCountInPeriod: count,
          pushQuotaPeriodStart: `${ym}-01`,
        })
        .where(eq(channels.id, id))
    }
  }

  /** Monthly: archive previous month and reset */
  @Cron('0 1 1 * *') // 01:00 on the 1st of each month
  async archivePreviousMonth(): Promise<void> {
    const now = new Date()
    const prevMonth = new Date(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)
    const ym = `${prevMonth.getUTCFullYear()}-${String(prevMonth.getUTCMonth() + 1).padStart(2, '0')}`

    this.logger.log(`Archiving push quota for ${ym}`)

    const allChannels = await this.db
      .select({ id: channels.id, tenantId: channels.tenantId })
      .from(channels)

    for (const { id, tenantId } of allChannels) {
      const count = await this.getCount(id, ym)
      if (count === 0) continue

      await this.db
        .insert(channelPushHistory)
        .values({ channelId: id, tenantId, yearMonth: ym, count })
        .onConflictDoUpdate({
          target: [channelPushHistory.channelId, channelPushHistory.yearMonth],
          set: { count: sql`excluded.count`, archivedAt: new Date() },
        })
    }

    // Reset DB counter for new period
    await this.db
      .update(channels)
      .set({ pushCountInPeriod: 0, pushQuotaPeriodStart: `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01` })
  }
}
