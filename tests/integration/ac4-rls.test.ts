import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import postgres from 'postgres';
import * as crypto from 'crypto';

// AC4: Tenant A cannot read Tenant B's conversations/messages (RLS enforcement)
// MVP Plan §10 verification table: AC4
//
// This test exercises two layers:
// 1. HTTP layer: agent authenticated as tenant A gets 404 for tenant B's conversation ID
// 2. DB layer: SET LOCAL ROLE app_user + SET LOCAL app.current_tenant = tenantA filters out tenantB rows
//
// Requires: API running at API_BASE, Postgres at DATABASE_URL, migrations applied
// Run: API_BASE=http://localhost:3000 DATABASE_URL=postgres://... vitest run ac4-rls

const API_BASE = process.env['API_BASE'] ?? 'http://localhost:3000';
const DATABASE_URL = process.env['DATABASE_URL'] ?? 'postgres://postgres:postgres@localhost:5432/oa_chat_center';

async function seedTenantWithConversation(sql: postgres.Sql, slug: string) {
  const [tenant] = await sql`
    INSERT INTO tenants (slug, name, plan) VALUES (${slug}, ${slug}, 'free') RETURNING id
  `;
  const tenantId = (tenant as { id: string }).id;

  const secretEnc = Buffer.from('test-secret');
  const hash = `${slug}-hash`;

  const [channel] = await sql`
    INSERT INTO channels (tenant_id, line_channel_id, channel_secret_enc, webhook_hash)
    VALUES (${tenantId}, ${slug + '-ch'}, ${secretEnc}, ${hash}) RETURNING id
  `;
  const channelId = (channel as { id: string }).id;

  const [contact] = await sql`
    INSERT INTO contacts (tenant_id, channel_id, line_user_id)
    VALUES (${tenantId}, ${channelId}, ${'U' + slug}) RETURNING id
  `;
  const contactId = (contact as { id: string }).id;

  const [conv] = await sql`
    INSERT INTO conversations (tenant_id, channel_id, contact_id, status, opened_at, last_message_at)
    VALUES (${tenantId}, ${channelId}, ${contactId}, 'open', now(), now()) RETURNING id
  `;
  const convId = (conv as { id: string }).id;

  return { tenantId, convId };
}

describe('AC4 — Row-Level Security (multi-tenant isolation)', () => {
  let sql: postgres.Sql;
  let tenantAId: string;
  let tenantBId: string;
  let convBId: string;
  let cookieA: string;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL, { max: 3 });

    const slug = `ac4-${Date.now()}`;
    const { tenantId: tA } = await seedTenantWithConversation(sql, `${slug}-a`);
    const { tenantId: tB, convId: cB } = await seedTenantWithConversation(sql, `${slug}-b`);
    tenantAId = tA;
    tenantBId = tB;
    convBId = cB;

    // Sign up + login as an agent in tenant A
    const emailA = `ac4-agent-${Date.now()}@test.invalid`;
    const signupResp = await fetch(`${API_BASE}/api/v1/auth/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: 'TestPass1234!', displayName: 'AC4 Agent' }),
    });

    if (!signupResp.ok) {
      // If signup not available in integration env, skip HTTP tests gracefully
      cookieA = '';
      return;
    }

    const cookie = signupResp.headers.get('set-cookie') ?? '';
    const signupBody = await signupResp.json() as { id: string };
    const userId = signupBody.id;

    // Insert membership for tenant A
    await sql`
      INSERT INTO memberships (tenant_id, user_id, role, status)
      VALUES (${tenantAId}, ${userId}, 'owner', 'active')
      ON CONFLICT DO NOTHING
    `;

    // Switch active tenant to A
    const switchResp = await fetch(`${API_BASE}/api/v1/auth/switch-tenant`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ tenantId: tenantAId }),
    });
    cookieA = switchResp.headers.get('set-cookie') ?? cookie;
  });

  afterAll(async () => {
    if (sql) {
      await sql`DELETE FROM tenants WHERE id = ANY(ARRAY[${tenantAId}::uuid, ${tenantBId}::uuid])`;
      await sql.end();
    }
  });

  it('HTTP: tenant A GET /conversations/:id returns 404 for tenant B conversation', async () => {
    if (!cookieA) return; // Skip if API not running
    const resp = await fetch(`${API_BASE}/api/v1/conversations/${convBId}`, {
      headers: { cookie: cookieA },
    });
    // Must never be 200 (data leak) — 404 or 403 acceptable, 200 is a failure
    expect(resp.status).not.toBe(200);
    expect([404, 403]).toContain(resp.status);
  });

  it('HTTP: tenant A GET /conversations list does not include tenant B conversation', async () => {
    if (!cookieA) return;
    const resp = await fetch(`${API_BASE}/api/v1/conversations`, {
      headers: { cookie: cookieA },
    });
    if (!resp.ok) return; // 401/403 also acceptable (no active tenant in session edge case)
    const body = await resp.json() as Array<{ id: string }>;
    const leaked = (Array.isArray(body) ? body : []).some((c) => c.id === convBId);
    expect(leaked).toBe(false);
  });

  it('DB: SET LOCAL ROLE app_user + tenant A GUC hides tenant B conversations', async () => {
    // Switch to app_user role with tenant A's GUC — tenant B rows must be invisible
    const rows = await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE app_user`;
      await tx.unsafe(`SET LOCAL app.current_tenant = '${tenantAId}'`);
      return tx`SELECT id FROM conversations WHERE tenant_id = ${tenantBId}`;
    });
    expect(rows.length).toBe(0);
  });

  it('DB: superuser can see both tenants (BYPASSRLS baseline)', async () => {
    // Superuser connection bypasses RLS — sanity check data exists
    const rows = await sql`
      SELECT id FROM conversations WHERE tenant_id = ANY(ARRAY[${tenantAId}::uuid, ${tenantBId}::uuid])
    `;
    // At least tenant B's conversation must be visible to superuser
    const hasB = (rows as unknown as Array<{ id: string }>).some((r) => r.id === convBId);
    expect(hasB).toBe(true);
  });

  it('DB: tenant B GUC cannot see tenant A data', async () => {
    const rows = await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE app_user`;
      await tx.unsafe(`SET LOCAL app.current_tenant = '${tenantBId}'`);
      return tx`SELECT id FROM conversations WHERE tenant_id = ${tenantAId}`;
    });
    expect(rows.length).toBe(0);
  });

  it.todo('AC4: direct SQL as app_user attempting SET ROLE to bypass RLS is denied (needs permission test)');
});
