# Webhooks

## Endpoint

`POST /webhooks/line/:hash`

The `:hash` is a 22-char URL-safe random slug generated at channel provisioning time. It is the only URL identifier — the LINE channel ID is never exposed in the URL.

## Cloudflare WAF Rules (recommended)

Add these rules in the Cloudflare dashboard for the API hostname:

### 1. Per-IP rate limit on webhook path
- **Expression:** `http.request.uri.path matches "^/webhooks/line/"` AND `ip.src not in {LINE_IP_RANGES}`
- **Action:** Block or challenge after 100 req/min per IP
- **Notes:** LINE's webhook IPs are documented at https://developers.line.biz/en/docs/messaging-api/getting-started/#verifying-the-webhook-url — pin these and block all others.

### 2. Per-hash rate limit
- **Expression:** `http.request.uri.path matches "^/webhooks/line/"` AND request rate > 200/min per path
- **Action:** Block (LINE should never send >50/sec sustained to a single OA)

### 3. Require POST method
- **Expression:** `http.request.uri.path matches "^/webhooks/line/"` AND `http.request.method ne "POST"`
- **Action:** Block

### 4. Require `x-line-signature` header
- **Expression:** `http.request.uri.path matches "^/webhooks/line/"` AND `not exists(http.request.headers["x-line-signature"])`
- **Action:** Block (saves DB lookups for obviously invalid requests)

## Signature verification

Uses HMAC-SHA256 of the **raw request body bytes** (not parsed JSON) with the channel secret as key, base64-encoded. Implemented in `@oa-chat-center/line-sdk-wrapper` `verifySignature()` using `crypto.timingSafeEqual`.

**Critical:** The raw body must be captured before JSON parsing. This is handled in `main.ts` via a Fastify `addContentTypeParser` hook that sets `req.rawBody` for all `/webhooks/*` routes.

## Idempotency

- `inbound_events` table has `UNIQUE (channel_id, line_webhook_event_id)`.
- BullMQ jobs use `jobId = webhookEventId` — BullMQ deduplicates by jobId within a queue.
- Same event arriving twice (LINE retry) produces exactly 1 DB row and 1 job.

## Response time

The controller must return HTTP 200 within 500ms (LINE timeout). All heavy work (contact upsert, conversation create, message normalization) is deferred to `IngestProcessor` via BullMQ.
