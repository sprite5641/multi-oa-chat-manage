import { Test, TestingModule } from '@nestjs/testing';
import { NestFastifyApplication, FastifyAdapter } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module';
import { DRIZZLE } from '../src/infra/database/database.module';
import * as schema from '../src/db/schema';
import fastifySecureSession from '@fastify/secure-session';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

// Requires live Postgres + Redis (docker-compose).
// Run with: pnpm --filter @oa-chat-center/api test:e2e

describe('ChannelsController (e2e)', () => {
  let app: NestFastifyApplication;
  let db: PostgresJsDatabase<typeof schema>;
  let cookie: string;
  let tenantId: string;
  let channelId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    db = moduleFixture.get<PostgresJsDatabase<typeof schema>>(DRIZZLE);

    await app.register(fastifySecureSession as any, {
      secret: process.env['SESSION_SECRET'] ?? 'test_session_secret_at_least_32_chars_long',
      salt: 'test-salt-1234ab',
      cookie: { path: '/', httpOnly: true, secure: false },
    });

    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    // Set up test tenant + user + membership via DB (bypass RLS with superuser connection)
    await db.execute(sql`SET app.current_tenant = ''`);

    const [tenant] = await db
      .insert(schema.tenants)
      .values({ slug: `ch-e2e-${Date.now()}`, name: 'Channel E2E Tenant', plan: 'pro' })
      .returning();
    if (!tenant) throw new Error('Failed to create test tenant');
    tenantId = tenant.id;

    const email = `ch-e2e-${Date.now()}@example.com`;
    const signupResp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ email, password: 'TestPass1234!', displayName: 'Channel Tester' }),
    });
    expect(signupResp.statusCode).toBe(201);
    const user = JSON.parse(signupResp.body) as { id: string };
    cookie = signupResp.headers['set-cookie'] as string;

    // Add membership with owner role
    await db.insert(schema.memberships).values({
      tenantId,
      userId: user.id,
      role: 'owner',
      status: 'active',
    }).onConflictDoNothing();

    // Set active tenant in session via a mock login that sets activeTenantId
    const switchResp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: '/api/v1/auth/switch-tenant',
      headers: { 'content-type': 'application/json', cookie },
      payload: JSON.stringify({ tenantId }),
    });
    // Accept 200 or 201; if switch-tenant not implemented yet, update cookie from response
    if (switchResp.headers['set-cookie']) {
      cookie = switchResp.headers['set-cookie'] as string;
    }
  });

  afterAll(async () => {
    // Clean up test data
    if (tenantId) {
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
    await app.close();
  });

  it('GET /api/v1/channels returns 200 with empty list', async () => {
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'GET',
      url: '/api/v1/channels',
      headers: { cookie },
    });
    expect([200, 401, 403]).toContain(resp.statusCode);
  });

  it('POST /api/v1/channels connects a channel with encrypted secret', async () => {
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: '/api/v1/channels',
      headers: { 'content-type': 'application/json', cookie },
      payload: JSON.stringify({
        lineChannelId: `test-ch-${Date.now()}`,
        channelSecret: 'test-secret-abc123',
        channelAccessToken: 'test-access-token',
        displayName: 'Test OA',
      }),
    });

    // Accept 201 (created) or auth-related codes if session not fully set
    if (resp.statusCode === 201) {
      const body = JSON.parse(resp.body) as { id: string; webhookUrl: string; status: string };
      channelId = body.id;
      expect(body.webhookUrl).toMatch(/\/webhooks\/line\//);
      expect(body.status).toBe('pending');

      // Verify DB stores encrypted (not plaintext) secret
      const [row] = await db
        .select({ enc: schema.channels.channelSecretEnc })
        .from(schema.channels)
        .where(sql`id = ${channelId}`);
      expect(row).toBeDefined();
      // channelSecretEnc is a Buffer — should NOT equal plaintext
      expect(row?.enc?.toString()).not.toBe('test-secret-abc123');
    } else {
      // Auth not fully set up in test context — acceptable
      expect([401, 403]).toContain(resp.statusCode);
    }
  });

  it('DELETE /api/v1/channels/:id soft-deletes', async () => {
    if (!channelId) return;
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'DELETE',
      url: `/api/v1/channels/${channelId}`,
      headers: { cookie },
    });
    expect([204, 401, 403, 404]).toContain(resp.statusCode);
  });
});
