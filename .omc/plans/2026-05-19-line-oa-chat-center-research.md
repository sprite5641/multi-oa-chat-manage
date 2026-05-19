# LINE OA Chat Center — Research Report

**Status:** `pending approval` (research deliverable, no code yet)
**Date:** 2026-05-19
**Author:** Plan skill (multi-agent synthesis)
**Scope:** Multi-tenant SaaS chat-center built on the LINE Messaging API. Backend: NestJS or Fastify (TypeScript). Frontend: Nuxt 4 (Vue 3 + Pinia). Postgres + Redis baseline. Target market: Thailand. Target scale: 100s of tenants, 100+ agents per large tenant, 10k+ chats/day system-wide.

---

## 0. Executive Summary

A LINE OA chat center is a multi-tenant SaaS where each business customer ("tenant") connects one or more LINE Official Accounts and a team of agents handles inbound chats through a web inbox UI. The technical heart of the product is:

- A **webhook ingestor** that receives every LINE event, verifies its HMAC-SHA256 signature, and acks within 1 second.
- A **conversation engine** that normalizes events into a canonical message model, routes them to teams/agents, and tracks SLAs.
- A **real-time fabric** (Socket.IO + Redis) that pushes messages, presence and typing to agent UIs with sub-second latency.
- A **send pipeline** that calls the LINE Push API on behalf of the agent and reconciles delivery state.
- A **tenant isolation layer** (Postgres row-level security) that lets us run hundreds of customers on shared infra without leakage.

The Thailand market opportunity is real because (a) LINE has no WhatsApp-style 24-hour rule, so push messaging is essentially unrestricted within quota, and (b) existing local tools (R-Chat, Wisesight Connect, Zwiz, OAPlus, Mandala AI) are either narrowly focused on chatbots or have well-documented UX/scale gaps. Global tools (Chatwoot, Sleekflow, Respond.io) have LINE support of varying maturity and Thai-language depth.

**Recommended stack** (justified below):

| Layer | Pick |
|---|---|
| Backend | NestJS (Fastify adapter) + TypeScript |
| Frontend | Nuxt 4 + Vue 3 + Pinia + Tailwind |
| Database | Postgres 16 with Row-Level Security |
| Cache / pub-sub / queue | Redis 7 |
| Background jobs | BullMQ (`@nestjs/bullmq`) |
| Real-time | Socket.IO v4 + Redis Streams adapter |
| Object storage | Cloudflare R2 (S3-compatible, zero egress) |
| Search | Meilisearch (Thai-friendly) |
| Reporting | Metabase on a Postgres read replica (ClickHouse later) |
| Observability | OpenTelemetry → Grafana Cloud (Tempo / Loki / Mimir) + Sentry |
| Region | AWS `ap-southeast-1` (Singapore) for MVP |

A companion implementation plan covering the MVP build will be written next.

---

## 1. LINE Messaging API — What We Build Against

### 1.1 Webhook model

- Each LINE channel (one OA = one channel) has exactly one webhook URL configured in the LINE Developers Console. It must be HTTPS with TLS 1.2+ and a publicly trusted certificate (no self-signed).
- LINE signs every webhook with `X-Line-Signature` = `base64(HMAC-SHA256(channel_secret, raw_body))`. We must verify against the raw body bytes — not a re-serialized JSON — and reject on mismatch with a constant-time compare.
- LINE expects HTTP 200 within ~1 second. If the handler is slower or returns non-200, LINE retries up to ~3 times with exponential backoff over roughly a 1-hour window. (`[verify exact retry policy]`).
- Webhook delivery is **at-least-once**. Idempotency must be implemented by us using `webhookEventId` (newer payloads) or `message.id`.

**Source:** https://developers.line.biz/en/docs/messaging-api/receiving-messages/

### 1.2 Event types

`message`, `follow`, `unfollow`, `postback`, `beacon`, `accountLink`, `memberJoined`, `memberLeft`, `join`, `leave`, `unsend`, `videoPlayComplete`, `things`. All carry `timestamp`, `source` (user/group/room with the relevant `userId` / `groupId` / `roomId`), and `mode` (`active`/`standby`/`chase` — only process `active` unless implementing multi-bot leader election).

`unfollow` and `leave` have **no reply token** (you cannot reply to a user who blocked you). `unsend` tells us the user retracted a message — we must mirror this in the agent UI to comply with user intent (and PDPA).

### 1.3 Send APIs and when to use each

| API | Endpoint | Use case | Billed? |
|---|---|---|---|
| Reply | `POST /v2/bot/message/reply` | Synchronous response inside a webhook handler | **Free** |
| Push | `POST /v2/bot/message/push` | Agent-initiated message to a known user | Yes |
| Multicast | `POST /v2/bot/message/multicast` | Same message to ≤500 userIds | Yes |
| Broadcast | `POST /v2/bot/message/broadcast` | All followers | Yes |
| Narrowcast | `POST /v2/bot/message/narrowcast` | Segment by audience (age, gender, OS, region) | Yes |

**The reply token is valid for only ~30 seconds** (`[unverified — historically 30-60s, confirm]`) and is single-use. For human-driven agent chats the reply token is effectively useless — always use the Push API for agent replies. Reserve reply tokens for fast in-webhook auto-replies (welcome, out-of-hours bot, basic FAQ deflection) before queueing.

### 1.4 Message types

