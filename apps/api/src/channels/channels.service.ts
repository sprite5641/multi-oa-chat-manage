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
import type { ConnectChannelDto } from './dto/channel.dto';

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

  async list(tenantId: string, apiBase: string): Promise<ChannelResponse[]> {
    const rows = await this.db
      .select()
      .from(schema.channels)
      .where(and(
        eq(schema.channels.tenantId, tenantId),
        eq(schema.channels.status, 'active'),
      ));

    return rows.map((r) => this.toResponse(r, apiBase));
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
      .returning({ id: schema.channels.id });

    if (result.length === 0) throw new NotFoundException('Channel not found');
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
