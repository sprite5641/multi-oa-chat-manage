import http from 'k6/http';
import { check } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import { crypto } from 'k6/experimental/webcrypto';

// AC3: Webhook endpoint handles 50 RPS; p99 < 500ms
// Run: k6 run --env WEBHOOK_URL=http://localhost:3000 --env WEBHOOK_HASH=xxx --env CHANNEL_SECRET=yyy webhook-50rps.js

export const options = {
  scenarios: {
    webhook_load: {
      executor: 'constant-arrival-rate',
      rate: 50,
      timeUnit: '1s',
      duration: '300s',  // 5 minutes per plan §10 AC3
      preAllocatedVUs: 60,
      maxVUs: 120,
    },
  },
  thresholds: {
    // AC3: p99 latency under 500ms
    http_req_duration: ['p(99)<500'],
    // AC3: error rate below 1%
    http_req_failed: ['rate<0.01'],
  },
};

const webhookUrl = __ENV.WEBHOOK_URL ?? 'http://localhost:3000';
const webhookHash = __ENV.WEBHOOK_HASH ?? 'replace-with-real-hash';
const channelSecret = __ENV.CHANNEL_SECRET ?? 'replace-with-real-secret';

const webhookDuration = new Trend('webhook_duration_ms', true);
const webhookErrors = new Rate('webhook_errors');

async function hmacSha256Base64(secret, data) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  // base64 encode
  const bytes = new Uint8Array(sig);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function makeEvent() {
  return {
    webhookEventId: `k6-${__VU}-${__ITER}-${Date.now()}`,
    type: 'message',
    mode: 'active',
    timestamp: Date.now(),
    source: { type: 'user', userId: `Uk6user${__VU % 100}` },
    message: {
      id: `k6msg-${__VU}-${__ITER}`,
      type: 'text',
      text: 'k6 load test message',
    },
    replyToken: `k6reply${__VU}${__ITER}00000000000000000000000000`,
  };
}

export default async function () {
  const body = JSON.stringify({
    destination: 'Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    events: [makeEvent()],
  });

  const sig = await hmacSha256Base64(channelSecret, body);

  const start = Date.now();
  const resp = http.post(
    `${webhookUrl}/webhooks/line/${webhookHash}`,
    body,
    {
      headers: {
        'Content-Type': 'application/json',
        'x-line-signature': sig,
      },
    },
  );
  webhookDuration.add(Date.now() - start);

  const ok = check(resp, {
    'status is 200': (r) => r.status === 200,
    'response time < 500ms': (r) => r.timings.duration < 500,
  });
  webhookErrors.add(!ok);
}
