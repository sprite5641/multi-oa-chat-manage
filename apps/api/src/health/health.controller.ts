import { Controller, Get, Inject, Res, SetMetadata } from '@nestjs/common';
import { collectDefaultMetrics, register } from 'prom-client';
import type { FastifyReply } from 'fastify';
import { DRIZZLE } from '../infra/database/database.module';
import { REDIS } from '../infra/redis/redis.module';
import type Redis from 'ioredis';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import { IS_PUBLIC_KEY } from '../common/guards/session.guard';

const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

collectDefaultMetrics({ prefix: 'oa_' });

@Controller()
export class HealthController {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Public()
  @Get('healthz')
  healthz(): { status: string } {
    return { status: 'ok' };
  }

  @Public()
  @Get('readyz')
  async readyz(): Promise<{ status: string; checks: Record<string, string> }> {
    const checks: Record<string, string> = {};

    try {
      await this.db.execute(sql`SELECT 1`);
      checks['postgres'] = 'ok';
    } catch {
      checks['postgres'] = 'fail';
    }

    try {
      await this.redis.ping();
      checks['redis'] = 'ok';
    } catch {
      checks['redis'] = 'fail';
    }

    const allOk = Object.values(checks).every((v) => v === 'ok');
    return { status: allOk ? 'ok' : 'degraded', checks };
  }

  @Public()
  @Get('metrics')
  async metrics(@Res() reply: FastifyReply): Promise<void> {
    const metrics = await register.metrics();
    await reply
      .header('Content-Type', register.contentType)
      .send(metrics);
  }
}