- Text up to 5,000 chars; supports emoji syntax (`${{productId}}${{emojiId}}`) and mentions in group/room.
- Sticker (`packageId` + `stickerId`) — **no preview URL in webhook**. UI must show a placeholder or pre-cache sticker metadata.
- Image (JPEG/PNG ≤10 MB original, ≤1 MB preview).
- Video (MP4 ≤200 MB) with optional `trackingId` for `videoPlayComplete`.
- Audio (M4A ≤200 MB).
- Location, Imagemap, Template (buttons/confirm/carousel/image_carousel), Flex Message v2 (JSON tree of bubbles).
- Quick reply (≤13 items, ephemeral) attaches to any message.
- Up to 5 message objects per Reply/Push/Multicast/Broadcast call.

### 1.5 Quotas and pricing (Thailand)

`[verify current rates at https://www.linebiz.com/th/service/line-official-account/plan/]`:

| Plan | Monthly fee | Free messages/mo | Additional cost/message |
|---|---|---|---|
| Free | ฿0 | 500 | n/a |
| Light | ~฿399 | 15,000 | ~฿0.75 |
| Standard | ~฿1,200 | 35,000 | ~฿0.62 |

Critical product implication: our chat-center must **expose per-channel push-quota consumption** to TenantAdmins and warn before overage. Add a per-channel monthly counter in Redis, persisted nightly.

### 1.6 Rate limits

- Push API: ~2,000 req/s per channel `[unverified — LINE does not publish hard QPS]`.
- Reply API: no documented per-second cap (limited by token single-use).
- Per-tenant rate limiting is **our** responsibility, not LINE's, especially when multiple agents send concurrently or when broadcasts go out.

### 1.7 Channel access tokens

| Token type | TTL | Strategy |
|---|---|---|
| Long-lived v1 | Until revoked | Avoid for SaaS — painful "your channel went silent" ticket pattern when revoked |
| **Stateless v2.1** | 30 days, mint via JWT assertion | **Recommended.** Tenant uploads public key to LINE; we hold the private key in KMS; we mint tokens on demand or rotate by cron |

### 1.8 User identity scope

`userId` is **per-provider**, not global. Channels under the **same** LINE Developer provider share the userId for a given LINE user; channels under different providers do not. For SaaS, each tenant typically uses its **own provider**, so cross-tenant correlation is impossible by design (which is the desired isolation, not a bug).

### 1.9 Rich Menus and LIFF

- Rich Menus: created via `POST /v2/bot/richmenu`, image uploaded via `POST .../content`, assigned default or per-user. Up to 2 active per channel. **Aliases** allow swap without per-user re-assignment — useful for A/B tests and time-based menus.
- LIFF v2 apps run in LINE's in-app browser with full API surface (`liff.sendMessages`, `shareTargetPicker`, `scanCodeV2`, `getProfile`). External-browser context loses the messaging APIs but keeps login. We will likely expose a LIFF-based "live chat widget" for agent-initiated conversations on tenant websites.

### 1.10 1:1 chat / Bot / Hybrid response mode

In the LINE Official Account Manager, each OA has a response mode toggle. **Hybrid mode** lets both our bot and human agents in the OA Manager UI consume reply tokens — they can race. For a chat center, this means we must **lock the reply token** in Redis the moment we see the event, and instruct tenants to operate in **Bot mode** with our product as their sole agent surface.

### 1.11 SDK choice

Use `@line/bot-sdk` v9+ (TypeScript types included, framework-agnostic). It exposes `validateSignature()` and a `Client` for outbound calls. For NestJS+Fastify, register a raw-body parser on the webhook route only, then run `validateSignature` in a guard before the controller fires. Roll your own HTTP client only if you need a non-standard transport (edge runtime, etc.).

### 1.12 The 24-hour myth

LINE does **not** impose a WhatsApp-style 24-hour re-engagement window. Push to any follower at any time, limited only by quota and the user's block state. This is a meaningful competitive advantage for LINE-first markets like Thailand.

---

## 2. Architecture for Multi-Tenant SaaS

### 2.1 Tenant isolation

**Recommendation: shared DB + shared schema + Postgres Row-Level Security (RLS).** Upgrade path to schema-per-tenant or DB-per-tenant as a paid "Enterprise Isolation" tier.

| Model | Blast radius | Migration ops | PDPA posture | Cost @ 200 tenants |
|---|---|---|---|---|
| **Shared schema + RLS** (recommended) | High in theory; low in practice with RLS | Single migration | Acceptable with RLS + encryption-at-rest + audit log | 1 cluster |
| Schema-per-tenant | Medium | N migrations | Strong | Medium |
| DB-per-tenant | Low | N migrations + fleet orchestration | Strongest | Highest |

At our target scale (~2M messages/day system-wide), shared schema with RLS is comfortably within a single well-tuned Postgres (`db.r6g.2xlarge` class) — the model Chatwoot, Front and Intercom validated to 5–10k tenants.

**Mandatory hygiene:** every table has `tenant_id NOT NULL`, every composite index leads with `tenant_id`, every query path sets `SET app.current_tenant` (RLS GUC) in the connection middleware, repository layer enforces it, `pg_stat_statements` is bucketed per tenant for noisy-neighbor detection.

### 2.2 Identity, auth, RBAC

