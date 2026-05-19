# Architecture

## System overview

```
                         ┌─────────────────────────────────────┐
                         │           Cloudflare WAF             │
                         └────────────────┬────────────────────┘
                                          │ HTTPS
                         ┌────────────────▼────────────────────┐
                         │         NestJS API (Fastify)         │
                         │  ┌──────────┐  ┌──────────────────┐ │
                         │  │  HTTP    │  │  Socket.IO       │ │
                         │  │  Routes  │  │  Gateway         │ │
                         │  └──────────┘  └──────────────────┘ │
                         │  ┌──────────────────────────────────┐│
                         │  │  BullMQ Workers                  ││
                         │  │  ingest · outbound · pdpa        ││
                         │  └──────────────────────────────────┘│
                         └────┬───────┬──────┬──────────┬───────┘
                              │       │      │          │
              ┌───────────────▼─┐  ┌──▼──┐  │    ┌─────▼──────┐
              │  Postgres 16    │  │Redis│  │    │Meilisearch │
              │  (RLS + RDS)    │  │  7  │  │    │(full-text) │
              │  PgBouncer pool │  │     │  │    └────────────┘
              └─────────────────┘  └──┬──┘  │
                                      │     │
                              Socket.IO     │
                              Redis Streams │    ┌────────────┐
                              adapter       │    │Cloudflare  │
                                            │    │R2 (MinIO   │
                                            │    │ locally)   │
                                            │    └────────────┘
                                            │
                         ┌──────────────────▼──────────────────┐
                         │           Nuxt 4 (SSR)               │
                         │  Pinia · Socket.IO client            │
                         │  vue-virtual-scroller                │
                         └─────────────────────────────────────┘
```

## Request flows

### Inbound LINE webhook → agent UI

```mermaid
sequenceDiagram
    participant LINE
    participant API as NestJS API
    participant DB as Postgres
    participant Redis
    participant Agent as Nuxt UI

    LINE->>API: POST /webhook/:hash (HMAC-verified)
    API->>DB: INSERT inbound_events (idempotent)
    API->>Redis: BullMQ enqueue ingest.webhook.line
    API-->>LINE: 200 OK (< 3s)

    Redis->>API: IngestProcessor dequeues
    API->>DB: Upsert contact + conversation + message
    API->>Redis: Pub/Sub message:new event
    Redis->>Agent: Socket.IO message:new
    Agent->>Agent: Optimistic UI update
```

### Outbound agent message → LINE

```mermaid
sequenceDiagram
    participant Agent as Nuxt UI
    participant API as NestJS API
    participant DB as Postgres
    participant Redis
    participant LINE

    Agent->>API: POST /api/v1/conversations/:id/messages
    API->>DB: INSERT message (status=queued, clientMessageId)
    API->>Redis: BullMQ enqueue outbound.line.send
    API-->>Agent: 202 Accepted + message id
    Agent->>Agent: Optimistic bubble (status=sending)

    Redis->>API: OutboundProcessor dequeues
    API->>LINE: push/reply via LINE Messaging API
    LINE-->>API: 200 OK
    API->>DB: UPDATE message status=delivered
    API->>Redis: Pub/Sub message:update
    Redis->>Agent: Socket.IO message:update → bubble turns ✓✓
```

### Socket.IO authentication

```
Agent boot → POST /api/v1/auth/ws-token → 30s TTL token stored in Redis
           → socket.io connect { auth: { token } }
           → WsTokenGuard validates token from Redis → attach tenantId + userId
           → socket joins room tenant:<id> + conv:<id> per open conversation
```

## Module map

| Module | Path | Responsibility |
|---|---|---|
| AuthModule | `src/auth/` | Email/password, Google OIDC, TOTP 2FA, ws-token |
| TenantsModule | `src/tenants/` | Tenant CRUD, memberships, RLS context middleware |
| ChannelsModule | `src/channels/` | LINE OA connect, KMS encryption, push-quota |
| WebhooksModule | `src/webhooks/` | LINE signature guard, idempotent ingest enqueue |
| MessagesModule | `src/messages/` | Send, cursor pagination, read receipts |
| AttachmentsModule | `src/attachments/` | LINE → R2 streaming, thumbnails |
| ConversationsModule | `src/conversations/` | CRUD, assignment, status transitions |
| RealtimeModule | `src/realtime/` | Socket.IO gateway, presence, typing |
| SearchModule | `src/search/` | Meilisearch indexer + query API |
| AuditModule | `src/audit/` | Interceptor + audit_events reader |
| PdpaModule | `src/pdpa/` | Tenant export (tar.gz + R2), per-contact erasure |
| WorkersModule | `src/workers/` | IngestProcessor, OutboundProcessor, PDPA processors |

## Database schema (key tables)

```
tenants ──< memberships >── users
tenants ──< channels
tenants ──< contacts ──< conversations ──< messages ──< message_attachments
tenants ──< audit_events
tenants ──< pdpa_jobs
channels ──< channel_push_history
```

All tables enforce `tenant_id = current_setting('app.tenant_id')::uuid` via RLS policies (see `db/rls/`). PgBouncer runs in transaction-pooling mode; prepared statements are disabled.

## Observability

```
NestJS (OTel SDK)
  │
  ├── Traces ──► OTLP collector ──► Grafana Tempo
  ├── Metrics ─► Prometheus scrape ──► Grafana dashboards
  └── Logs ───► pino-pretty (dev) / JSON stdout → CloudWatch (prod)

BullMQ metrics: bullmq_job_completed_total, bullmq_job_failed_total, bullmq_queue_wait_duration_seconds
LINE API metrics: line_push_success_total, line_push_failure_total (custom Prometheus counters)
Push quota: Redis INCR channel:<id>:push:<YYYY-MM>, nightly DB persist via @Cron
```

## Security layers

| Layer | Control |
|---|---|
| Network | Cloudflare WAF (rate limit + bot score) |
| Transport | TLS 1.3 enforced by Cloudflare |
| Auth | Fastify secure-session (AES-256-GCM cookie) + TOTP |
| Authorization | NestJS `@Roles` guard + RLS in Postgres |
| Secrets | Channel secrets encrypted with AES-256-GCM DEK via KMS |
| Data residency | `tenants.data_residency` column; R2 bucket region pinned |
| PDPA | Erasure processor + audit trail; export with signed URL (7-day TTL) |
