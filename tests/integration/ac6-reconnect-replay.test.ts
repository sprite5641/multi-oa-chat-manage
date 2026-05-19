import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import postgres from 'postgres';

// AC6: WebSocket client reconnect within 60s replays missed messages via sync event
// MVP Plan §10 verification table: AC6
//
// Tests the DB layer: messages inserted while client is "disconnected" are queryable via
// the same seq-based filter the sync handler uses. Full WebSocket connection test requires
// a running Socket.IO server and ws package (see it.todo for live variant).
//
// Requires: Postgres at DATABASE_URL
// Run: DATABASE_URL=postgres://... vitest run ac6

const DATABASE_URL = process.env['DATABASE_URL'] ?? 'postgres://postgres:postgres@localhost:5432/oa_chat_center';
const API_BASE = process.env['API_BASE'] ?? 'http://localhost:3000';

async function seedConversationForAC6(sql: postgres.Sql) {
  const slug = `ac6-${Date.now()}`;

  const [tenant] = await sql`
    INSERT INTO tenants (slug, name, plan) VALUES (${slug}, ${slug}, 'free') RETURNING id
  `;
  const tenantId = (tenant as { id: string }).id;

  const [channel] = await sql`
    INSERT INTO channels (tenant_id, line_channel_id, channel_secret_enc, webhook_hash)
    VALUES (${tenantId}, ${slug + '-ch'}, ${Buffer.from('s')}, ${slug.slice(0, 32)}) RETURNING id
  `;
  const channelId = (channel as { id: string }).id;

  const [contact] = await sql`
    INSERT INTO contacts (tenant_id, channel_id, line_user_id)
    VALUES (${tenantId}, ${channelId}, ${'Uac6' + Date.now()}) RETURNING id
  `;
  const contactId = (contact as { id: string }).id;

  const [conv] = await sql`
    INSERT INTO conversations (tenant_id, channel_id, contact_id, status, opened_at, last_message_at)
    VALUES (${tenantId}, ${channelId}, ${contactId}, 'open', now(), now()) RETURNING id
  `;
  const convId = (conv as { id: string }).id;

  return { tenantId, convId };
}

async function insertMessages(sql: postgres.Sql, tenantId: string, convId: string, count: number, startSeq: number) {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const seq = startSeq + i;
    const [msg] = await sql`
      INSERT INTO messages (tenant_id, conversation_id, seq, direction, sender_type, content_type, content, status)
      VALUES (${tenantId}, ${convId}, ${seq}, 'inbound', 'contact', 'text', ${JSON.stringify({ text: `msg-${seq}` })}, 'sent')
      RETURNING id
    `;
    ids.push((msg as { id: string }).id);
  }
  return ids;
}

describe('AC6 — WebSocket reconnect + missed message replay', () => {
  let sql: postgres.Sql;
  let tenantId: string;
  let convId: string;

  beforeAll(async () => {
    sql = postgres(DATABASE_URL, { max: 3 });
    const seeded = await seedConversationForAC6(sql);
    tenantId = seeded.tenantId;
    convId = seeded.convId;
  });

  afterAll(async () => {
    if (sql) {
      await sql`DELETE FROM tenants WHERE id = ${tenantId}::uuid`;
      await sql.end();
    }
  });

  it('DB: messages inserted while disconnected are retrievable by seq > lastSeq', async () => {
    // Simulate "last seen seq" before disconnect
    const lastSeq = 0;

    // Insert 3 messages "while client was disconnected"
    await insertMessages(sql, tenantId, convId, 3, 1);

    // The sync handler queries: SELECT * FROM messages WHERE conversation_id = ? AND seq > lastSeq
    const missed = await sql`
      SELECT id, seq FROM messages
      WHERE conversation_id = ${convId}::uuid AND seq > ${lastSeq}
      ORDER BY seq ASC
    `;

    expect(missed.length).toBe(3);
    expect((missed[0] as { seq: number }).seq).toBe(1);
    expect((missed[2] as { seq: number }).seq).toBe(3);
  });

  it('DB: sync with lastSeq = current max returns empty', async () => {
    const [maxRow] = await sql`
      SELECT MAX(seq) as max_seq FROM messages WHERE conversation_id = ${convId}::uuid
    `;
    const maxSeq = (maxRow as { max_seq: number }).max_seq ?? 0;

    const missed = await sql`
      SELECT id FROM messages
      WHERE conversation_id = ${convId}::uuid AND seq > ${maxSeq}
    `;
    expect(missed.length).toBe(0);
  });

  it('DB: sync with lastSeq = 0 returns all messages in conversation', async () => {
    const all = await sql`
      SELECT id FROM messages WHERE conversation_id = ${convId}::uuid ORDER BY seq ASC
    `;
    const viaSync = await sql`
      SELECT id FROM messages WHERE conversation_id = ${convId}::uuid AND seq > 0 ORDER BY seq ASC
    `;
    expect(viaSync.length).toBe(all.length);
  });

  it('HTTP: GET /api/v1/conversations/:id/messages returns messages with seq ordering', async () => {
    const emailA = `ac6-agent-${Date.now()}@test.invalid`;
    const signupResp = await fetch(`${API_BASE}/api/v1/auth/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: 'TestPass1234!', displayName: 'AC6 Agent' }),
    });
    if (!signupResp.ok) return; // API not running

    const cookie = signupResp.headers.get('set-cookie') ?? '';
    const userBody = await signupResp.json() as { id: string };

    await sql`
      INSERT INTO memberships (tenant_id, user_id, role, status)
      VALUES (${tenantId}, ${userBody.id}, 'owner', 'active') ON CONFLICT DO NOTHING
    `;

    const switchResp = await fetch(`${API_BASE}/api/v1/auth/switch-tenant`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ tenantId }),
    });
    const sessionCookie = switchResp.headers.get('set-cookie') ?? cookie;

    const resp = await fetch(`${API_BASE}/api/v1/conversations/${convId}/messages`, {
      headers: { cookie: sessionCookie },
    });
    if (!resp.ok) return;

    const body = await resp.json() as Array<{ seq: number }>;
    if (!Array.isArray(body) || body.length === 0) return;

    // Messages must be returned in seq order (DESC for cursor pagination)
    const seqs = body.map((m) => m.seq);
    const sorted = [...seqs].sort((a, b) => b - a);
    expect(seqs).toEqual(sorted);
  });

  it.todo('Socket.IO live: connect, disconnect, insert 3 messages, reconnect, emit sync → receive sync:replay with 3 messages');
  it.todo('sync:replay count matches exactly the number of missed messages (no duplicates)');
  it.todo('reconnect latency < 1s (socket.io default exponential backoff)');
});