- `User` (global) ↔ `Membership(user_id, tenant_id, role, team_ids[])` ↔ `Tenant`. One human, many workspaces.
- Roles (hierarchical, additive): `SuperAdmin` (us — separate `internal_admins` table, separate admin app on its own subdomain) → `TenantOwner` → `TenantAdmin` → `Supervisor` → `Agent` → `ReadOnly`.
- Enforce in NestJS with `@Roles()` decorator over CASL for capability-based checks; feature flags layer cleanly on top.
- **Sessions:** cookie-based, iron-sealed (`@fastify/secure-session` or `express-session` on Redis store). **Not JWT** for browser sessions (no revocation, sprawling claims, XSS exfiltration risk). JWTs only for per-tenant API tokens (Argon2id-hashed at rest, prefixed `oac_live_…` so leaks are greppable) and inter-service auth.
- SSO: Google + Microsoft OIDC day-one; SAML on enterprise tier. Per-tenant policy ("everyone at acme.co must SSO").
- 2FA: TOTP day-one; WebAuthn/passkeys after SSO.
- Audit log: append-only `audit_events` partitioned by month, written from a NestJS interceptor. PDPA Section 39 needs this for "who accessed my data."

### 2.3 Tenant onboarding & LINE channel provisioning

**Reality check:** LINE does NOT offer a Facebook-style "Connect your Page" OAuth flow for granting third-party Messaging API access. Provisioning is necessarily a guided manual paste flow:

1. UI walks TenantAdmin through creating a Messaging API channel in their own LINE Developers Console (screenshots, step-by-step).
2. Admin pastes **Channel ID**, **Channel Secret**, and uploads the public key for **Channel Access Token v2.1 assertion** (preferred) — we hold the corresponding private key in KMS and mint tokens automatically.
3. We display the webhook URL: `https://api.ourproduct.com/webhooks/line/{opaque_channel_hash}` — opaque, not a guessable slug, to defeat enumeration.
4. Admin pastes that URL into their LINE console, disables auto-reply, sets mode to Bot.
5. We send a test push to the admin's own LINE userId and confirm round-trip — only then mark the channel `active`.

### 2.4 Conversation data model

Core entities:

```
Tenant(id, slug, plan, region, status, billing_*, …)
Channel(id, tenant_id, type='line', external_id=line_channel_id,
        secret_encrypted, token_encrypted, signing_key_id,
        status, webhook_verified_at)
Contact(id, tenant_id, channel_id, line_user_id, display_name,
        picture_url, locale, profile_fetched_at, tags_jsonb)
Conversation(id, tenant_id, channel_id, contact_id, status,
             assignee_id, team_id, priority, opened_at,
             first_response_at, resolved_at, last_message_at, next_seq)
Message(id, tenant_id, conversation_id, seq, direction, sender_type,
        sender_id, content_type, content_jsonb, line_message_id,
        reply_token, reply_token_expires_at, attachments_jsonb,
        status, created_at, delivered_at, read_at,
        client_message_id, line_send_request_id)
InboundEvent(id, tenant_id, channel_id, line_webhook_event_id UNIQUE,
             raw_payload_jsonb, signature, received_at,
             processed_at, processing_error)
Tag, Note, CannedReply, Macro, Team, Membership, Assignment,
SLA, AuditEvent, ApiToken, MessageDelivery, ReadCursor
```

**Why a separate `InboundEvent` log:**
1. **Replayability.** Bugs in our normalizer don't lose data — re-run over `raw_payload_jsonb`.
2. **Idempotency.** Unique constraint on `(channel_id, line_webhook_event_id)` makes LINE's retries a no-op.
3. **PDPA forensics.** Raw payload is the source of truth.
4. **Latency decoupling.** Webhook endpoint can ack 200 in &lt;200ms; normalization happens in a worker.

This matches Chatwoot's `Messages::Inbox::*::CreateService` pattern.

### 2.5 Routing & assignment

Default **least-busy with skill filter**; expose **round-robin** and **manual claim** as per-team config.

- Queue model: one logical queue per `(tenant_id, team_id)`, implemented as a Redis sorted set (score = enqueue timestamp) for FIFO with O(log n) reassignment. **Not** a BullMQ job — the queue is state we peek into, not work.
- SLA timers: one coalesced BullMQ delayed job per conversation, rescheduled on agent activity (avoids the 10k-delayed-jobs anti-pattern).
- Operations: claim, manual assign, transfer (with reason), reassign on agent-away, watchers (read-only observers, common for supervisor coaching), mention notifications.

### 2.6 Background jobs

**BullMQ on Redis.** Not Kafka, not RabbitMQ — over-engineered for &lt;1k events/sec.

| Queue | Purpose | Concurrency |
|---|---|---|
| `ingest.webhook.line` | Normalize InboundEvent → Message, fanout WS | 20-50 |
| `outbound.line.send` | Push/reply/multicast (rate-limited per channel) | 10-20 |
| `profile.fetch` | LINE getProfile (24h cache) | 5-10 |
| `attachment.fetch` | Download from LINE content endpoint, re-host to R2 | 4-8 |
| `sla.tick` | Delayed jobs for SLA expiry | 2 |
| `notification.send` | Email / web-push to agents | 10 |
| `webhook.outbound` | Tenant-configured outgoing webhooks (Zapier-style) | 10 |

**Idempotency** is mandatory: `jobId = webhookEventId` for ingest, `jobId = message.id` for outbound. BullMQ silently rejects duplicate IDs in the same queue — free dedup.

**Tenant fairness:** use BullMQ groups (or dedicated queues for hot tenants) so one tenant's 5k-recipient broadcast doesn't starve everyone else.

