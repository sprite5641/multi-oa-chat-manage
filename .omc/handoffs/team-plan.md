## Handoff: team-plan → team-exec

- **Decided**:
  - Stack: NestJS + Fastify adapter + Nuxt 4 + Postgres 16 + Redis 7 + BullMQ + Socket.IO (Redis Streams adapter) + Cloudflare R2 + Meilisearch.
  - Multi-tenant from day one via Postgres RLS (shared DB + shared schema + GUC `app.current_tenant`).
  - Cookie-based sessions (not JWT) for browser; per-tenant API tokens later.
  - LINE channel access tokens v2.1 with assertion signing key (KMS-held private key).
  - Webhook URL pattern: `https://api.*/webhooks/line/:opaque_hash` (not channel id).
  - Separate `inbound_events` log for replayability + idempotency.
  - BullMQ on Redis (not Kafka) for all background work.
  - Drizzle ORM (not Prisma) for raw-SQL fluency and RLS compatibility.
  - Build with pnpm monorepo: `apps/api`, `apps/web`, `packages/{shared-types,line-sdk-wrapper}`, `db/`, `infra/`.

- **Rejected**:
  - Next.js + React (user explicitly chose Nuxt 4).
  - DB-per-tenant from day one (cost/ops at <30 tenants); reserved as paid Enterprise tier.
  - Kafka (over-engineered for <1k events/sec).
  - Native `ws` (Socket.IO ack/reconnect/rooms save 4-6 weeks).
  - JWT browser sessions (no revocation, XSS exfiltration risk).
  - Long-lived v1 channel access tokens (rotation outage risk in multi-tenant ops).

- **Risks**:
  - Reply token TTL ~30s — only usable for in-webhook auto-replies; agent replies must use Push API (billed). Document clearly for tenants.
  - LINE Push API rate limit unverified — workers must rate-limit per channel via BullMQ `limiter` (start ~10 rps).
  - Multi-tenant noisy-neighbor on Redis pub/sub if a tenant broadcasts to all followers — shard channels by tenant_id.
  - No Thai data residency in MVP (Singapore region) — flag to first pilot tenant.
  - Several LINE quotas (`[verify-current]` markers in research report Appendix A) need confirmation against live docs before launch.

- **Files**:
  - `.omc/plans/2026-05-19-line-oa-chat-center-research.md` — research report
  - `.omc/plans/2026-05-19-line-oa-chat-center-mvp-plan.md` — MVP implementation plan (32 work items across 4 phases)

- **Remaining for team-exec**:
  - Phase 1: monorepo scaffold, Docker Compose, DB migrations 0001-0003, AuthModule, TenantsModule, tenant context middleware, Nuxt skeleton
  - Phase 2: ChannelsModule, line-sdk-wrapper, WebhooksController, IngestProcessor, MessagesModule + outbound worker, AttachmentsModule
  - Phase 3: RealtimeGateway (Socket.IO + Redis Streams), presence/typing, ConversationsModule, Assignment service, Nuxt inbox UI, push-quota counter
  - Phase 4: SearchModule (Meilisearch), AuditModule, PdpaModule (DSR), PgBouncer, observability, k6 load test, runbooks

- **Team config**: 3 Claude executor workers (`worker-1`, `worker-2`, `worker-3`); lead coordinates via this conversation. Phase ordering enforced by `blockedBy` dependencies on tasks.
