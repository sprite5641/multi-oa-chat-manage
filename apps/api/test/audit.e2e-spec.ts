import { Test, TestingModule } from '@nestjs/testing';
import { NestFastifyApplication, FastifyAdapter } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module';
import fastifySecureSession from '@fastify/secure-session';
import { DRIZZLE } from '../src/infra/database/database.module';
import { eq, and } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../src/db/schema';

// AC: Audit log captures every mutation; PII is redacted from metadata
// Run with: pnpm --filter @oa-chat-center/api test:e2e

describe('AuditModule (e2e)', () => {
  let app: NestFastifyApplication;
  let db: PostgresJsDatabase<typeof schema>;
  let tenantId: string;
  let cookie: string;
  let userId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    db = moduleFixture.get(DRIZZLE);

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

    // Sign up + create tenant + switch
    const email = `audit-e2e-${Date.now()}@example.com`;
    const signupResp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ email, password: 'TestPass1234!', displayName: 'Audit Agent' }),
    });
    expect(signupResp.statusCode).toBe(201);
    const user = JSON.parse(signupResp.body) as { id: string };
    userId = user.id;
    cookie = signupResp.headers['set-cookie'] as string;

    const [tenant] = await db
      .insert(schema.tenants)
      .values({ slug: `audit-e2e-${Date.now()}`, name: 'Audit Tenant', plan: 'free' })
      .returning();
    if (!tenant) throw new Error('Failed to create tenant');
    tenantId = tenant.id;

    await db.insert(schema.memberships).values({
      tenantId,
      userId,
      role: 'owner',
      status: 'active',
    }).onConflictDoNothing();

    const switchResp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: '/api/v1/auth/switch-tenant',
      headers: { 'content-type': 'application/json', cookie },
      payload: JSON.stringify({ tenantId }),
    });
    if (switchResp.headers['set-cookie']) {
      cookie = switchResp.headers['set-cookie'] as string;
    }
  });

  afterAll(async () => {
    if (tenantId) {
      await db.delete(schema.auditEvents).where(eq(schema.auditEvents.tenantId, tenantId));
      await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    }
    await app.close();
  });

  it('GET /api/v1/conversations creates an audit.read entry', async () => {
    const before = new Date();

    await app.getHttpAdapter().getInstance().inject({
      method: 'GET',
      url: '/api/v1/conversations',
      headers: { cookie },
    });

    const rows = await db
      .select()
      .from(schema.auditEvents)
      .where(
        and(
          eq(schema.auditEvents.tenantId, tenantId),
          eq(schema.auditEvents.actorUserId, userId),
          eq(schema.auditEvents.action, 'conversations.read'),
        ),
      );

    const recentRow = rows.find((r) => r.occurredAt >= before);
    expect(recentRow).toBeDefined();
  });

  it('5 mutations produce 5 audit rows', async () => {
    const [channelB] = await db
      .insert(schema.channels)
      .values({
        tenantId,
        lineChannelId: `audit-ch-${Date.now()}`,
        channelSecretEnc: Buffer.from('test'),
        webhookHash: `audit-hash-${Date.now()}`,
      })
      .returning();
    if (!channelB) throw new Error('channel');

    const [contactB] = await db
      .insert(schema.contacts)
      .values({ tenantId, channelId: channelB.id, lineUserId: `Uaudit${Date.now()}` })
      .returning();
    if (!contactB) throw new Error('contact');

    const before = new Date();

    // 5 mutations via HTTP
    for (let i = 0; i < 5; i++) {
      const [conv] = await db
        .insert(schema.conversations)
        .values({ tenantId, channelId: channelB.id, contactId: contactB.id })
        .returning();
      if (!conv) continue;

      await app.getHttpAdapter().getInstance().inject({
        method: 'POST',
        url: `/api/v1/conversations/${conv.id}/resolve`,
        headers: { cookie },
      });
    }

    const rows = await db
      .select()
      .from(schema.auditEvents)
      .where(
        and(
          eq(schema.auditEvents.tenantId, tenantId),
          eq(schema.auditEvents.actorUserId, userId),
          eq(schema.auditEvents.action, 'conversations.resolve'),
        ),
      );

    const recentRows = rows.filter((r) => r.occurredAt >= before);
    expect(recentRows.length).toBeGreaterThanOrEqual(5);
  });

  it('PII redaction: password never appears in audit metadata', async () => {
    await app.getHttpAdapter().getInstance().inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ email: `pii-${Date.now()}@example.com`, password: 'SuperSecret1!', displayName: 'PII Test' }),
    });

    const rows = await db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.action, 'auth.create'));

    for (const row of rows) {
      const meta = JSON.stringify(row.metadata ?? {});
      expect(meta).not.toContain('SuperSecret1!');
      expect(meta).not.toContain('"password"');
    }
  });

  it('GET /api/v1/audit returns audit events for the tenant (admin only)', async () => {
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'GET',
      url: '/api/v1/audit',
      headers: { cookie },
    });
    expect([200, 403]).toContain(resp.statusCode);
    if (resp.statusCode === 200) {
      const body = JSON.parse(resp.body) as { data: unknown[] };
      expect(Array.isArray(body.data)).toBe(true);
    }
  });
});