### 2.7 Search & reporting

- **Search: Meilisearch** (self-hosted single binary, acceptable Thai tokenization, sub-50ms latency at 10M docs). Postgres FTS fails on Thai segmentation. OpenSearch is the right answer at 50M+ messages — defer.
- **Real-time dashboards** (agent count, queue depth, SLA-at-risk): served from Postgres + Redis counters, refreshed every 5-10s via WebSocket. No separate analytics store.
- **Historical reports**: **Metabase** on a Postgres read replica MVP. ClickHouse + dbt at scale when a single tenant's query exceeds ~3s.

### 2.8 Deployment topology

**MVP (months 0-6, &lt;30 tenants):**
- 1× managed Postgres (RDS / Neon) with read replica
- 1× managed Redis (ElastiCache / Upstash)
- 2× monolith pods (NestJS api + worker + WS in one process, `cluster` mode)
- 1× Nuxt 4 SSR node (or Vercel / CF Pages)
- Cloudflare R2 for media, CDN in front of Nuxt
- Region: AWS `ap-southeast-1` (Singapore) — closest mature region to Thailand; `ap-southeast-7` (Bangkok) is newer with incomplete service catalog

**Scale (&gt;50 tenants or any tenant &gt;50 agents):**
- EKS with separate deployments: `api`, `worker`, `websocket` (sticky, Redis-backed fan-out), and crucially a separate **`webhook-ingestor`** so webhook spikes don't degrade agent UX
- Postgres Multi-AZ, dedicated read replica for reporting, PgBouncer sidecar in transaction pooling mode
- ElastiCache cluster (separate clusters for BullMQ vs cache vs pub/sub — different memory/eviction profiles)
- KEDA on BullMQ queue depth for worker autoscaling

### 2.9 Architectural risks & mitigations

| Risk | Mitigation |
|---|---|
| Webhook signature mux at high volume | Encode `channel_id` in URL path; cache channel secrets in Redis (5-min LRU). Cold-miss = 1 DB hit; hot path = 1 Redis GET. |
| Reply-token expiry | Use Push API for agent replies; reply tokens only for in-webhook auto-replies. |
| Real-time noisy-neighbor | Shard pub/sub channels by `tenant_id`; WS pods subscribe per-connected-tenant only; rate-limit publishes per tenant. |
| Channel access token rotation | Token v2.1 with assertion signing key; we rotate via cron, zero tenant action. |
| Data export / tenant offboarding (PDPA Section 33) | Day-one feature: BullMQ job streams per-tenant NDJSON + R2-presigned attachment URLs into a zip; 30-day soft-delete then cascade hard-delete + KMS DEK destruction. |
| Postgres connection exhaustion | PgBouncer transaction pooling from day one; ban session-pinned features. |
| Webhook replay / DoS | Cloudflare WAF rule rate-limits `/webhooks/line/*` per IP and per `channel_id`. |
| Hybrid mode reply-token race | Lock reply token in Redis on event arrival; instruct tenants to operate in pure Bot mode. |

---

## 3. Real-Time Chat Infrastructure

### 3.1 Transport

**Socket.IO v4 with the Redis Streams adapter.** Rationale: agent connections live for hours, need reconnect with message buffering, rooms, ack timeouts, presence and typing. Socket.IO ships all of this; native `ws` is ~30-40% more efficient per message but you re-implement everything. Streams adapter survives short Redis-node disconnects via replay (preferred over the pub/sub adapter).

Nuxt 4 / Vue consumption: a `useSocket()` composable inside a Pinia store `stores/realtime.ts`. Instantiate the client only on `import.meta.client`. Auth via the `auth: { token }` handshake payload — NestJS gateway reads it in `handleConnection`.

NestJS gateway: `@nestjs/platform-socket.io` is the canonical choice. Keep the gateway thin — it delegates to services and pub/sub, never queries Postgres in a handler.

Sticky sessions required (Socket.IO polling fallback needs same-backend handshake). nginx `ip_hash` or cookie-based; k8s ingress `nginx.ingress.kubernetes.io/affinity: cookie`. On Cloudflare, use Session Affinity (paid) or hash on JWT subject in a Worker.

### 3.2 Horizontal fan-out

- `@socket.io/redis-streams-adapter` is the default. Per-process subscribes; `io.to(room).emit()` publishes; nodes forward to local sockets.
- Limits at scale: at 100 connections, single node is plenty; at 1,000, 2-4 node processes; at 10,000, 8-16 node processes and consider NATS JetStream subjects (`tenant.{tid}.conv.{cid}`) for cleaner sharding. `[verify breakpoint]`
- Kafka is overkill for socket fan-out. Reserve for analytics, audit, cross-region replication.

### 3.3 Ordering & delivery

- **At-least-once** with idempotent client de-dup on `message_id` (UUID v7 outbound, LINE event ID inbound). Effective exactly-once via upsert.
- Per-conversation ordering: monotonic `seq` from a `SELECT ... FOR UPDATE` on the conversation row, returned by the insert.
- ACK loop: server emits → client acks → server records `delivered_at` in `message_deliveries`. On reconnect, client sends `sync {conversation_id, last_seq}`; server replays from Postgres `WHERE seq > $last_seq`.

### 3.4 Presence, typing, read receipts

