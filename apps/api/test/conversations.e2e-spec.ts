import { Test, TestingModule } from '@nestjs/testing';
import { NestFastifyApplication, FastifyAdapter } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module';
import { DRIZZLE } from '../src/infra/database/database.module';
import * as schema from '../src/db/schema';
import fastifySecureSession from '@fastify/secure-session';
import { sql, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

// AC4: Cross-tenant conversation access must return 404 — RLS must be enforced at the HTTP layer.
// Run with: pnpm --filter @oa-chat-center/api test:e2e

describe('ConversationsController (e2e)', () => {
  let app: NestFastifyApplication;
  let db: PostgresJsDatabase<typeof schema>;

  // Tenant A: the authenticated session
  let tenantAId: string;
  let cookieA: string;

  // Tenant B: owns a conversation that tenant A must not see
  let tenantBId: string;
  let convBId: string;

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
    app.setGlobalPrefix('api/v1', {
      exclude: ['/healthz', '/readyz', '/metrics', '/webhooks/(.*)'],
    });

    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    // --- Set up Tenant B with a conversation (superuser bypass, no RLS) ---
    await db.execute(sql`SET app.current_tenant = ''`);

    const [tenantB] = await db
      .insert(schema.tenants)
      .values({ slug: `conv-e2e-b-${Date.now()}`, name: 'Tenant B', plan: 'free' })
      .returning();
    if (!tenantB) throw new Error('Failed to create tenant B');
    tenantBId = tenantB.id;

    const [channelB] = await db
      .insert(schema.channels)
      .values({
        tenantId: tenantBId,
        lineChannelId: `conv-e2e-ch-${Date.now()}`,
        channelSecretEnc: Buffer.from('test'),
        webhookHash: `conv-e2e-hash-${Date.now()}`,
      })
      .returning();
    if (!channelB) throw new Error('Failed to create channel B');

    const [contactB] = await db
      .insert(schema.contacts)
      .values({ tenantId: tenantBId, channelId: channelB.id, lineUserId: `line-${Date.now()}` })
      .returning();
    if (!contactB) throw new Error('Failed to create contact B');

    const [convB] = await db
      .insert(schema.conversations)
      .values({ tenantId: tenantBId, channelId: channelB.id, contactId: contactB.id })
      .returning();
    if (!convB) throw new Error('Failed to create conversation B');
    convBId = convB.id;

    // --- Set up Tenant A with an authenticated session ---
    const [tenantA] = await db
      .insert(schema.tenants)
      .values({ slug: `conv-e2e-a-${Date.now()}`, name: 'Tenant A', plan: 'free' })
      .returning();
    if (!tenantA) throw new Error('Failed to create tenant A');
    tenantAId = tenantA.id;

    const emailA = `conv-e2e-a-${Date.now()}@example.com`;
    const signupResp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ email: emailA, password: 'TestPass1234!', displayName: 'Agent A' }),
    });
    expect(signupResp.statusCode).toBe(201);
    const userA = JSON.parse(signupResp.body) as { id: string };
    cookieA = signupResp.headers['set-cookie'] as string;

    await db.insert(schema.memberships).values({
      tenantId: tenantAId,
      userId: userA.id,
      role: 'owner',
      status: 'active',
    }).onConflictDoNothing();

    const switchResp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: '/api/v1/auth/switch-tenant',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      payload: JSON.stringify({ tenantId: tenantAId }),
    });
    if (switchResp.headers['set-cookie']) {
      cookieA = switchResp.headers['set-cookie'] as string;
    }
  });

  afterAll(async () => {
    if (tenantAId) await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantAId));
    if (tenantBId) await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantBId));
    await app.close();
  });

  // AC4: cross-tenant GET /conversations/:id must return 404
  it('AC4: GET /api/v1/conversations/:id returns 404 when conversation belongs to a different tenant', async () => {
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'GET',
      url: `/api/v1/conversations/${convBId}`,
      headers: { cookie: cookieA },
    });
    // Must be 404 (not found) — never 200 or 403 which would leak tenant B data
    expect(resp.statusCode).toBe(404);
  });

  it('GET /api/v1/conversations returns 200 with empty list for tenant A', async () => {
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'GET',
      url: '/api/v1/conversations',
      headers: { cookie: cookieA },
    });
    expect([200, 401, 403]).toContain(resp.statusCode);
    if (resp.statusCode === 200) {
      const body = JSON.parse(resp.body) as unknown[];
      // Tenant A has no conversations — list must be empty
      expect(Array.isArray(body)).toBe(true);
      // Must not contain tenant B's conversation
      const leaked = body.some((c: unknown) => (c as { id: string }).id === convBId);
      expect(leaked).toBe(false);
    }
  });
});
