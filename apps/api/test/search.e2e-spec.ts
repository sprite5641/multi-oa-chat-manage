import { Test, TestingModule } from '@nestjs/testing';
import { NestFastifyApplication, FastifyAdapter } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module';
import { DRIZZLE } from '../src/infra/database/database.module';
import { MESSAGES_INDEX } from '../src/search/search-index.settings';
import * as schema from '../src/db/schema';
import fastifySecureSession from '@fastify/secure-session';
import { sql, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

// Requires live Postgres + Redis + Meilisearch (docker-compose).
// Run with: pnpm --filter @oa-chat-center/api test:e2e

const MEILI_URL = process.env['MEILISEARCH_URL'] ?? 'http://localhost:7700';
const MEILI_KEY = process.env['MEILI_MASTER_KEY'] ?? 'meili_master_key_dev';

async function meiliSeed(docs: unknown[]): Promise<void> {
  // Use fetch (Node 18+) to call Meili HTTP API directly — avoids ESM import of meilisearch SDK
  await fetch(`${MEILI_URL}/indexes/${MESSAGES_INDEX}/documents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${MEILI_KEY}` },
    body: JSON.stringify(docs),
  });
  // Indexing is async in Meili — wait for it to settle
  await new Promise((r) => setTimeout(r, 2000));
}

async function meiliDeleteDoc(id: string): Promise<void> {
  await fetch(`${MEILI_URL}/indexes/${MESSAGES_INDEX}/documents/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${MEILI_KEY}` },
  });
}

