import { Injectable, Inject, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type Redis from 'ioredis';
import { REDIS } from '../infra/redis/redis.module';

const ONLINE_TTL_SECONDS = 30;
const PRESENCE_CHANNEL_PREFIX = 'presence:tenant:';

export interface PresenceEvent {
  userId: string;
  online: boolean;
  tenantId: string;
}

@Injectable()
export class PresenceService {
  private readonly logger = new Logger(PresenceService.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  private onlineKey(userId: string): string {
    return `agent:${userId}:online`;
  }

  private tenantSetKey(tenantId: string): string {
    return `tenant:${tenantId}:online_agents`;
  }

  async handleConnect(userId: string, tenantId: string): Promise<void> {
    await this.redis.set(this.onlineKey(userId), '1', 'EX', ONLINE_TTL_SECONDS);
    await this.redis.sadd(this.tenantSetKey(tenantId), userId);
    await this.broadcastPresence(tenantId);
  }

  async handleDisconnect(userId: string, tenantId: string): Promise<void> {
    await this.redis.del(this.onlineKey(userId));
    // Do not immediately SREM — sweeper will clean on next run.
    // This avoids race conditions with rapid reconnect.
    await this.broadcastPresence(tenantId);
  }

  async handleHeartbeat(userId: string, tenantId: string): Promise<void> {
    const exists = await this.redis.exists(this.onlineKey(userId));
    if (exists) {
      await this.redis.expire(this.onlineKey(userId), ONLINE_TTL_SECONDS);
    } else {
      // Reconnected without proper connect event
      await this.redis.set(this.onlineKey(userId), '1', 'EX', ONLINE_TTL_SECONDS);
      await this.redis.sadd(this.tenantSetKey(tenantId), userId);
    }
  }

  async getOnlineAgents(tenantId: string): Promise<string[]> {
    return this.redis.smembers(this.tenantSetKey(tenantId));
  }

  // Sweeper: every 30s remove stale entries from tenant sets
  @Cron('*/30 * * * * *')
  async sweepStaleSessions(): Promise<void> {
    // Scan for all tenant online-agent sets
    let cursor = '0';
    do {
      const [nextCursor, keys] = await this.redis.scan(cursor, 'MATCH', 'tenant:*:online_agents', 'COUNT', 100);
      cursor = nextCursor;

      for (const setKey of keys) {
        const tenantId = setKey.split(':')[1];
        if (!tenantId) continue;

        const members = await this.redis.smembers(setKey);
        const stale: string[] = [];

        for (const userId of members) {
          const alive = await this.redis.exists(this.onlineKey(userId));
          if (!alive) stale.push(userId);
        }

        if (stale.length > 0) {
          await this.redis.srem(setKey, ...stale);
          this.logger.debug(`Swept ${stale.length} stale agents from tenant ${tenantId}`);
          await this.broadcastPresence(tenantId);
        }
      }
    } while (cursor !== '0');
  }

  private async broadcastPresence(tenantId: string): Promise<void> {
    const onlineAgents = await this.getOnlineAgents(tenantId);
    const event: { type: string; tenantId: string; onlineAgents: string[] } = {
      type: 'presence',
      tenantId,
      onlineAgents,
    };
    await this.redis.publish(`${PRESENCE_CHANNEL_PREFIX}${tenantId}`, JSON.stringify(event));
  }
}
