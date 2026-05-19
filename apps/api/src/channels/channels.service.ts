import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { eq, and, sql } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type Redis from 'ioredis';
import { DRIZZLE } from '../infra/database/database.module';
import { REDIS } from '../infra/redis/redis.module';
import { KmsService } from '../infra/kms/kms.service';
import * as schema from '../db/schema';
import type {
  ConnectChannelDto,
  ListChannelsQuery,
  UpdateChannelDto,
} from './dto/channel.dto';

const CHANNEL_HASH_TTL = 300; // 5 minutes

export interface ChannelResponse {
  id: string;
  tenantId: string;
  lineChannelId: string;
  lineProviderId: string | null;
  webhookHash: string;
  webhookUrl: string;
  displayName: string | null;
  pictureUrl: string | null;
  status: string;
  pushCountInPeriod: number;
  webhookVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class ChannelsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly kms: KmsService,
  ) {}

  async connect(tenantId: string, dto: ConnectChannelDto, apiBase: string): Promise<ChannelResponse> {
    // Check dedup
    const existing = await this.db
      .select({ id: schema.channels.id })
      .from(schema.channels)
      .where(and(
        eq(schema.channels.tenantId, tenantId),
        eq(schema.channels.lineChannelId, dto.lineChannelId),
      ))
      .limit(1);

    if (existing.length > 0) throw new ConflictException('Channel already connected for this tenant');

    const webhookHash = randomBytes(16).toString('base64url');
    const channelSecretEnc = this.kms.encrypt(dto.channelSecret);
    const channelAccessTokenEnc = dto.channelAccessToken
      ? this.kms.encrypt(dto.channelAccessToken)
      : null;

    const insertValues: typeof schema.channels.$inferInsert = {
      tenantId,
      lineChannelId: dto.lineChannelId,
      channelSecretEnc,
      webhookHash,
      status: 'pending',
    };
    if (channelAccessTokenEnc) insertValues.channelAccessTokenEnc = channelAccessTokenEnc;
    if (dto.assertionPublicKeyPem) insertValues.assertionSigningKeyId = `pem:${dto.lineChannelId}`;
    if (dto.displayName) insertValues.displayName = dto.displayName;

    const [channel] = await this.db
      .insert(schema.channels)
      .values(insertValues)
      .returning();

    if (!channel) throw new Error('Failed to create channel');
    return this.toResponse(channel, apiBase);
  }

  async list(
    tenantId: string,
    apiBase: string,
    query: ListChannelsQuery = {},
  ): Promise<ChannelResponse[]> {
    const conditions = [eq(schema.channels.tenantId, tenantId)];
    if (query.status && query.status !== 'all') {
      conditions.push(eq(schema.channels.status, query.status));
    }
    const rows = await this.db
      .select()
      .from(schema.channels)
      .where(and(...conditions));

    return rows.map((r) => this.toResponse(r, apiBase));
  }

  async findOneResponse(
    tenantId: string,
    id: string,
    apiBase: string,
  ): Promise<ChannelResponse> {
    const channel = await this.findById(tenantId, id);
    return this.toResponse(channel, apiBase);
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateChannelDto,
    apiBase: string,
  ): Promise<ChannelResponse> {
    // Ensure existence + tenant scope
    await this.findById(tenantId, id);

    const patch: Partial<typeof schema.channels.$inferInsert> & { updatedAt: Date } = {
      updatedAt: new Date(),
    };
    if (dto.displayName !== undefined) patch.displayName = dto.displayName;
    if (dto.pictureUrl !== undefined) patch.pictureUrl = dto.pictureUrl;
    if (dto.status !== undefined) patch.status = dto.status;
    if (dto.channelSecret !== undefined) {
      patch.channelSecretEnc = this.kms.encrypt(dto.channelSecret);
    }
    if (dto.channelAccessToken !== undefined) {
      patch.channelAccessTokenEnc =
        dto.channelAccessToken === null ? null : this.kms.encrypt(dto.channelAccessToken);
    }
    if (dto.assertionPublicKeyPem !== undefined) {
      patch.assertionSigningKeyId =
        dto.assertionPublicKeyPem === null ? null : `pem:${id}`;
    }

    const [updated] = await this.db
      .update(schema.channels)
      .set(patch)
      .where(and(eq(schema.channels.id, id), eq(schema.channels.tenantId, tenantId)))
      .returning();

    if (!updated) throw new NotFoundException('Channel not found');

    // Invalidate webhook-hash cache since channel data changed
    await this.redis.del(`channel:hash:${updated.webhookHash}`);
    return this.toResponse(updated, apiBase);
  }

  async findById(tenantId: string, id: string): Promise<typeof schema.channels.$inferSelect> {
    const [channel] = await this.db
      .select()
      .from(schema.channels)
      .where(and(
        eq(schema.channels.id, id),
        eq(schema.channels.tenantId, tenantId),
      ))
      .limit(1);

    if (!channel) throw new NotFoundException('Channel not found');
    return channel;
  }

  async findByWebhookHash(webhookHash: string): Promise<typeof schema.channels.$inferSelect | null> {
    const [channel] = await this.db
      .select()
      .from(schema.channels)
      .where(eq(schema.channels.webhookHash, webhookHash))
      .limit(1);

    return channel ?? null;
  }

  async findByWebhookHashCached(webhookHash: string): Promise<typeof schema.channels.$inferSelect | null> {
    const cacheKey = `channel:hash:${webhookHash}`;
    const cached = await this.redis.get(cacheKey);
    if (cached === 'null') return null;
    if (cached) {
      try {
        return JSON.parse(cached) as typeof schema.channels.$inferSelect;
      } catch {
        // fall through to DB
      }
    }

    const channel = await this.findByWebhookHash(webhookHash);
    await this.redis.setex(cacheKey, CHANNEL_HASH_TTL, channel ? JSON.stringify(channel) : 'null');
    return channel;
  }

  async markVerified(id: string, tenantId: string, apiBase: string): Promise<ChannelResponse> {
    const [channel] = await this.db
      .update(schema.channels)
      .set({ status: 'active', webhookVerifiedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(schema.channels.id, id), eq(schema.channels.tenantId, tenantId)))
      .returning();

    if (!channel) throw new NotFoundException('Channel not found');
    return this.toResponse(channel, apiBase);
  }

  async softDelete(id: string, tenantId: string): Promise<void> {
    const result = await this.db
      .update(schema.channels)
      .set({ status: 'suspended', updatedAt: new Date() })
      .where(and(eq(schema.channels.id, id), eq(schema.channels.tenantId, tenantId)))
      .returning({ id: schema.channels.id, webhookHash: schema.channels.webhookHash });

    if (result.length === 0) throw new NotFoundException('Channel not found');
    const row = result[0];
    if (row) await this.redis.del(`channel:hash:${row.webhookHash}`);
  }

  async incrementPushCount(channelId: string): Promise<void> {
    await this.db
      .update(schema.channels)
      .set({
        pushCountInPeriod: sql`${schema.channels.pushCountInPeriod} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.channels.id, channelId));
  }

  decryptSecret(channel: typeof schema.channels.$inferSelect): string {
    return this.kms.decrypt(channel.channelSecretEnc);
  }

  decryptAccessToken(channel: typeof schema.channels.$inferSelect): string | null {
    if (!channel.channelAccessTokenEnc) return null;
    return this.kms.decrypt(channel.channelAccessTokenEnc);
  }

  private toResponse(row: typeof schema.channels.$inferSelect, apiBase: string): ChannelResponse {
    return {
      id: row.id,
      tenantId: row.tenantId,
      lineChannelId: row.lineChannelId,
      lineProviderId: row.lineProviderId,
      webhookHash: row.webhookHash,
      webhookUrl: `${apiBase}/webhooks/line/${row.webhookHash}`,
      displayName: row.displayName,
      pictureUrl: row.pictureUrl,
      status: row.status,
      pushCountInPeriod: row.pushCountInPeriod,
      webhookVerifiedAt: row.webhookVerifiedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
