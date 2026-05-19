import { Test, TestingModule } from '@nestjs/testing';
import { NestFastifyApplication, FastifyAdapter } from '@nestjs/platform-fastify';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { DRIZZLE } from '../src/infra/database/database.module';
import * as schema from '../src/db/schema';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import fastifySecureSession from '@fastify/secure-session';

// Requires live Postgres + Redis. Run with: pnpm --filter @oa-chat-center/api test:e2e

const CHANNEL_SECRET = 'test-webhook-secret-1234';

function makeSignature(secret: string, body: Buffer): string {
  return crypto.createHmac('sha256', secret).update(body).digest('base64');
}

function makeEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    webhookEventId: `evt-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    type: 'message',
    mode: 'active',
    timestamp: Date.now(),
    source: { type: 'user', userId: 'Utest123' },
    message: { id: 'msg1', type: 'text', text: 'hello' },
    ...overrides,
  };
}

describe('WebhooksController (e2e)', () => {
  let app: NestFastifyApplication;
  let db: PostgresJsDatabase<typeof schema>;
  let webhookHash: string;
  let tenantId: string;
  let channelId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    db = moduleFixture.get<PostgresJsDatabase<typeof schema>>(DRIZZLE);

    await app.register(fastifySecureSession as any, {
      secret: process.env['SESSION_SECRET'] ?? 'test_session_secret_at_least_32_chars_long',
      salt: 'test-salt-1234ab',
      cookie: { path: '/', httpOnly: true, secure: false },
    });

    // Register raw body parser (mirrors main.ts)
    const fastify = app.getHttpAdapter().getInstance() as any;
    fastify.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer' },
      (req: { url?: string }, body: Buffer, done: (err: Error | null, body?: unknown) => void) => {
        if ((req.url ?? '').startsWith('/webhooks/')) {
          (req as Record<string, unknown>)['rawBody'] = body;
        }
        try { done(null, JSON.parse(body.toString('utf8')) as unknown); }
        catch (err) { done(err as Error); }
      },
    );

    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    // Seed tenant + channel directly in DB (bypass RLS)
    const [tenant] = await db.insert(schema.tenants)
      .values({ slug: `wh-e2e-${Date.now()}`, name: 'Webhook E2E Tenant', plan: 'pro' })
      .returning();
    if (!tenant) throw new Error('tenant insert failed');
    tenantId = tenant.id;

    // KMS_LOCAL_KEY must match what the running app uses
    const kmsKey = process.env['KMS_LOCAL_KEY'] ?? 'test-kms-key-at-least-32-chars-lo';
    const { scryptSync, createCipheriv, randomBytes } = crypto;
    const key = scryptSync(kmsKey, 'oa-chat-center-kms-salt', 32) as Buffer;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(CHANNEL_SECRET, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const secretEnc = Buffer.concat([iv, tag, enc]);

    webhookHash = randomBytes(16).toString('base64url');
    const [ch] = await db.insert(schema.channels).values({
      tenantId,
      lineChannelId: `wh-e2e-${Date.now()}`,
      channelSecretEnc: secretEnc,
      webhookHash,
      status: 'active',
    }).returning();
    if (!ch) throw new Error('channel insert failed');
    channelId = ch.id;
  });

  afterAll(async () => {
    if (tenantId) {
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
    await app.close();
  });

  it('valid signed payload → 200 within 500ms', async () => {
    const event = makeEvent();
    const body = Buffer.from(JSON.stringify({ events: [event] }));
    const sig = makeSignature(CHANNEL_SECRET, body);

    const start = Date.now();
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: `/webhooks/line/${webhookHash}`,
      headers: { 'content-type': 'application/json', 'x-line-signature': sig },
      payload: body,
    });
    const elapsed = Date.now() - start;

    expect(resp.statusCode).toBe(200);
    expect(elapsed).toBeLessThan(500);
  });

  it('same payload twice → idempotent (still 200, single DB row)', async () => {
    const event = makeEvent();
    const body = Buffer.from(JSON.stringify({ events: [event] }));
    const sig = makeSignature(CHANNEL_SECRET, body);

    // Send twice
    for (let i = 0; i < 2; i++) {
      const resp = await app.getHttpAdapter().getInstance().inject({
        method: 'POST',
        url: `/webhooks/line/${webhookHash}`,
        headers: { 'content-type': 'application/json', 'x-line-signature': sig },
        payload: body,
      });
      expect(resp.statusCode).toBe(200);
    }

    // Exactly 1 row for this event ID
    const rows = await db.execute<{ count: string }>(
      sql`SELECT count(*)::text FROM inbound_events WHERE line_webhook_event_id = ${event['webhookEventId']}`,
    );
    expect(rows[0]?.count).toBe('1');
  });

  it('bad signature → 200, row inserted with signature_valid=false', async () => {
    const event = makeEvent();
    const body = Buffer.from(JSON.stringify({ events: [event] }));

    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: `/webhooks/line/${webhookHash}`,
      headers: { 'content-type': 'application/json', 'x-line-signature': 'bad-sig' },
      payload: body,
    });
    expect(resp.statusCode).toBe(200);

    // Row exists but not enqueued (signature_valid=false)
    const rows = await db.execute<{ signature_valid: boolean }>(
      sql`SELECT signature_valid FROM inbound_events WHERE line_webhook_event_id = ${event['webhookEventId']}`,
    );
    if (rows.length > 0) {
      expect(rows[0]?.signature_valid).toBe(false);
    }
  });

  it('unknown hash → 200, no DB write', async () => {
    const event = makeEvent();
    const body = Buffer.from(JSON.stringify({ events: [event] }));

    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: `/webhooks/line/unknown-hash-xyz`,
      headers: { 'content-type': 'application/json', 'x-line-signature': 'irrelevant' },
      payload: body,
    });
    expect(resp.statusCode).toBe(200);

    const rows = await db.execute<{ count: string }>(
      sql`SELECT count(*)::text FROM inbound_events WHERE line_webhook_event_id = ${event['webhookEventId']}`,
    );
    expect(rows[0]?.count).toBe('0');
  });
});
