# LINE OA Chat Center — MVP Implementation Plan

**Status:** `pending approval`
**Date:** 2026-05-19
**Companion to:** `2026-05-19-line-oa-chat-center-research.md`
**Target MVP timeline:** 8 weeks (4 phases × 2 weeks)
**Tech stack:** NestJS (Fastify adapter) + Nuxt 4 + Postgres 16 + Redis 7 + BullMQ + Socket.IO + Cloudflare R2

---

## 0. MVP Scope (what's IN and what's OUT)

### IN scope (must ship)

- **Single-tenant happy path** — multi-tenant data model from day one, but only one production tenant onboarded in MVP.
- **One LINE OA channel per tenant** (data model supports many, but UI flow assumes one).
- **5-10 agents per tenant.**
- **Inbound flow:** LINE webhook → InboundEvent → normalize → Message → assign → notify agent.
- **Message types:** text, sticker, image, video, audio, location, file (basic rendering).
- **Outbound flow:** Agent UI composes text/image → enqueue → LINE Push API → status reconciliation.
- **Conversation lifecycle:** open → assigned → snoozed → resolved → reopened.
- **Routing:** manual claim + least-busy auto-assign (round-robin as fallback toggle).
- **Real-time:** message arrival, typing indicator, presence, ack/read receipts via Socket.IO.
- **Auth:** email/password + Google OIDC; cookie session; TOTP 2FA optional.
- **Roles:** TenantOwner / TenantAdmin / Agent (defer Supervisor + ReadOnly to phase 2).
- **Basic admin:** add/remove agents, connect LINE channel, see push-quota counter.
- **Search:** message + contact search via Meilisearch.
- **Audit log:** read-only events table (`audit_events`).
- **PDPA basics:** per-tenant data export job + per-contact erasure job.
- **Observability:** Pino logs, prom-client metrics, Sentry errors, basic OTel tracing.
- **Deployment:** monolith pod (api + worker + WS) × 2 on AWS `ap-southeast-1`.

### OUT of MVP (deferred)

