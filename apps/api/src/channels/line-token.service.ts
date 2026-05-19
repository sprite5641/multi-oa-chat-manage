import { Injectable, Inject, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { eq, and, lte } from 'drizzle-orm';
import * as crypto from 'crypto';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import { KmsService } from '../infra/kms/kms.service';
import { LineClient } from '@oa-chat-center/line-sdk-wrapper';
import * as schema from '../db/schema';

const TOKEN_TTL_DAYS = 25;
const REFRESH_THRESHOLD_DAYS = 7;

interface CachedClient {
  client: LineClient;
  expiresAt: number;
}

@Injectable()
export class LineTokenService {
  private readonly logger = new Logger(LineTokenService.name);
  private readonly clientCache = new Map<string, CachedClient>();

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly kms: KmsService,
  ) {}

  getClientForChannel(channel: typeof schema.channels.$inferSelect): LineClient {
    const cached = this.clientCache.get(channel.id);
    if (cached && Date.now() < cached.expiresAt) return cached.client;

    const channelSecret = this.kms.decrypt(channel.channelSecretEnc);
    const staticToken = channel.channelAccessTokenEnc
      ? this.kms.decrypt(channel.channelAccessTokenEnc)
      : undefined;

    let tokenSource: ConstructorParameters<typeof LineClient>[0]['tokenSource'];

    if (staticToken) {
      tokenSource = { staticToken };
    } else {
      // v2.1 assertion: key stored as PEM in assertionSigningKeyId field prefixed with 'pem:'
      const keyPem = channel.assertionSigningKeyId?.startsWith('pem:')
        ? channel.assertionSigningKeyId.slice(4)
        : '';
      const assertionSigningKey = keyPem
        ? crypto.createPrivateKey(keyPem)
        : crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;

      tokenSource = { channelId: channel.lineChannelId, assertionSigningKey };
    }

    const client = new LineClient({
      channelId: channel.lineChannelId,
      channelSecret,
      tokenSource,
    });

    this.clientCache.set(channel.id, {
      client,
      expiresAt: Date.now() + TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });

    return client;
  }

  @Cron('0 0 * * *')
  async refreshExpiringTokens(): Promise<void> {
    const threshold = new Date(Date.now() + REFRESH_THRESHOLD_DAYS * 24 * 60 * 60 * 1000);

    const channels = await this.db
      .select()
      .from(schema.channels)
      .where(and(
        eq(schema.channels.status, 'active'),
        lte(schema.channels.updatedAt, threshold),
      ));

    for (const channel of channels) {
      try {
        // Evict cache to force fresh client on next use
        this.clientCache.delete(channel.id);
        this.logger.log(`Evicted token cache for channel ${channel.id}`);
      } catch (err) {
        this.logger.error(`Failed to refresh token for channel ${channel.id}`, err);
      }
    }
  }
}
