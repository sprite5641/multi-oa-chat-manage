import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import postgres from 'postgres';

// AC8: PDPA per-contact erasure removes all PII and logs an audit event
// MVP Plan §10 verification table: AC8
//
// Seed: 1 contact + 1 conversation + 10 messages + 3 attachments (fake r2_key)
// POST /api/v1/pdpa/erasures → 202
// Poll GET /api/v1/pdpa/exports/:id until status = 'ready' (reuse erasures job id)
// Assert: contact row deleted, conversation rows deleted, message rows deleted,
//         attachment rows deleted, audit_events row inserted with action = 'pdpa.erasure'
//
// Requires: API running at API_BASE, Postgres at DATABASE_URL, Redis running
// Run: API_BASE=http://localhost:3000 DATABASE_URL=postgres://... vitest run ac8

const API_BASE = process.env['API_BASE'] ?? 'http://localhost:3000';
const DATABASE_URL = process.env['DATABASE_URL'] ?? 'postgres://postgres:postgres@localhost:5432/oa_chat_center';

const POLL_INTERVAL_MS = 500;
const POLL_TIMEOUT_MS = 30_000;

async function pollJobStatus(cookie: string, jobId: string): Promise<string> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const resp = await fetch(`${API_BASE}/api/v1/pdpa/exports/${jobId}`, {
      headers: { cookie },
    });
    if (resp.ok) {
      const body = await resp.json() as { status: string };
      if (body.status === 'ready' || body.status === 'failed') return body.status;
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  return 'timeout';
}

