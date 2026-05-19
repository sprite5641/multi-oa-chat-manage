import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';
import crypto from 'k6/crypto';

// AC3: Webhook endpoint handles 50 RPS; p99 < 500ms
// Run: k6 run webhook-50rps.js
// Requires: WEBHOOK_URL and CHANNEL_SECRET env vars
// k6 run --env WEBHOOK_URL=http://localhost:3000 --env CHANNEL_SECRET=xxx webhook-50rps.js

export const options = {
  scenarios: {
    webhook_load: {
      executor: 'constant-arrival-rate',
      rate: 50,
      timeUnit: '1s',
      duration: '60s',
      preAllocatedVUs: 60,
      maxVUs: 100,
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

function makeEvent(idx) {
  return {
    webhookEventId: `k6-evt-${__VU}-${__ITER}-${idx}`,
    type: 'message',
    mode: 'active',
    timestamp: Date.now(),
    source: { type: 'user', userId: `Uk6user${__VU}` },
    message: { id: `k6msg-${__VU}-${__ITER}`, type: 'text', text: 'k6 load test' },
    replyToken: `k6-reply-${__VU}-${__ITER}`,
  };
}

function signPayload(body, secret) {
  // TODO: k6 crypto HMAC-SHA256 + base64
  // const hmac = crypto.createHMAC('sha256', secret);
  // hmac.update(body);
  // return hmac.digest('base64');
  // Placeholder — replace when k6 crypto API confirmed for this version
  return 'placeholder-sig';
}

export default function () {
  const payload = JSON.stringify({ events: [makeEvent(0)] });

  // TODO: compute real HMAC-SHA256 signature over raw body bytes
  const sig = signPayload(payload, channelSecret);

  const resp = http.post(
    `${webhookUrl}/webhooks/line/${webhookHash}`,
    payload,
    {
      headers: {
        'Content-Type': 'application/json',
        'x-line-signature': sig,
      },
    },
  );

  check(resp, {
    'status is 200': (r) => r.status === 200,
    'response time < 500ms': (r) => r.timings.duration < 500,
  });
}