- Self-serve tenant signup UI — manual onboarding only.
- Multi-OA per tenant (data model supports it; UI doesn't expose).
- SLA timers and breach alerts.
- Reporting / Metabase.
- Bot/automation builder.
- LIFF widget.
- Mobile native apps (PWA only).
- Salesforce / HubSpot integrations.
- Flex Message visual builder.
- Macros, Tags, CannedReplies (text-only canned replies allowed; Flex builder later).
- SAML SSO.
- Multi-region deployment.
- ClickHouse analytics.

### Acceptance criteria (testable)

- [ ] AC1: An end user messaging the connected LINE OA sees their message appear in an agent's inbox in **< 1s p95** end-to-end (LINE → webhook → DB → WS → UI).
- [ ] AC2: An agent replying from the inbox sees the message delivered on the user's LINE app in **< 3s p95** (UI submit → LINE → user device, measured via test account).
- [ ] AC3: Webhook endpoint returns HTTP 200 in **< 500ms p99** under 50 events/sec load.
- [ ] AC4: All conversations are correctly scoped per tenant — automated RLS test inserting cross-tenant queries fails 100% of the time.
- [ ] AC5: A simulated webhook retry (same `webhookEventId` twice) produces exactly one `Message` row.
- [ ] AC6: An agent disconnect/reconnect within 60s replays missed messages with no gaps or duplicates.
- [ ] AC7: Push-quota counter for a channel is accurate within ±1 message vs LINE's own dashboard after 100 sends.
- [ ] AC8: Per-contact PDPA erasure job removes all messages, attachments (S3 objects), and profile data within 24h of trigger.
- [ ] AC9: System handles a 30-minute Redis outage gracefully — agents see a "reconnecting" banner; on Redis recovery, all conversation state is consistent and no messages are lost (queued in BullMQ for ingest, DB writes are independent).
- [ ] AC10: All endpoints handling personal data require auth; integration test suite fails the build if an unauthenticated request returns 200 on a `/api/v1/*` route.

---

## 1. Repository & Workspace Structure

Monorepo with pnpm workspaces (recommended over npm at this scale):

```
oa-chat-center/
├── apps/
│   ├── api/                    # NestJS backend (HTTP + WS + workers)
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── common/         # guards, interceptors, decorators, exceptions
│   │   │   ├── auth/           # login, session, OIDC, 2FA
│   │   │   ├── tenants/        # tenant + membership management
│   │   │   ├── channels/       # LINE channel config + provisioning
│   │   │   ├── webhooks/       # POST /webhooks/line/:channelHash
│   │   │   ├── conversations/  # CRUD, assignment, status
│   │   │   ├── messages/       # send/receive, attachments
│   │   │   ├── contacts/       # LINE user records
│   │   │   ├── realtime/       # Socket.IO gateway
│   │   │   ├── search/         # Meilisearch indexer + query
│   │   │   ├── audit/          # audit log interceptor + reader
│   │   │   ├── pdpa/           # DSR export + erasure
│   │   │   ├── line/           # LINE SDK wrapper, token rotation
│   │   │   ├── workers/        # BullMQ processors (one folder per queue)
│   │   │   └── infra/          # DB module, Redis module, R2 module
│   │   ├── test/
│   │   └── package.json
│   └── web/                    # Nuxt 4 agent UI
│       ├── app/
│       │   ├── pages/
│       │   │   ├── index.vue              # redirect to /inbox or /login
│       │   │   ├── login.vue
│       │   │   ├── inbox/index.vue        # main agent inbox
│       │   │   ├── inbox/[id].vue         # conversation detail
│       │   │   ├── contacts/index.vue
│       │   │   ├── settings/
│       │   │   │   ├── index.vue
│       │   │   │   ├── channels.vue       # LINE channel setup
│       │   │   │   ├── agents.vue
│       │   │   │   └── pdpa.vue
│       │   │   └── admin/                 # tenant-admin only
│       │   ├── components/
│       │   │   ├── inbox/
│       │   │   │   ├── ConversationList.vue
│       │   │   │   ├── ConversationDetail.vue
│       │   │   │   ├── MessageBubble.vue
│       │   │   │   ├── MessageComposer.vue
│       │   │   │   ├── StickerPicker.vue
│       │   │   │   └── TypingIndicator.vue
│       │   │   └── common/
│       │   ├── composables/
│       │   │   ├── useApi.ts
│       │   │   ├── useSocket.ts
│       │   │   └── useAuth.ts
│       │   ├── stores/                    # Pinia
│       │   │   ├── auth.ts
│       │   │   ├── inbox.ts
│       │   │   ├── conversations.ts
│       │   │   ├── messages.ts
│       │   │   ├── realtime.ts
│       │   │   └── presence.ts
│       │   ├── plugins/
│       │   │   ├── api.client.ts
│       │   │   └── sentry.client.ts
│       │   └── middleware/
│       │       └── auth.ts
│       ├── server/                        # Nitro server routes (auth proxy if needed)
│       ├── nuxt.config.ts
│       └── package.json
├── packages/
│   ├── shared-types/           # zod schemas + TS types shared api↔web
│   ├── line-sdk-wrapper/       # thin wrapper around @line/bot-sdk
│   └── eslint-config/
├── db/
│   ├── migrations/             # raw SQL migrations (use node-pg-migrate or drizzle-kit)
│   ├── seed/                   # local dev seed
│   └── rls/                    # RLS policies (SQL)
├── infra/
│   ├── docker/                 # Dockerfile per app
│   ├── compose/                # docker-compose for local dev
│   └── terraform/              # AWS infra (defer detail until phase 4)
├── .github/workflows/          # CI: lint, type-check, test, build, deploy
├── package.json                # pnpm workspace root
├── pnpm-workspace.yaml
└── README.md
```

---

## 2. Database Schema (Postgres 16)

Files in `db/migrations/`. Each migration is a numbered SQL file (`0001_init.sql`, `0002_rls.sql`, …). Use `node-pg-migrate` for runner.

### 2.1 Core tables

```sql
-- 0001_init.sql

CREATE EXTENSION IF NOT EXISTS pgcrypto;       -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pg_trgm;        -- tag/contact search fallback

-- Tenants
CREATE TABLE tenants (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL,
  plan        TEXT NOT NULL DEFAULT 'free',  -- free | starter | pro
  status      TEXT NOT NULL DEFAULT 'active', -- active | suspended | pending_deletion
  region      TEXT NOT NULL DEFAULT 'th',
  data_residency TEXT NOT NULL DEFAULT 'sg', -- sg | th
  kms_dek_id  TEXT,                          -- per-tenant DEK in KMS for cryptographic erasure
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Users (global identity)
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           CITEXT UNIQUE NOT NULL,
  password_hash   TEXT,                       -- nullable when OIDC-only
  display_name    TEXT NOT NULL,
  avatar_url      TEXT,
  totp_secret_enc TEXT,                       -- encrypted with app key
  totp_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tenant membership (role within a tenant)
CREATE TABLE memberships (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL,                  -- owner | admin | agent
  status      TEXT NOT NULL DEFAULT 'active', -- active | invited | disabled
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);
CREATE INDEX idx_memberships_user ON memberships(user_id);
CREATE INDEX idx_memberships_tenant ON memberships(tenant_id, status);

-- LINE Channels (one per OA)
CREATE TABLE channels (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  type                        TEXT NOT NULL DEFAULT 'line',
  line_channel_id             TEXT NOT NULL,                   -- numeric string from LINE
  line_provider_id            TEXT,
  channel_secret_enc          BYTEA NOT NULL,                  -- KMS-encrypted
  channel_access_token_enc    BYTEA,                           -- if using v1 token
  assertion_signing_key_id    TEXT,                            -- KMS key id for v2.1 assertion
  webhook_hash                TEXT UNIQUE NOT NULL,            -- random opaque slug for the webhook URL
  display_name                TEXT,
  picture_url                 TEXT,
  status                      TEXT NOT NULL DEFAULT 'pending', -- pending | active | suspended
  webhook_verified_at         TIMESTAMPTZ,
  push_quota_period_start     DATE,
  push_count_in_period        BIGINT NOT NULL DEFAULT 0,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, line_channel_id)
);
CREATE INDEX idx_channels_tenant ON channels(tenant_id);
CREATE INDEX idx_channels_webhook_hash ON channels(webhook_hash);

-- Contacts (LINE end-users)
CREATE TABLE contacts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id          UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  line_user_id        TEXT NOT NULL,
  display_name        TEXT,
  picture_url         TEXT,
  status_message      TEXT,
  language            TEXT,
  is_blocked          BOOLEAN NOT NULL DEFAULT FALSE,
  profile_fetched_at  TIMESTAMPTZ,
  tags                TEXT[] NOT NULL DEFAULT '{}',
  metadata            JSONB NOT NULL DEFAULT '{}',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (channel_id, line_user_id)
);
CREATE INDEX idx_contacts_tenant ON contacts(tenant_id);
CREATE INDEX idx_contacts_tags ON contacts USING GIN (tags);

-- Conversations
CREATE TABLE conversations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id          UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  contact_id          UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  status              TEXT NOT NULL DEFAULT 'open', -- open | snoozed | resolved
  assignee_id         UUID REFERENCES users(id),
  priority            SMALLINT NOT NULL DEFAULT 0,
  next_seq            BIGINT NOT NULL DEFAULT 0,
  opened_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_response_at   TIMESTAMPTZ,
  last_message_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at         TIMESTAMPTZ,
  snoozed_until       TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_conv_tenant_status_lastmsg
  ON conversations(tenant_id, status, last_message_at DESC);
CREATE INDEX idx_conv_assignee
  ON conversations(tenant_id, assignee_id, status)
  WHERE status = 'open';

-- Messages
CREATE TABLE messages (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id        UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  seq                    BIGINT NOT NULL,                  -- per-conversation monotonic
  direction              TEXT NOT NULL,                    -- inbound | outbound
  sender_type            TEXT NOT NULL,                    -- contact | agent | bot | system
  sender_id              UUID,                             -- user_id or contact_id (nullable for system)
  content_type           TEXT NOT NULL,                    -- text | sticker | image | video | audio | location | file | flex
  content                JSONB NOT NULL,                   -- normalized payload
  line_message_id        TEXT,                             -- LINE message ID (inbound) or returned ID (outbound)
  reply_token            TEXT,
  reply_token_expires_at TIMESTAMPTZ,
  client_message_id      TEXT,                             -- UUID v7 from agent UI for outbound dedup
  status                 TEXT NOT NULL DEFAULT 'sent',     -- queued | sending | sent | delivered | read | failed
  failure_reason         TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at                TIMESTAMPTZ,
  delivered_at           TIMESTAMPTZ,
  read_at                TIMESTAMPTZ,
  UNIQUE (conversation_id, seq),
  UNIQUE (conversation_id, client_message_id)              -- dedup outbound
);
CREATE INDEX idx_msg_conv_seq ON messages(conversation_id, seq DESC);
CREATE INDEX idx_msg_tenant_created ON messages(tenant_id, created_at DESC);

-- Message attachments
CREATE TABLE message_attachments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  message_id    UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,                              -- image | video | audio | file | thumbnail
  mime_type     TEXT,
  size_bytes    BIGINT,
  sha256        TEXT,
  r2_key        TEXT NOT NULL,
  width         INT,
  height        INT,
  duration_ms   INT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_attach_message ON message_attachments(message_id);

-- Inbound event log (replayable raw webhooks)
CREATE TABLE inbound_events (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID REFERENCES tenants(id) ON DELETE CASCADE, -- nullable until resolved
  channel_id               UUID REFERENCES channels(id) ON DELETE CASCADE,
  line_webhook_event_id    TEXT,                                          -- nullable for older events
  event_type               TEXT NOT NULL,
  raw_payload              JSONB NOT NULL,
  signature                TEXT NOT NULL,
  signature_valid          BOOLEAN NOT NULL,
  received_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at             TIMESTAMPTZ,
  processing_error         TEXT,
  UNIQUE (channel_id, line_webhook_event_id)
);
CREATE INDEX idx_inbound_unprocessed
  ON inbound_events(received_at)
  WHERE processed_at IS NULL;

-- Audit log
CREATE TABLE audit_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id),
  actor_kind  TEXT NOT NULL,                                -- user | system | webhook
  action      TEXT NOT NULL,                                -- e.g. conversation.assign
  resource    TEXT NOT NULL,                                -- e.g. conversation:UUID
  metadata    JSONB,
  ip          INET,
  user_agent  TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
) PARTITION BY RANGE (occurred_at);

-- Sessions (cookie-session backed by DB; or use Redis)
-- Skip table; use Redis store via @fastify/secure-session

-- Per-channel push-quota counter detail (optional rollup)
-- Already on channels.push_count_in_period; full ledger in messages table
```

### 2.2 Row-Level Security

```sql
-- 0002_rls.sql

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE inbound_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE channels ENABLE ROW LEVEL SECURITY;

-- Function: read tenant from GUC set by middleware
CREATE POLICY tenant_isolation_select ON conversations
  FOR SELECT
  USING (tenant_id = current_setting('app.current_tenant', true)::uuid);

CREATE POLICY tenant_isolation_modify ON conversations
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);

-- Repeat for messages, contacts, message_attachments, channels, inbound_events, audit_events
-- (omitted for brevity — same pattern)

-- Separate role for the application that does NOT bypass RLS
CREATE ROLE app_user NOLOGIN;
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
-- Migration role bypasses RLS (separate role); app role does not
```

### 2.3 Partition seed

```sql
-- 0003_partitions.sql — pre-create 12 months of audit_events partitions
CREATE TABLE audit_events_2026_05 PARTITION OF audit_events
  FOR VALUES FROM ('2026-05-01') TO ('2026-06-01');
-- ... etc; automated by a monthly cron job
```

---

## 3. NestJS Module Plan

Each module mounts under `apps/api/src/`. Convention: `<feature>.module.ts`, `<feature>.controller.ts`, `<feature>.service.ts`, `<feature>.dto.ts`, `<feature>.repository.ts`.

### 3.1 `AppModule` wiring

- `ConfigModule.forRoot({ isGlobal: true, validationSchema: zodEnv })`
- `LoggerModule.forRoot()` — nestjs-pino with redaction of message bodies
- `PrismaModule` or `DrizzleModule` for DB (recommend **Drizzle** for raw SQL fluency + no schema-drift surprises; Prisma's RLS support is awkward)
- `RedisModule` — single ioredis client shared by Bull, cache, pub/sub
- `BullModule.forRoot()`
- `WebSocketModule` (Socket.IO gateway)
- `OpenTelemetryModule`
- Feature modules below

### 3.2 Feature modules

| Module | Responsibilities | Key files |
|---|---|---|
| `AuthModule` | Login (password + Google OIDC), session, 2FA, password reset, invitation accept | `auth.controller.ts`, `auth.service.ts`, `session.guard.ts`, `tenant.guard.ts` |
| `TenantsModule` | CRUD on tenants (super-admin only), tenant context middleware that sets `SET app.current_tenant` | `tenants.controller.ts`, `tenant-context.middleware.ts` |
| `MembershipsModule` | Invite/remove agents, change roles | `memberships.controller.ts` |
| `ChannelsModule` | Connect LINE channel (paste creds), verify, list, rotate token | `channels.controller.ts`, `line-token.service.ts` |
| `WebhooksModule` | `POST /webhooks/line/:hash` — verify signature, ack 200, enqueue | `webhooks.controller.ts`, `line-signature.guard.ts` |
| `ConversationsModule` | List/detail/status, assign, snooze, resolve | `conversations.controller.ts`, `assignment.service.ts` |
| `MessagesModule` | Send (POST), list (GET), retry failed | `messages.controller.ts`, `outbound-message.service.ts` |
| `ContactsModule` | List, detail, tag, search | `contacts.controller.ts` |
| `RealtimeModule` | Socket.IO gateway: rooms, broadcast, presence, typing | `realtime.gateway.ts`, `presence.service.ts` |
| `SearchModule` | Meilisearch indexer + query API | `search.service.ts` |
| `AuditModule` | Interceptor that writes audit events; read API for admins | `audit.interceptor.ts`, `audit.service.ts` |
| `PdpaModule` | Tenant export job trigger; per-contact erasure trigger | `pdpa.controller.ts`, `dsr.service.ts` |
| `WorkersModule` | All BullMQ processors (registered as Nest providers) | `workers/ingest.processor.ts`, `workers/outbound.processor.ts`, … |
| `HealthModule` | `/healthz`, `/readyz`, `/metrics` (prom-client) | `health.controller.ts` |

### 3.3 Critical implementation patterns

**Webhook controller (fast ack):**

```typescript
// webhooks.controller.ts (sketch)
@Controller('webhooks/line')
export class WebhooksController {
  constructor(
    private readonly channels: ChannelsService,
    private readonly inboundEvents: InboundEventsRepository,
    @InjectQueue('ingest.webhook.line') private readonly ingestQueue: Queue,
    private readonly signature: LineSignatureService,
  ) {}

  @Post(':hash')
  @HttpCode(200)
  async receive(
    @Param('hash') hash: string,
    @Req() req: FastifyRequest,
    @Headers('x-line-signature') signature: string,
  ): Promise<void> {
    const channel = await this.channels.byWebhookHashCached(hash);
    if (!channel) return; // 200 to avoid leaking existence

    const rawBody = req.rawBody!; // configured in main.ts
    const secret = await this.channels.decryptSecret(channel);
    const valid = this.signature.verify(secret, rawBody, signature);

    const payload = JSON.parse(rawBody.toString('utf8'));
    for (const event of payload.events ?? []) {
      const row = await this.inboundEvents.insertIfAbsent({
        tenantId: channel.tenantId,
        channelId: channel.id,
        lineWebhookEventId: event.webhookEventId,
        eventType: event.type,
        rawPayload: event,
        signature,
        signatureValid: valid,
      });
      if (row.inserted && valid) {
        await this.ingestQueue.add('event', { eventId: row.id }, {
          jobId: event.webhookEventId, // BullMQ dedup
          removeOnComplete: true,
          attempts: 5,
          backoff: { type: 'exponential', delay: 1000 },
        });
      }
    }
  }
}
```

**Ingest worker (normalize and fan-out):**

```typescript
// workers/ingest.processor.ts (sketch)
@Processor('ingest.webhook.line')
export class IngestProcessor extends WorkerHost {
  async process(job: Job<{ eventId: string }>): Promise<void> {
    const event = await this.inboundEvents.byId(job.data.eventId);
    if (event.processedAt) return;

    await this.db.transaction(async (tx) => {
      // 1. upsert contact
      const contact = await this.contacts.upsertFromLineSource(tx, event);
      // 2. find/create open conversation
      const conv = await this.conversations.findOrCreate(tx, event, contact);
      // 3. claim and increment seq
      const seq = await this.conversations.claimNextSeq(tx, conv.id);
      // 4. normalize message
      const msg = this.normalizer.toMessage(event, conv, contact, seq);
      // 5. insert
      await this.messages.insert(tx, msg);
      // 6. enqueue attachment fetch if applicable
      if (this.normalizer.hasContent(event)) {
        await this.attachmentQueue.add('fetch', { messageId: msg.id });
      }
      // 7. assignment if conv is new and unassigned
      if (!conv.assigneeId) {
        await this.assignment.autoAssign(tx, conv.id);
      }
      // 8. mark inbound event processed
      await this.inboundEvents.markProcessed(tx, event.id);
      // 9. publish to redis for WS fanout (after commit)
      tx.afterCommit(() => this.pubsub.publish(`conv:${conv.id}`, { type: 'message:new', message: msg }));
    });
  }
}
```

**Tenant context middleware (RLS):**

```typescript
// tenant-context.middleware.ts (sketch)
@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  async use(req: any, _res: any, next: () => void) {
    const session = req.session?.user;
    if (!session) return next();
    const tenantId = session.activeTenantId;
    if (!tenantId) return next();
    // run all subsequent DB calls in this request with the GUC set
    await this.db.execute(sql`SET LOCAL app.current_tenant = ${tenantId}`);
    next();
  }
}
```

---

## 4. Nuxt 4 (Vue) Frontend Plan

### 4.1 Routes

| Route | Purpose | Auth |
|---|---|---|
| `/` | redirect to `/inbox` or `/login` | — |
| `/login` | email/pw + Google | public |
| `/inbox` | inbox list + selected conversation | authed |
| `/inbox/:id` | conversation detail (deeplinkable) | authed |
| `/contacts` | contact list + filters | authed |
| `/contacts/:id` | contact detail | authed |
| `/settings` | profile + tenant info | authed |
| `/settings/channels` | LINE channel setup (admin) | admin |
| `/settings/agents` | invite/remove (admin) | admin |
| `/settings/pdpa` | DSR triggers (admin) | admin |

### 4.2 Pinia stores

- `auth.ts` — user, active tenant, role, login/logout
- `realtime.ts` — Socket.IO singleton (client-only), connection state, subscribe/unsubscribe rooms
- `conversations.ts` — list with filters, pagination cursor, optimistic status updates
- `messages.ts` — keyed `Map<conversation_id, OrderedMap<seq, Message>>`, upsert by id
- `presence.ts` — online agents in the tenant
- `inbox.ts` — UI state (selected conv, composer draft)

### 4.3 Real-time composable

```typescript
// composables/useSocket.ts (sketch)
export const useSocket = () => {
  if (import.meta.server) return { socket: null, connected: ref(false) };
  const auth = useAuthStore();
  const state = useRealtimeStore();
  if (!state.socket) {
    state.socket = io(useRuntimeConfig().public.apiBase, {
      withCredentials: true,
      transports: ['websocket'], // skip polling, simpler ops
      auth: { token: auth.session?.csrf },
    });
    state.socket.on('connect', () => state.setConnected(true));
    state.socket.on('disconnect', () => state.setConnected(false));
    state.socket.on('message:new', (msg) => useMessagesStore().upsert(msg));
    state.socket.on('message:update', (msg) => useMessagesStore().upsert(msg));
    state.socket.on('typing', (e) => useInboxStore().setTyping(e));
    state.socket.on('presence', (e) => usePresenceStore().apply(e));
  }
  return { socket: state.socket, connected: computed(() => state.connected) };
};
```

### 4.4 Key components

- `ConversationList.vue` — virtual scrolling (use `vue-virtual-scroller`); filter chips (all, mine, unassigned, snoozed); search input bound to debounced API.
- `ConversationDetail.vue` — header (contact info, status, assign menu), message thread (reverse-scrolled, infinite-loaded), composer.
- `MessageBubble.vue` — type-discriminated render (text vs sticker vs image vs video vs Flex placeholder); shows status icon (sending/sent/delivered/failed).
- `MessageComposer.vue` — text input, emoji picker, attachment upload (drag/drop), sticker picker (limited MVP set), Enter-to-send + Shift-Enter newline.
- `TypingIndicator.vue` — animated dots when remote typing event received in last 5s.
- `StickerPicker.vue` — show a curated subset of LINE stickers (LINE doesn't publish a public sticker catalog; we ship a hand-picked starter set with known package/sticker IDs).

---

## 5. BullMQ Queues

| Queue name | Job data | Concurrency | Notes |
|---|---|---|---|
| `ingest.webhook.line` | `{ eventId }` | 30 | `jobId = webhookEventId` |
| `outbound.line.send` | `{ messageId }` | 15 | `jobId = messageId`; per-channel rate limit via BullMQ `limiter` |
| `attachments.fetch` | `{ messageId }` | 8 | Streams to R2 |
| `attachments.thumbnail` | `{ attachmentId }` | 4 | sharp |
| `profile.fetch` | `{ contactId }` | 5 | 24h cache, skip if `profile_fetched_at` recent |
| `notifications.email` | `{ userId, kind, payload }` | 10 | invitation, password reset |
| `pdpa.export` | `{ tenantId }` | 1 | Long-running, one at a time per tenant |
| `pdpa.erasure` | `{ contactId }` | 1 | per-contact |
| `quota.rollover` | `{}` | repeatable | Monthly cron via BullMQ repeat |

All workers run in the same NestJS process for MVP. Split into a dedicated worker deployment at scale (configurable via env: `RUN_WORKERS=true`).

---

## 6. LINE SDK Wrapper (packages/line-sdk-wrapper)

Thin layer around `@line/bot-sdk` that:
- Mints a fresh Channel Access Token v2.1 per call (or per-15-minute cache) using the per-channel assertion signing key.
- Exposes typed methods: `replyMessage`, `pushMessage`, `multicast`, `getMessageContent`, `getProfile`, `setRichMenu`.
- Handles retries on `429` with respect for `Retry-After`.
- Emits Prometheus metrics (`line_api_call_total{op,result}`, `line_api_duration_seconds`).
- Tracks per-channel push count and increments `channels.push_count_in_period`.

---

## 7. Deployment Topology (MVP)

```
                ┌─────────────────────────┐
                │   Cloudflare (DNS+WAF)  │
                └────────────┬────────────┘
                             │
                ┌────────────▼────────────┐
                │   AWS ALB (TLS term.)   │
                └────┬────────────┬───────┘
                     │            │
        /api/* /ws/* │            │ /* (Nuxt SSR)
                     │            │
        ┌────────────▼──┐   ┌─────▼────────────┐
        │ NestJS pod ×2 │   │ Nuxt 4 pod ×2    │
        │ (api+ws+wkrs) │   │ (Nitro SSR)      │
        └────┬──────────┘   └──────────────────┘
             │
   ┌─────────┼────────┬──────────────┬─────────┐
   ▼         ▼        ▼              ▼         ▼
┌──────┐ ┌──────┐ ┌──────┐  ┌──────────────┐ ┌──────┐
│ RDS  │ │Redis │ │ Meili│  │ Cloudflare R2│ │ KMS  │
│ PG16 │ │ EL.C │ │      │  │  (S3 compat) │ │      │
└──────┘ └──────┘ └──────┘  └──────────────┘ └──────┘
```

**Region:** AWS `ap-southeast-1` (Singapore). PDPA SCC clauses in tenant DPA cover Thailand→SG transfer; tenants needing TH-only residency must wait for phase 5.

**Sizing (MVP):**
- 2× `t3.medium` (API pods)
- 2× `t3.small` (Nuxt pods)
- `db.r6g.large` Postgres + read replica
- `cache.t4g.small` Redis
- Meilisearch on `t3.small` single instance

---

## 8. Phased Implementation (8 weeks)

### Phase 1 (Week 1-2): Foundations

- [ ] Monorepo scaffold (pnpm, NestJS, Nuxt 4) — `apps/api`, `apps/web`, `packages/shared-types`
- [ ] Docker Compose for local dev (Postgres, Redis, Meilisearch, MinIO for R2 stand-in)
- [ ] DB migrations 0001 (init), 0002 (RLS), 0003 (partitions)
- [ ] `AuthModule`: email/password login, session, signup behind feature flag
- [ ] `TenantsModule` + `MembershipsModule`: invite-only model
- [ ] Tenant context middleware sets `app.current_tenant`
- [ ] CI: lint, type-check, test, build
- [ ] Sentry + Pino + prom-client wired
- **Exit gate:** can log in as agent, switch tenant, see empty inbox, RLS test green

### Phase 2 (Week 3-4): LINE pipeline

- [ ] `ChannelsModule`: connect LINE channel UI (paste creds), KMS-encrypt secret, generate `webhook_hash`
- [ ] `line-sdk-wrapper` package with token v2.1 minting
- [ ] `WebhooksController`: signature verify, raw body, idempotent insert into `inbound_events`, BullMQ enqueue
- [ ] `IngestProcessor`: contact upsert → conversation create/find → message insert → publish
- [ ] `MessagesModule`: send text and image; outbound worker calls LINE Push API
- [ ] `AttachmentsModule`: download from LINE content endpoint → R2; thumbnail job
- [ ] `OutboundProcessor`: status reconciliation
- **Exit gate:** real LINE OA messages flow end-to-end through the system; agents can reply text+image

### Phase 3 (Week 5-6): Real-time + UX

- [ ] `RealtimeGateway` (Socket.IO) with Redis Streams adapter; rooms per conversation, per tenant
- [ ] Presence service (Redis heartbeat); typing pub/sub
- [ ] `ConversationsModule`: assign, snooze, resolve, reopen
- [ ] Assignment service: manual claim + least-busy auto-assign
- [ ] Nuxt inbox UI: `ConversationList`, `ConversationDetail`, `MessageBubble`, `MessageComposer`
- [ ] Optimistic message send with reconciliation via `client_message_id`
- [ ] Per-channel push-quota counter and dashboard widget
- **Exit gate:** AC1 (p95 <1s inbound), AC2 (p95 <3s outbound), AC6 (reconnect replay) all green

### Phase 4 (Week 7-8): Search, PDPA, ops

- [ ] `SearchModule` + Meilisearch indexer (consumes a separate `search.index` queue fed by message/contact change events)
- [ ] `AuditModule` + interceptor; audit reader UI
- [ ] `PdpaModule`: tenant export job (NDJSON + R2-presigned URLs in a zip; emailed link); per-contact erasure job
- [ ] PgBouncer in front of Postgres
- [ ] Cloudflare WAF rules on `/webhooks/line/*`
- [ ] Health checks; OTel traces end-to-end; Grafana dashboard
- [ ] Load test: 50 events/sec sustained for 10 minutes (artillery or k6)
- [ ] Runbook for incidents (Redis outage, Postgres failover, LINE outage)
- [ ] Soft launch with one friendly tenant
- **Exit gate:** all 10 acceptance criteria met; SOC-2-style runbooks exist; one tenant in production

---

## 9. Risks & Mitigations (MVP-specific)

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| LINE channel access token rotation breaks during MVP | Med | High | Use v2.1 assertion from day one; never rely on long-lived v1 tokens |
| RLS overhead under load | Low | Med | Benchmark from day one; use connection-level GUC (not row-by-row); upgrade DB size if needed |
| Socket.IO sticky-session bug at scale | Low | Med | Force `transports: ['websocket']` only (skip polling); reduces sticky requirement |
| Webhook 1s ack breach | Med | High | Separate `webhook-ingestor` deployment at first sign of strain; keep handler logic minimal |
| Optimistic UI shows phantom messages on failure | Med | Med | Reconcile by `client_message_id`; clear visual `failed` state with retry button |
| PDPA erasure incomplete (forgot R2 objects) | Med | High | Erasure job includes attachment table sweep + R2 `DeleteObjects` batch; integration test asserts R2 list is empty after erasure |
| Cost overrun on R2 / Redis | Low | Med | Per-tenant attachment retention policy (default 12 months); Redis eviction policy `allkeys-lru` on cache cluster |
| LINE API contract drift | Low | High | Pin SDK version; weekly check on LINE changelog; cover normalizer with replayable fixture tests against `inbound_events.raw_payload` |
| Vendor lock-in on Cloudflare | Low | Low | R2 is S3-compatible — abstract via `@aws-sdk/client-s3`; can repoint to AWS S3 in days |
| Underestimating Nuxt 4 maturity | Low | Med | Pin to a stable minor; have a fallback plan to Vite + Vue Router if Nuxt 4 quirks block delivery |

---

## 10. Verification Plan

For each acceptance criterion in §0:

| AC | How to verify |
|---|---|
| AC1 | k6 script sends 50 webhook POSTs/sec for 5 minutes; Grafana p95 dashboard for `webhook→ui` derived metric |
| AC2 | Two LINE test accounts (one as customer, one observing); manual stopwatch + automated end-to-end test with Playwright + LINE test account |
| AC3 | k6 against `/webhooks/line/:hash` with synthetic signed payloads; Prometheus `webhook_latency_seconds{quantile=0.99}` |
| AC4 | Jest integration test: log in as tenant A, attempt `GET /api/v1/conversations/{id}` where id belongs to tenant B; expect 404 (not 403, to avoid existence leak) |
| AC5 | Replay same webhook payload twice via curl; assert one row in `messages` |
| AC6 | Playwright: load inbox, hard-kill WS via DevTools, send 5 messages from LINE side, reconnect, assert all 5 visible in order |
| AC7 | Send 100 push messages from agent UI; compare `channels.push_count_in_period` to LINE OA Manager statistics |
| AC8 | Integration test: insert contact + 10 messages + 3 attachments; call erasure; assert all rows gone + R2 list empty + audit_events has erasure entry |
| AC9 | Simulate Redis outage with `iptables` for 30 minutes in staging; observe behavior; verify recovery |
| AC10 | Jest integration test loop over every controller route; assert 401 without session cookie |

---

## 11. Out of Scope (Defer to Phase 5+)

- Multi-OA per tenant UI
- Self-serve signup
- Reporting / Metabase / ClickHouse
- Bot/automation builder
- LIFF widget
- Flex Message visual builder
- SLA timers
- Macros, Tags advanced
- SAML SSO
- Mobile native apps
- Thailand-only data residency (TH region deployment)
- AI features (suggested replies, sentiment, summarization)
- Salesforce / HubSpot integrations
- Multi-region failover

---

## 12. Open Questions for the Founder

Before kicking off Phase 1, please confirm:

1. **Domain & branding:** what's the product name / domain? (drives subdomain plan, webhook URL, email templates)
2. **First pilot tenant** identified? (helps shape friendly-tenant feedback loop in week 8)
3. **Hosting account ownership:** AWS account, Cloudflare account — already exist or do we provision?
4. **Pricing model decision** for MVP — per agent or per OA? (changes billing module timing, but billing itself can be Stripe-deferred to phase 5)
5. **Compliance commitments to first pilot:** do they need DPA signed before pilot? (drives PDPA tooling priority)
6. **DPO** — do we have one identified, or use a vCDPO service?

---

## 13. ADR Snapshot

**Decision:** Build the LINE OA Chat Center MVP as a single NestJS + Nuxt 4 monolith, multi-tenant from day one via Postgres RLS, with BullMQ on Redis for queues and Socket.IO + Redis Streams for real-time.

**Drivers:**
1. Sub-second message delivery is a product table-stake.
2. Thailand market needs multi-tenant SaaS economics (shared infra).
3. PDPA exposure makes data isolation (RLS) and DSR tooling non-negotiable.
4. Engineering capacity assumed small (2-4 engineers); operational simplicity wins over theoretical scalability.

**Alternatives considered:**
- *DB-per-tenant from day one* — rejected on cost + ops complexity at &lt;30 tenant target.
- *Kafka instead of BullMQ* — rejected as over-engineered for &lt;1k events/sec.
- *Next.js / React instead of Nuxt 4 / Vue* — rejected because user expressed Nuxt 4 preference; ecosystem fit is comparable.
- *Self-built WebSocket on `ws`* — rejected because Socket.IO's reconnect/buffering/rooms/ack save 4-6 weeks vs marginal CPU savings.
- *Long-lived v1 channel access tokens* — rejected because rotation/outage risk dominates at multi-tenant scale.

**Why chosen:** Best balance of speed-to-market, operational simplicity, and a credible upgrade path (splitting `webhook-ingestor`, moving to NATS or DB-per-tenant on enterprise tier) without architectural rewrite.

**Consequences:**
- Single-region MVP (no TH residency option for pilot)
- Some bottlenecks will appear before 100 concurrent tenants (Postgres connections, BullMQ throughput) — known and addressed by topology evolution in research report §2.8
- Drizzle ORM over Prisma — team must be comfortable with raw SQL fluency

**Follow-ups:**
- Phase 5: split `webhook-ingestor`, add Metabase, add SLA module
- Phase 6: tenant self-signup, billing (Stripe), SAML SSO
- Phase 7: AI features (suggested replies, Thai sentiment)
- Phase 8: Flex Message visual builder, LIFF widget

---

*End of MVP implementation plan. Both this and the research report are saved to `.omc/plans/`. Status: `pending approval`.*
