import http from 'k6/http';
import { check, sleep } from 'k6';

// AC1: Message from LINE user → appears in agent inbox within 2s
// AC2: Agent reply → delivered to LINE user within 3s
// Run: k6 run full-roundtrip.js
// Requires: live LINE test channel, real LINE user ID, agent session cookie

// TODO: This script requires:
// 1. A real LINE channel with a test user who can send messages
// 2. LINE Messaging API test credentials (channel ID + secret)
// 3. A running API + WebSocket gateway (apps/api)
// 4. An authenticated agent session to call POST /api/v1/conversations/:id/messages
//
// The full roundtrip test is better implemented as a Playwright test (see tests/integration/)
// because it needs browser-level WebSocket subscription and visual verification.
// This k6 file covers the HTTP/API path only.

export const options = {
  scenarios: {
    roundtrip: {
      executor: 'per-vu-iterations',
      vus: 5,
      iterations: 10,
      maxDuration: '120s',
    },
  },
  thresholds: {
    // AC1: ingest latency p99 < 2000ms (webhook → message in DB)
    'http_req_duration{name:webhook}': ['p(99)<2000'],
    // AC2: outbound send p99 < 3000ms (agent send → LINE push returned)
    'http_req_duration{name:send}': ['p(99)<3000'],
  },
};

const apiBase = __ENV.API_BASE ?? 'http://localhost:3000';
const webhookHash = __ENV.WEBHOOK_HASH ?? 'replace-with-real-hash';
const agentCookie = __ENV.AGENT_COOKIE ?? '';
const conversationId = __ENV.CONVERSATION_ID ?? 'replace-with-seeded-conv-id';

export default function () {
  // AC1: Simulate inbound message (webhook)
  // TODO: replace placeholder sig with real HMAC-SHA256 of body
  const inboundPayload = JSON.stringify({
    events: [{
      webhookEventId: `roundtrip-${__VU}-${__ITER}`,
      type: 'message',
      mode: 'active',
      timestamp: Date.now(),
      source: { type: 'user', userId: 'Uroundtrip001' },
      message: { id: `rtp-${__VU}-${__ITER}`, type: 'text', text: 'roundtrip test' },
    }],
  });

  const inboundResp = http.post(
    `${apiBase}/webhooks/line/${webhookHash}`,
    inboundPayload,
    {
      headers: { 'Content-Type': 'application/json', 'x-line-signature': 'placeholder' },
      tags: { name: 'webhook' },
    },
  );
  check(inboundResp, { 'webhook 200': (r) => r.status === 200 });

  // TODO: poll DB or WebSocket to verify message appeared within 2s (AC1)
  sleep(2);

  // AC2: Agent replies via REST API
  const { randomUUID } = __ENV; // TODO: use k6 UUID util when available
  const outboundPayload = JSON.stringify({
    clientMessageId: `${__VU}-${__ITER}-${Date.now()}`,
    contentType: 'text',
    content: { text: 'Agent reply for roundtrip test' },
  });

  const outboundResp = http.post(
    `${apiBase}/api/v1/conversations/${conversationId}/messages`,
    outboundPayload,
    {
      headers: {
        'Content-Type': 'application/json',
        Cookie: agentCookie,
      },
      tags: { name: 'send' },
    },
  );
  check(outboundResp, { 'send 201': (r) => r.status === 201 });

  // TODO: verify LINE user received message via LINE Messaging API delivery receipt (AC2)

  sleep(1);
}