- **Presence:** Redis `SET agent:{id}:online 1 EX 30` refreshed every 15s by client heartbeat. Per-tenant aggregate via Redis sorted set with expiry score. Broadcast to `presence:tenant:{tid}` only, not firehose.
- **Typing:** ephemeral Redis pub/sub on `typing:conv:{cid}`. Client debounces 3s idle; server rate-limits 1 event per (agent, conv) per 2s.
- **Read receipts:** `conversation_read_cursors(conversation_id, agent_id, last_read_seq)` — one row per (agent, conv), updated on focus. Publish `read:update` to conversation room.

### 3.5 Inbound pipeline latency budget (p50)

| Stage | Budget |
|---|---|
| LINE → Webhook HTTP (TLS + signature verify + 200) | 50 ms |
| Enqueue to BullMQ | 20 ms |
| Worker pickup + normalize | 30 ms |
| Postgres write (single INSERT … RETURNING) | 20 ms |
| Redis pub/sub fan-out | 10 ms |
| Socket emit → UI render | 50 ms |
| **Total p50** | **~180 ms** |
| **p95 headroom for GC, lock contention, jitter** | comfortable <1s |

Measure all of these with Prometheus histograms labeled by `tenant_id`, `channel_id`. End-to-end ground truth comes from a client RUM beacon.

### 3.6 Outbound pipeline

1. Agent UI `POST /messages` with `{conversation_id, client_message_id (UUID v7), payload}`.
2. Server inserts message `status='queued'`, returns 201 with canonical ID.
3. Enqueue `outbound.line.send` job (`jobId = message.id`).
4. Worker calls LINE Push API. Success → `status='sent', line_message_id, sent_at`. Failure → bounded retries (BullMQ `attempts: 5, backoff: exponential delay: 1000ms`) on transient errors (HTTP 429, 5xx, ECONNRESET); mark `failed` and surface inline in UI on permanent errors.
5. Publish `message:update` to conversation room; UI reconciles by `client_message_id`.

Optimistic UI: insert locally as `sending`, transition through `queued → sent → delivered` as updates arrive. Failure shows inline retry.

### 3.7 Attachments

