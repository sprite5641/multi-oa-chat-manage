import { Test, TestingModule } from '@nestjs/testing';
import { NestFastifyApplication, FastifyAdapter } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module';
import fastifySecureSession from '@fastify/secure-session';
import { DRIZZLE } from '../src/infra/database/database.module';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../src/db/schema';

// AC4: Automated RLS test — cross-tenant data access must fail 100% of the time.
// Requires live Postgres with migrations applied (task #2).
// Run with: pnpm --filter @oa-chat-center/api test:e2e

describe('RLS isolation (e2e) — AC4', () => {
  let app: NestFastifyApplication;
  let db: PostgresJsDatabase<typeof schema>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );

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

    db = moduleFixture.get(DRIZZLE);
  });

  afterAll(async () => {
    await app.close();
  });

  it('SET LOCAL app.current_tenant restricts SELECT to one tenant', async () => {
    // Create two tenants directly (bypass RLS using superuser connection)
    const [tenantA] = await db
      .insert(schema.tenants)
      .values({ slug: `rls-test-a-${Date.now()}`, name: 'Tenant A', plan: 'free', region: 'th' })
      .returning();
    const [tenantB] = await db
      .insert(schema.tenants)
      .values({ slug: `rls-test-b-${Date.now()}`, name: 'Tenant B', plan: 'free', region: 'th' })
      .returning();

    if (!tenantA || !tenantB) throw new Error('Failed to create test tenants');

    // Insert a conversation for tenant B
    const [userB] = await db
      .insert(schema.users)
      .values({ email: `rls-user-b-${Date.now()}@example.com`, displayName: 'User B' })
      .returning();
    if (!userB) throw new Error('Failed to create user B');

    const [channelB] = await db
      .insert(schema.channels)
      .values({
        tenantId: tenantB.id,
        lineChannelId: `test-channel-${Date.now()}`,
        channelSecretEnc: Buffer.from('test'),
        webhookHash: `hash-${Date.now()}`,
      })
      .returning();
    if (!channelB) throw new Error('Failed to create channel B');

    const [contactB] = await db
      .insert(schema.contacts)
      .values({
        tenantId: tenantB.id,
        channelId: channelB.id,
        lineUserId: `line-user-${Date.now()}`,
      })
      .returning();
    if (!contactB) throw new Error('Failed to create contact B');

    const [convB] = await db
      .insert(schema.conversations)
      .values({
        tenantId: tenantB.id,
        channelId: channelB.id,
        contactId: contactB.id,
      })
      .returning();
    if (!convB) throw new Error('Failed to create conversation B');

    // Now use a transaction with SET LOCAL to simulate tenant A's DB session.
    // Must SET ROLE app_user first — the superuser has BYPASSRLS and ignores policies.
    // SET does not accept parameterized values — embed UUID as a literal.
    const visibleConvs = await db.transaction(async (tx) => {
      await tx.execute(sql.raw(`SET LOCAL ROLE app_user`));
      await tx.execute(sql.raw(`SET LOCAL app.current_tenant = '${tenantA.id}'`));
      return tx.select().from(schema.conversations);
    });

    // Tenant A's session must not see Tenant B's conversation (AC4)
    const crossTenantLeak = visibleConvs.some((c) => c.id === convB.id);
    expect(crossTenantLeak).toBe(false);

    // Cleanup — use eq() for parameterized safety on DELETE
    const { eq, inArray } = await import('drizzle-orm');
    await db.delete(schema.conversations).where(eq(schema.conversations.id, convB.id));
    await db.delete(schema.contacts).where(eq(schema.contacts.id, contactB.id));
    await db.delete(schema.channels).where(eq(schema.channels.id, channelB.id));
    await db.delete(schema.tenants).where(inArray(schema.tenants.id, [tenantA.id, tenantB.id]));
  });
});