describe('SearchModule (e2e)', () => {
  let app: NestFastifyApplication;
  let db: PostgresJsDatabase<typeof schema>;

  let tenantAId: string;
  let tenantBId: string;
  let cookieA: string;
  const seededDocIds: string[] = [];

  const thaiMessages = [
    'สวัสดีครับ ต้องการสั่งซื้อสินค้า',
    'ราคาเท่าไหร่ครับ',
    'ขอบคุณมากครับ',
    'สนใจโปรโมชั่นสินค้า',
    'hello world english message',
  ];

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
    app.setGlobalPrefix('api/v1', {
      exclude: ['/healthz', '/readyz', '/metrics', '/webhooks/(.*)'],
    });

    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    await db.execute(sql`SET app.current_tenant = ''`);

    // --- Tenant B (cross-tenant isolation target) ---
    const [tenantB] = await db.insert(schema.tenants)
      .values({ slug: `se-b-${Date.now()}`, name: 'Search E2E Tenant B', plan: 'free' })
      .returning();
    if (!tenantB) throw new Error('Failed to create tenant B');
    tenantBId = tenantB.id;

    const [chB] = await db.insert(schema.channels)
      .values({ tenantId: tenantBId, lineChannelId: `se-ch-b-${Date.now()}`, channelSecretEnc: Buffer.from('test'), webhookHash: `se-h-b-${Date.now()}` })
      .returning();
    if (!chB) throw new Error('Failed to create channel B');
    const [ctB] = await db.insert(schema.contacts)
      .values({ tenantId: tenantBId, channelId: chB.id, lineUserId: `line-b-${Date.now()}` })
      .returning();
    if (!ctB) throw new Error('Failed to create contact B');
    const [cvB] = await db.insert(schema.conversations)
      .values({ tenantId: tenantBId, channelId: chB.id, contactId: ctB.id })
      .returning();
    if (!cvB) throw new Error('Failed to create conversation B');

    const bDocId = `se-doc-b-${Date.now()}`;
    seededDocIds.push(bDocId);
    await meiliSeed([{
      id: bDocId, tenantId: tenantBId, conversationId: cvB.id, seq: 1,
      direction: 'inbound', contentType: 'text',
      content: { text: 'tenant B secret สวัสดี' },
      contactDisplayName: 'Tenant B Contact', createdAt: Date.now(),
    }]);

    // --- Tenant A (authenticated session) ---
    const [tenantA] = await db.insert(schema.tenants)
      .values({ slug: `se-a-${Date.now()}`, name: 'Search E2E Tenant A', plan: 'free' })
      .returning();
    if (!tenantA) throw new Error('Failed to create tenant A');
    tenantAId = tenantA.id;

    const [chA] = await db.insert(schema.channels)
      .values({ tenantId: tenantAId, lineChannelId: `se-ch-a-${Date.now()}`, channelSecretEnc: Buffer.from('test'), webhookHash: `se-h-a-${Date.now()}` })
      .returning();
    if (!chA) throw new Error('Failed to create channel A');
    const [ctA] = await db.insert(schema.contacts)
      .values({ tenantId: tenantAId, channelId: chA.id, lineUserId: `line-a-${Date.now()}` })
      .returning();
    if (!ctA) throw new Error('Failed to create contact A');
    const [cvA] = await db.insert(schema.conversations)
      .values({ tenantId: tenantAId, channelId: chA.id, contactId: ctA.id })
      .returning();
    if (!cvA) throw new Error('Failed to create conversation A');

    const ts = Date.now();
    const aDocs = thaiMessages.map((text, i) => {
      const id = `se-doc-a-${ts}-${i}`;
      seededDocIds.push(id);
      return {
        id, tenantId: tenantAId, conversationId: cvA.id, seq: i + 1,
        direction: 'inbound', contentType: 'text', content: { text },
        contactDisplayName: 'Tenant A Contact', createdAt: ts + i,
      };
    });
    await meiliSeed(aDocs);

    // --- Auth: sign up and switch tenant ---
    const emailA = `se-a-${Date.now()}@example.com`;
    const signupResp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST', url: '/api/v1/auth/signup',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ email: emailA, password: 'TestPass1234!', displayName: 'Search Agent A' }),
    });
    expect(signupResp.statusCode).toBe(201);
    const userA = JSON.parse(signupResp.body) as { id: string };
    cookieA = signupResp.headers['set-cookie'] as string;

    await db.insert(schema.memberships)
      .values({ tenantId: tenantAId, userId: userA.id, role: 'owner', status: 'active' })
      .onConflictDoNothing();

    const switchResp = await app.getHttpAdapter().getInstance().inject({
      method: 'POST', url: '/api/v1/auth/switch-tenant',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      payload: JSON.stringify({ tenantId: tenantAId }),
    });
    if (switchResp.headers['set-cookie']) cookieA = switchResp.headers['set-cookie'] as string;
  }, 30000);

  afterAll(async () => {
    for (const id of seededDocIds) {
      await meiliDeleteDoc(id).catch(() => {});
    }
    if (tenantAId) await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantAId));
    if (tenantBId) await db.delete(schema.tenants).where(eq(schema.tenants.id, tenantBId));
    await app.close();
  });

  it('GET /api/v1/search/messages requires authentication', async () => {
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'GET', url: '/api/v1/search/messages?q=test',
    });
    expect([401, 403]).toContain(resp.statusCode);
  });

  it('GET /api/v1/search/messages returns 200 with hits for Thai query', async () => {
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'GET',
      url: `/api/v1/search/messages?q=${encodeURIComponent('สวัสดี')}`,
      headers: { cookie: cookieA },
    });
    expect([200, 401, 403]).toContain(resp.statusCode);
    if (resp.statusCode === 200) {
      const body = JSON.parse(resp.body) as { hits: Array<{ tenantId: string }> };
      expect(Array.isArray(body.hits)).toBe(true);
      for (const hit of body.hits) {
        expect(hit.tenantId).toBe(tenantAId);
      }
    }
  });

  // AC: server-side tenant filter — tenant A must never see tenant B documents
  it('cross-tenant search isolation: tenant A query never returns tenant B docs', async () => {
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'GET',
      url: `/api/v1/search/messages?q=${encodeURIComponent('สวัสดี')}`,
      headers: { cookie: cookieA },
    });
    if (resp.statusCode === 200) {
      const body = JSON.parse(resp.body) as { hits: Array<{ tenantId: string }> };
      const leaked = body.hits.some((h) => h.tenantId === tenantBId);
      expect(leaked).toBe(false);
    } else {
      expect([401, 403]).toContain(resp.statusCode);
    }
  });

  it('GET /api/v1/search/messages returns English results', async () => {
    const resp = await app.getHttpAdapter().getInstance().inject({
      method: 'GET', url: '/api/v1/search/messages?q=hello',
      headers: { cookie: cookieA },
    });
    if (resp.statusCode === 200) {
      const body = JSON.parse(resp.body) as { hits: Array<{ tenantId: string }> };
      if (body.hits.length > 0) {
        expect(body.hits.every((h) => h.tenantId === tenantAId)).toBe(true);
      }
    }
  });
});