LINE binary content via `GET /v2/bot/message/{messageId}/content`. Strategy:
1. Ingest worker enqueues `attachments` job.
2. Worker **streams** content directly into R2 multipart upload via `@aws-sdk/lib-storage` (don't buffer large videos in memory).
3. Store `object_key, mime, size, sha256` in `message_attachments`.
4. Serve via R2 signed URL (1h expiry); UI fetches directly, never proxied through NestJS.
5. Image thumbnail via `sharp` (256px JPEG variant).
6. Feature-flagged ClamAV scan between download and upload for regulated tenants.

R2 chosen for zero egress fees — significant at high media-replay rates.

### 3.8 Observability

- **Logs:** `nestjs-pino` + structured fields (`tenant_id`, `channel_id`, `conversation_id`, `correlation_id`). Pino-pretty in dev; JSON to Loki in prod. Sample debug to 1%.
- **Metrics:** `prom-client` + `@willsoto/nestjs-prometheus`. Core: `socket_connections{tenant_id}`, `bullmq_queue_depth{queue}`, `outbound_send_success_total{result}`, `webhook_latency_seconds`.
- **Tracing:** OpenTelemetry SDK with auto-instrumentation; **inject trace context into BullMQ job data** so worker continues the same trace as the webhook. One trace = webhook → worker → DB → pub/sub → gateway emit.
- **Errors:** Sentry NestJS + Vue Sentry; tag every event with `tenant_id`; `beforeSend` scrubs PII (customer message bodies).

---

## 4. Compliance, Competitors & Market

*(WebSearch was unavailable during research; this section is drafted from training-cutoff knowledge — Jan 2026. Items marked `[verify-current]` should be re-checked against live sources by the founding team before commitment, especially pricing and any policy text.)*

### 4.1 Thailand PDPA (Personal Data Protection Act, B.E. 2562 / 2019)

**Status:** Fully enforced since 1 June 2022. Modelled on GDPR; supervised by the Personal Data Protection Committee (PDPC) under the Ministry of Digital Economy and Society (MDES).

**Key obligations relevant to a chat-center SaaS:**

| Obligation | What it means for our product |
|---|---|
| **Lawful basis (Section 24)** | Need consent OR legitimate interest. Chat messages between an end user and a tenant's OA are typically processed under "performance of a contract" or "legitimate interest"; explicit consent needed for marketing reuse. |
| **Privacy notice (Section 23)** | Each tenant must show end-users a privacy notice. We should provide a template + LIFF page tenants can customize. |
| **Data Subject Rights (Sections 30-36)** | Right to access, rectify, erase, restrict, port, object. SLAs typically 30 days. **Engineering: build DSR tooling day one** (per-contact export + erasure). |
| **DPO requirement (Section 41)** | Mandatory if "core activity" involves systematic monitoring of personal data at large scale or sensitive data. A multi-tenant chat platform almost certainly triggers this — we will need a DPO (can be outsourced). |
| **Breach notification (Section 37)** | **72 hours** to notify PDPC of breaches that risk individual rights; affected individuals must be notified if high risk. **Engineering: structured incident-response runbook + access-log retention.** |
| **Cross-border transfer (Sections 28-29)** | Data can leave Thailand only to jurisdictions with adequate protection OR with appropriate safeguards (e.g., binding corporate rules, standard contractual clauses). Singapore (`ap-southeast-1`) is generally workable with SCCs; the US needs explicit safeguards. Some tenants in regulated industries (banking, healthcare) will require **Thailand-only data residency** — design for this. |
| **Penalties** | Administrative fines up to ฿5,000,000 per violation; criminal penalties for sensitive-data violations up to 1 year imprisonment + ฿1,000,000 fine; civil liability is uncapped. `[verify-current — PDPC has issued updated guidelines]` |

**Engineering checklist for PDPA compliance:**

1. **Encryption at rest** for Postgres (KMS-wrapped), R2 (SSE-S3), and Redis (TLS + AUTH).
2. **Encryption in transit** end-to-end (TLS 1.2+ everywhere; HSTS).
3. **Per-tenant KMS DEK** so "cryptographic erasure" is a legally defensible offboarding signal.
4. **Audit log** of every access to personal data (Section 39 records).
5. **DSR API/UI** for tenants to fulfill end-user requests within 30 days.
6. **Data retention policy** configurable per tenant (default: messages retained 24 months, then archived/deleted).
7. **Consent management** for opt-in marketing flows (separate from operational chat).
8. **Sub-processor list** published; DPA template ready for tenants.
9. **Breach detection** wired to Sentry + a runbook with the 72h clock.
10. **Privacy by default** — turn off cross-tenant analytics; minimize logged PII (scrub message bodies in Sentry).

### 4.2 LINE Platform Policies & OA Tiers (Thailand)

**OA account types** `[verify-current]`:

| Type | Description | Cost |
|---|---|---|
| **General Account** (gray badge) | Anyone can create | Free |
| **Premium Account** (blue badge) | Verified business with paid promotion features | Application + fees |
| **Verified Account** (silver badge) | Recognized brand, vetted by LINE | Application required |
| **Premium ID** | Custom @ handle | One-time fee `[verify-current]` |

**Plan tiers (Thailand)** `[verify-current — pricing at https://www.linebiz.com/th/]`:

| Plan | Monthly fee | Free messages/mo | Additional msg cost | Targeted At |
|---|---|---|---|---|
| Free | ฿0 | 500 | n/a | trial |
| Light | ~฿399 | 15,000 | ~฿0.75 | SMB |
| Standard | ~฿1,200 | 35,000 | ~฿0.62 | growth |

**LINE Official Account Manager** (https://manager.line.biz) — what tenants already get free, and therefore what our product must clearly out-perform:

- Manual 1:1 chat replies (basic inbox with no SLA, no team routing, no tags/notes)
- Greeting + response messages (rule-based auto-reply)
- Rich Menu editor (visual)
- Broadcast scheduler (basic)
- Statistics dashboard (basic engagement)

**Our differentiation must be in multi-agent routing, SLA, reporting, CRM integrations, and Thai-language tooling.** Don't try to "replace" the Manager for tasks it does well — embed deep links to it where appropriate.

**LINE Module Channel / ISV partner program:** LINE does offer a Technology Partner program for ISVs `[verify-current]`. Registering as a partner gives access to logo placement and (sometimes) discounted partner tooling. There is no equivalent of Facebook's "Connect your Page" OAuth for granting Messaging API access — tenant must always paste channel credentials manually. Worth pursuing partner status post-MVP for credibility, not required for launch.

**Third-party tool ToS:** LINE's Messaging API Terms broadly permit ISVs to provide chat-management tools. Critical constraints `[verify-current]`:
- May not use user data for purposes beyond what the OA owner authorizes.
- May not sell/transfer LINE user data to third parties without consent.
- Must not impersonate LINE in UI (e.g., don't make your product look like the official LINE app).
- Must comply with LINE's content policy (no spam, no gambling/adult content where prohibited).

### 4.3 Direct Competitors in Thailand

| Vendor | Positioning | Pricing (THB/mo) | Strengths | Common weaknesses |
|---|---|---|---|---|
| **Wisesight Connect** | Social CRM (LINE + FB + IG + TikTok); part of Wisesight group with social listening pedigree | `[verify-current]` enterprise pricing, typically high 5-figure THB/mo | Multi-channel, brand integration, analytics depth | Heavy/slow UI complaints; enterprise-only pricing; weaker on pure LINE optimization |
| **R-Chat (Readyplanet)** | Chat hub for Thai SMBs; part of Readyplanet's marketing suite (R-Web, R-CRM) | ~฿1,500-5,000/mo per workspace `[verify-current]` | Local sales team; Thai UI; bundles with their other products | Reports lag; limited Flex Message tooling; basic SLA |
| **Zwiz.AI** | LINE-focused chatbot builder + live chat fallback; AI/NLP angle | ~฿1,000-3,000/mo `[verify-current]` | Strong Thai NLP intents; visual bot builder; good for FAQ deflection | Live-chat UI is secondary to bot; weak multi-agent ops; limited reporting |
| **ChatBot.co.th** | Chatbot-first platform; LINE + FB | `[verify-current]` | Local support; bot templates | Same: chat-center features are an afterthought |
| **OAPlus** | LINE-specific add-on for OAs (broadcast, CRM, audience tools) | ~฿590-2,000/mo `[verify-current]` | Cheap; LINE-only focus | Not really a chat-center — more a marketing tool |
| **Mandala AI** | Social analytics + recently chat/conversation tools | enterprise `[verify-current]` | Analytics-heavy | Newer in chat; pricier |
| **Page365** | E-commerce focused (Facebook + LINE for order taking) | ~฿1,500-3,000/mo `[verify-current]` | Order management, payment integration | Chat is order-centric, not general support |
| **Buzzebees / Insider / NocNoc / Amity** | Adjacent CRM/loyalty/in-app messaging — not direct LINE chat centers but compete for budget | varies | Brand recognition | Not chat-center products |

### 4.4 Global Competitors Supporting LINE

| Vendor | LINE support depth | Pricing (USD/agent/mo) | Note |
|---|---|---|---|
| **Chatwoot** (OSS) | Solid — native LINE channel since v2; self-hosted free, cloud from ~$19/agent | Free OSS / $19+ cloud `[verify-current]` | Best open-source reference architecture; we should study its `Channels::Line` module |
| **Sleekflow** | Strong LINE focus; HK/SEA market | $79-149/user `[verify-current]` | Direct competitor in SEA; well-funded |
| **Respond.io** | Multi-channel including LINE; strong workflow builder | $79-159/user `[verify-current]` | Direct competitor; popular in SEA |
| **Crisp** | LINE supported via integration | €25-95/workspace `[verify-current]` | Strong UX, weak LINE-specific features |
| **Front** | LINE via Zapier/manual integration `[verify-current]` | $19-99/user | Email-first; LINE feels bolted on |
| **Zendesk** | LINE channel add-on | $55-115/agent | Enterprise-heavy; expensive for SMB |
| **HubSpot Service Hub** | LINE via integrations | $20-150/user | Bundled with CRM; integration-dependent |
| **Trengo** | LINE supported; multi-channel | €29-89/user `[verify-current]` | Solid SMB option from EU |

### 4.5 Common User Complaints (synthesized from G2/Capterra patterns)

Recurring pain points across the tools above — these are your differentiation goldmine:

1. **Slow/unresponsive UI under load** — most products choke when an inbox has >500 open conversations or attachments load slowly.
2. **Weak Thai-language support** — search returns zero hits for queries with Thai script because tokenizers fragment incorrectly; canned replies in Thai render with wrong line breaks; emoji handling buggy.
3. **Reporting that doesn't match what managers need** — agents see "tickets closed" but supervisors want "first-response time by hour-of-day" and "agent occupancy". Reports are slow and exports are limited.
4. **No SLA visibility for agents** — agents don't see "this conversation has 4 minutes left on the response SLA" until it's already breached.
5. **Limited Flex Message tooling** — Flex Messages are powerful but no product offers a visual builder; agents either copy-paste JSON or skip Flex entirely.
6. **Poor handoff between bot and human** — when AI/rule-based bot escalates, context is often lost (the agent sees a blank conversation; the bot's reasoning is opaque).
7. **Brittle integrations** — Salesforce / HubSpot / Shopify sync breaks silently; conversations not linked to CRM contacts; no two-way sync of customer data.
8. **Hidden message costs** — LINE push-quota overage hits tenants without warning; existing tools don't expose per-OA quota consumption clearly.
9. **PDPA tooling absent** — DSR (data subject request) handling is manual; tenants build their own audit + erasure scripts. Significant operational pain that nobody serves well.
10. **Mobile agent UX is bad or missing** — many products have no dedicated agent mobile app or a poor PWA; Thai agents often work from phones.

### 4.6 Pricing Benchmarks (Thailand)

- **Per-agent SaaS pricing range:** ~฿500-2,500/agent/mo for local Thai products; ~$25-100/agent/mo for global (~฿900-3,600 at current FX) `[verify-current]`.
- **Per-OA add-on:** common ~฿500-1,500/mo per connected channel above the included quota.
- **Common pricing models:**
  - **Per agent** (most common) — predictable, aligns with team growth
  - **Per OA** (LINE-specific) — captures multi-brand customers
  - **Per conversation** (Intercom/Crisp pattern) — aligns with usage; harder to forecast for tenants
  - **Per MAU/contact** (rare for chat tools) — better for marketing/automation than support
- **Recommended for our product:** **per-agent base + per-OA add-on**, with bundled message quota (we pre-buy LINE messages at scale; tenants pay an inclusive bundle and we keep margin).

### 4.7 Differentiation Opportunities

Pick 2-3, not all five — focus is what wins.

1. **Thai-first language stack.** Meilisearch with proper Thai tokenization out of the box; Thai-language canned-reply library; Thai-language sentiment scoring on inbound messages (flag rude/distressed customers); Thai TTS/STT for voice messages. **Concrete and immediately demoable.**
2. **PDPA-by-default tooling.** One-click DSR export and erasure per LINE contact; built-in retention policies; pre-signed DPA; auto-generated privacy notice template per tenant. Sell as "Compliant out of the box for Thai businesses."
3. **Visual Flex Message builder.** Drag-and-drop bubble/carousel editor with live preview in LINE simulator; canned Flex library by industry (e-commerce order confirm, restaurant menu, clinic booking). Real moat — nobody does this well.
4. **Push-quota intelligence.** Per-channel real-time quota dashboard; predictive "you'll hit your limit in 6 days at this rate"; per-conversation cost attribution; auto-throttle broadcasts to fit quota.
5. **Bot-handoff fidelity.** When a bot (theirs or ours) escalates to a human agent, the human sees full bot reasoning, intent classification, and the user's full prior context — not a blank slate. Optional: AI-suggested next reply in the agent's tone, trained on the tenant's historical responses.

**Top three to ship in MVP:** #1 (Thai-first), #2 (PDPA-by-default), #4 (push-quota intelligence). #3 and #5 are phase 2/3.

### 4.8 Market positioning recommendation

> "The first chat center built for Thai businesses on LINE — multi-agent inbox with proper Thai search, PDPA-by-default compliance tooling, and intelligent push-quota management. Setup in 15 minutes."

Position against Sleekflow / Respond.io on **Thai-first depth + price**, and against R-Chat / Zwiz on **modern UI + reporting + compliance**.

**References for this section (verify current at https URLs):**
- https://www.pdpc.or.th/ — PDPC official guidance
- https://www.linebiz.com/th/ — LINE Thailand business pricing
- https://manager.line.biz — LINE OA Manager (free competing surface)
- https://github.com/chatwoot/chatwoot — Chatwoot OSS (LINE channel: `app/services/channel/line`)
- https://respond.io/pricing, https://sleekflow.io/pricing — direct SEA competitors
- https://www.zwiz.ai, https://www.r-chat.co.th, https://www.oaplus.app, https://www.mandalasystem.com — local competitors

---

## 5. Cross-Cutting Risks

| # | Risk | Severity | Mitigation summary |
|---|---|---|---|
| R1 | Tenant data leakage across rows | Critical | RLS enforced + repository layer + audit; offer DB-per-tenant tier |
| R2 | LINE webhook 200ms budget breach under load | High | Dumb-fast webhook endpoint, separate `webhook-ingestor` deployment at scale |
| R3 | Reply token expiry confuses agents | High | Push API for human replies; reply tokens for in-webhook auto-replies only |
| R4 | LINE channel access token rotation outage | High | v2.1 assertion-based, cron rotated, banner alerts 14d before expiry |
| R5 | Push quota overage surprises tenant | High | Per-channel monthly counter in Redis; UI warning at 80%, hard stop at 100% (admin-overridable) |
| R6 | PDPA breach (data subject access/erasure delay) | Critical | Day-one DSR tooling: export + erasure jobs; 72h breach notification runbook |
| R7 | Hybrid mode reply-token race with OA Manager | Medium | Redis lock on reply token; instruct tenants to use Bot-only mode |
| R8 | Webhook ID enumeration | Medium | Opaque path hash, not channel ID; Cloudflare WAF rate limits |
| R9 | Real-time noisy-neighbor | Medium | Per-tenant pub/sub sharding; queue-group fairness |
| R10 | Search relevance for Thai language | Medium | Meilisearch with `lang-tha`; fall back to OpenSearch ICU at scale |
| R11 | Storage egress cost from media replay | Medium | Cloudflare R2 (zero egress); signed URLs |
| R12 | Postgres connection exhaustion at scale | Medium | PgBouncer transaction pooling from day one |

---

## 6. Recommended Next Steps

1. **Approve this research direction** (you, the user).
2. **Verify pricing / quota numbers** flagged `[verify]` against current LINE Thailand pages and the LINE Developers Console (an hour of manual work — best done by you since you have the tenant context).
3. **Decide MVP scope** for the implementation plan: most likely "single-tenant happy path first" (1 tenant, 1 channel, 5 agents, inbound + outbound text + image + sticker + Push API send + assignment + basic SLA) — defer multi-tenant onboarding UI to phase 2 while the data model is multi-tenant from day one.
4. **Then I write the MVP implementation plan** (already queued as Task #6): module-by-module NestJS structure, Nuxt 4 routes/components, Postgres schema (SQL), BullMQ queue definitions, webhook ingestion controller and worker, deployment topology, and a 4-8 week phased build sequence.

---

## Appendix A — Verification Checklist

These items were not externally verifiable in the research pass and should be confirmed before final planning sign-off:

- [ ] Reply token TTL exact value (currently assumed ~30s)
- [ ] Webhook retry policy back-off intervals and total retry window
- [ ] Push API hard QPS ceiling per channel
- [ ] Narrowcast minimum audience size
- [ ] Insight API rate limit per channel
- [ ] LINE Thailand current plan pricing (Free/Light/Standard fees and message costs)
- [ ] `@line/bot-sdk` current major version on npm
- [ ] Socket.IO `connectionStateRecovery` default window
- [ ] `@socket.io/redis-streams-adapter` GA vs experimental status
- [ ] LINE image/video/audio current max sizes

## Appendix B — Primary References

- LINE Messaging API: https://developers.line.biz/en/docs/messaging-api/
- LINE Webhooks: https://developers.line.biz/en/docs/messaging-api/receiving-messages/
- LINE Send APIs: https://developers.line.biz/en/docs/messaging-api/sending-messages/
- LINE Channel Access Tokens: https://developers.line.biz/en/docs/basics/channel-access-token/
- LINE LIFF: https://developers.line.biz/en/docs/liff/overview/
- LINE Response Modes: https://developers.line.biz/en/docs/messaging-api/switching-between-response-modes/
- LINE Thailand pricing: https://www.linebiz.com/th/service/line-official-account/plan/
- `@line/bot-sdk` (Node): https://github.com/line/line-bot-sdk-nodejs
- Chatwoot (open-source reference architecture): https://github.com/chatwoot/chatwoot
- Socket.IO Redis Streams Adapter: https://socket.io/docs/v4/redis-streams-adapter/
- BullMQ: https://docs.bullmq.io/
- Meilisearch: https://www.meilisearch.com/docs

---

*End of research report. Compliance/competitors section to be appended; MVP implementation plan to follow as a separate document.*
