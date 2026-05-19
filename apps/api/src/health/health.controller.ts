import { Controller, Get, Inject, Res, SetMetadata } from '@nestjs/common';
import { collectDefaultMetrics, register } from 'prom-client';
import type { FastifyReply } from 'fastify';
import { HeadBucketCommand } from '@aws-sdk/client-s3';
import type { Meilisearch, Health } from 'meilisearch';
import { DRIZZLE } from '../infra/database/database.module';
import { REDIS } from '../infra/redis/redis.module';
import { R2Service } from '../infra/r2/r2.service';
import { MEILI } from '../search/meilisearch.module';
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
    private readonly r2: R2Service,
    @Inject(MEILI) private readonly meili: Meilisearch,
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

    await Promise.all([
      this.db.execute(sql`SELECT 1`)
        .then(() => { checks['postgres'] = 'ok'; })
        .catch(() => { checks['postgres'] = 'fail'; }),

      this.redis.ping()
        .then(() => { checks['redis'] = 'ok'; })
        .catch(() => { checks['redis'] = 'fail'; }),

      this.r2.getClient().send(new HeadBucketCommand({ Bucket: this.r2.getBucket() }))
        .then(() => { checks['r2'] = 'ok'; })
        .catch(() => { checks['r2'] = 'fail'; }),

      this.meili.health()
        .then((h: Health) => { checks['meilisearch'] = h.status === 'available' ? 'ok' : 'fail'; })
        .catch(() => { checks['meilisearch'] = 'fail'; }),
    ]);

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