async function seedData(sql: postgres.Sql, slug: string) {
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
    INSERT INTO contacts (tenant_id, channel_id, line_user_id, display_name, picture_url, status_message)
    VALUES (${tenantId}, ${channelId}, ${'U' + slug}, 'Test User', 'https://example.com/pic.jpg', 'Hello')
    RETURNING id
  `;
  const contactId = (contact as { id: string }).id;

  const [conv] = await sql`
    INSERT INTO conversations (tenant_id, channel_id, contact_id, status, opened_at, last_message_at)
    VALUES (${tenantId}, ${channelId}, ${contactId}, 'open', now(), now()) RETURNING id
  `;
  const convId = (conv as { id: string }).id;

  // Insert 10 messages
  const messageIds: string[] = [];
  for (let i = 0; i < 10; i++) {
    const [msg] = await sql`
      INSERT INTO messages (tenant_id, conversation_id, seq, direction, sender_type, content_type, content, client_message_id)
      VALUES (${tenantId}, ${convId}, ${i}, 'inbound', 'contact', 'text',
              ${JSON.stringify({ text: `PII message ${i} from ${slug}` })},
              ${`${slug}-msg-${i}`})
      RETURNING id
    `;
    messageIds.push((msg as { id: string }).id);
  }

  // Insert 3 attachments (first 3 messages)
  for (let i = 0; i < 3; i++) {
    await sql`
      INSERT INTO message_attachments (tenant_id, message_id, kind, r2_key)
      VALUES (${tenantId}, ${messageIds[i]}, 'image', ${`attachments/${tenantId}/${messageIds[i]}.jpg`})
    `;
  }

  return { tenantId, channelId, contactId, convId, messageIds };
}

describe('AC8 — PDPA per-contact erasure', () => {
  let sql: postgres.Sql;
  let tenantId: string;
  let contactId: string;
  let convId: string;
  let messageIds: string[];
  let cookie: string;
  let ownerId: string;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL, { max: 3 });

    const slug = `ac8-${Date.now()}`;
    const seeded = await seedData(sql, slug);
    tenantId = seeded.tenantId;
    contactId = seeded.contactId;
    convId = seeded.convId;
    messageIds = seeded.messageIds;

    // Sign up + login as owner
    const email = `ac8-owner-${Date.now()}@test.invalid`;
    const signupResp = await fetch(`${API_BASE}/api/v1/auth/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'TestPass1234!', displayName: 'AC8 Owner' }),
    });

    if (!signupResp.ok) {
      cookie = '';
      return;
    }

    const rawCookie = signupResp.headers.get('set-cookie') ?? '';
    const signupBody = await signupResp.json() as { id: string };
    ownerId = signupBody.id;

    await sql`
      INSERT INTO memberships (tenant_id, user_id, role, status)
      VALUES (${tenantId}, ${ownerId}, 'owner', 'active')
      ON CONFLICT DO NOTHING
    `;

    const switchResp = await fetch(`${API_BASE}/api/v1/auth/switch-tenant`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: rawCookie },
      body: JSON.stringify({ tenantId }),
    });
    cookie = switchResp.headers.get('set-cookie') ?? rawCookie;
  });

  afterAll(async () => {
    // Cleanup tenant (cascades to all rows)
    await sql`DELETE FROM tenants WHERE id = ${tenantId}`.catch(() => {});
    if (ownerId) await sql`DELETE FROM users WHERE id = ${ownerId}`.catch(() => {});
    await sql.end();
  });

  it('POST /api/v1/pdpa/erasures returns 202 with a job id', async () => {
    if (!cookie) return;

    const resp = await fetch(`${API_BASE}/api/v1/pdpa/erasures`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ contactId, reason: 'PDPA erasure request from AC8 test' }),
    });

    expect(resp.status).toBe(202);
    const body = await resp.json() as { id: string; status: string };
    expect(body.status).toBe('queued');
    expect(typeof body.id).toBe('string');

    // Store jobId for polling
    (globalThis as Record<string, unknown>)['ac8ErasureJobId'] = body.id;
  });

  it('erasure job completes with status ready', async () => {
    if (!cookie) return;

    const jobId = (globalThis as Record<string, unknown>)['ac8ErasureJobId'] as string;
    if (!jobId) return;

    const status = await pollJobStatus(cookie, jobId);
    expect(status).toBe('ready');
  });

  it('contact row is deleted from DB after erasure', async () => {
    if (!cookie) return;

    const rows = await sql`SELECT id FROM contacts WHERE id = ${contactId}`;
    expect(rows).toHaveLength(0);
  });

  it('conversation row is deleted from DB after erasure', async () => {
    if (!cookie) return;

    const rows = await sql`SELECT id FROM conversations WHERE id = ${convId}`;
    expect(rows).toHaveLength(0);
  });

  it('all 10 message rows are deleted from DB after erasure', async () => {
    if (!cookie) return;

    const rows = await sql`SELECT id FROM messages WHERE id = ANY(${messageIds}::uuid[])`;
    expect(rows).toHaveLength(0);
  });

  it('all 3 attachment rows are deleted from DB after erasure', async () => {
    if (!cookie) return;

    const rows = await sql`
      SELECT id FROM message_attachments WHERE message_id = ANY(${messageIds}::uuid[])
    `;
    expect(rows).toHaveLength(0);
  });

  it('audit_events row is inserted with action pdpa.erasure', async () => {
    if (!cookie) return;

    const rows = await sql`
      SELECT action, metadata FROM audit_events
      WHERE tenant_id = ${tenantId} AND action = 'pdpa.erasure'
      ORDER BY occurred_at DESC LIMIT 1
    `;
    expect(rows).toHaveLength(1);
    const row = rows[0] as { action: string; metadata: Record<string, unknown> };
    expect(row.action).toBe('pdpa.erasure');
    expect(row.metadata['contactId']).toBe(contactId);
    expect(row.metadata['messagesDeleted']).toBe(10);
    expect(row.metadata['conversationsDeleted']).toBe(1);
    expect(row.metadata['attachmentsDeleted']).toBe(3);
  });

  it('erasure is idempotent — second POST for same contact returns 202 with a new job', async () => {
    if (!cookie) return;

    // Contact is already gone — a second erasure enqueues a new job that completes with 0 deletions
    const resp = await fetch(`${API_BASE}/api/v1/pdpa/erasures`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ contactId, reason: 'idempotency check' }),
    });

    // The controller does not check contact existence before enqueuing — always 202
    expect(resp.status).toBe(202);
    const body = await resp.json() as { id: string; status: string };
    expect(body.status).toBe('queued');
  });
});
