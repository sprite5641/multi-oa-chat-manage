-- 0001_init.sql
-- Core tables matching Drizzle schema in apps/api/src/db/schema.ts

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;

-- Tenants
CREATE TABLE tenants (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT UNIQUE NOT NULL,
  name            TEXT NOT NULL,
  plan            TEXT NOT NULL DEFAULT 'free',
  status          TEXT NOT NULL DEFAULT 'active',
  region          TEXT NOT NULL DEFAULT 'th',
  data_residency  TEXT NOT NULL DEFAULT 'sg',
  kms_dek_id      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Users (global identity — not tenant-scoped)
CREATE TABLE users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email            CITEXT UNIQUE NOT NULL,
  password_hash    TEXT,
  display_name     TEXT NOT NULL,
  avatar_url       TEXT,
  totp_secret_enc  TEXT,
  totp_enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tenant membership
CREATE TABLE memberships (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'active',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT memberships_tenant_user_uniq UNIQUE (tenant_id, user_id)
);
CREATE INDEX idx_memberships_user   ON memberships(user_id);
CREATE INDEX idx_memberships_tenant ON memberships(tenant_id, status);

-- LINE Channels
CREATE TABLE channels (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                 UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  type                      TEXT NOT NULL DEFAULT 'line',
  line_channel_id           TEXT NOT NULL,
  line_provider_id          TEXT,
  channel_secret_enc        BYTEA NOT NULL,
  channel_access_token_enc  BYTEA,
  assertion_signing_key_id  TEXT,
  webhook_hash              TEXT UNIQUE NOT NULL,
  display_name              TEXT,
  picture_url               TEXT,
  status                    TEXT NOT NULL DEFAULT 'pending',
  webhook_verified_at       TIMESTAMPTZ,
  push_quota_period_start   DATE,
  push_count_in_period      BIGINT NOT NULL DEFAULT 0,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT channels_tenant_line_channel_uniq UNIQUE (tenant_id, line_channel_id)
);
CREATE INDEX idx_channels_tenant       ON channels(tenant_id);
CREATE INDEX idx_channels_webhook_hash ON channels(webhook_hash);

-- Contacts (LINE end-users)
CREATE TABLE contacts (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id         UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  line_user_id       TEXT NOT NULL,
  display_name       TEXT,
  picture_url        TEXT,
  status_message     TEXT,
  language           TEXT,
  is_blocked         BOOLEAN NOT NULL DEFAULT FALSE,
  profile_fetched_at TIMESTAMPTZ,
  tags               TEXT[] NOT NULL DEFAULT '{}',
  metadata           JSONB NOT NULL DEFAULT '{}',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT contacts_channel_line_user_uniq UNIQUE (channel_id, line_user_id)
);
CREATE INDEX idx_contacts_tenant ON contacts(tenant_id);
CREATE INDEX idx_contacts_tags   ON contacts USING GIN (tags);

-- Conversations
CREATE TABLE conversations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id       UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  contact_id       UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  status           TEXT NOT NULL DEFAULT 'open',
  assignee_id      UUID REFERENCES users(id),
  priority         SMALLINT NOT NULL DEFAULT 0,
  next_seq         BIGINT NOT NULL DEFAULT 0,
  opened_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_response_at TIMESTAMPTZ,
  last_message_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at      TIMESTAMPTZ,
  snoozed_until    TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_conv_tenant_status_lastmsg
  ON conversations(tenant_id, status, last_message_at DESC);
CREATE INDEX idx_conv_assignee
  ON conversations(tenant_id, assignee_id, status)
  WHERE status = 'open';

-- Messages
CREATE TABLE messages (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id         UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  seq                     BIGINT NOT NULL,
  direction               TEXT NOT NULL,
  sender_type             TEXT NOT NULL,
  sender_id               UUID,
  content_type            TEXT NOT NULL,
  content                 JSONB NOT NULL,
  line_message_id         TEXT,
  reply_token             TEXT,
  reply_token_expires_at  TIMESTAMPTZ,
  client_message_id       TEXT,
  status                  TEXT NOT NULL DEFAULT 'sent',
  failure_reason          TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at                 TIMESTAMPTZ,
  delivered_at            TIMESTAMPTZ,
  read_at                 TIMESTAMPTZ,
  CONSTRAINT messages_conv_seq_uniq        UNIQUE (conversation_id, seq),
  CONSTRAINT messages_conv_client_msg_uniq UNIQUE (conversation_id, client_message_id)
);
CREATE INDEX idx_msg_conv_seq      ON messages(conversation_id, seq DESC);
CREATE INDEX idx_msg_tenant_created ON messages(tenant_id, created_at DESC);

-- Message attachments
-- width/height/duration_ms are BIGINT to match Drizzle schema (bigint mode:'number')
CREATE TABLE message_attachments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  message_id  UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  mime_type   TEXT,
  size_bytes  BIGINT,
  sha256      TEXT,
  r2_key      TEXT NOT NULL,
  width       BIGINT,
  height      BIGINT,
  duration_ms BIGINT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_attach_message ON message_attachments(message_id);

-- Inbound event log (replayable raw webhooks)
CREATE TABLE inbound_events (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id            UUID REFERENCES channels(id) ON DELETE CASCADE,
  line_webhook_event_id TEXT,
  event_type            TEXT NOT NULL,
  raw_payload           JSONB NOT NULL,
  signature             TEXT NOT NULL,
  signature_valid       BOOLEAN NOT NULL,
  received_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at          TIMESTAMPTZ,
  processing_error      TEXT,
  CONSTRAINT inbound_events_channel_event_id_uniq UNIQUE (channel_id, line_webhook_event_id)
);
CREATE INDEX idx_inbound_unprocessed
  ON inbound_events(received_at)
  WHERE processed_at IS NULL;

-- Invitations (tenant member invites via email)
CREATE TABLE invitations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email       CITEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'agent',
  token_hash  TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT invitations_token_hash_uniq UNIQUE (token_hash)
);
CREATE INDEX idx_invitations_tenant_email ON invitations(tenant_id, email);

-- Audit log (partitioned by month)
CREATE TABLE audit_events (
  id            UUID NOT NULL DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id),
  actor_kind    TEXT NOT NULL,
  action        TEXT NOT NULL,
  resource      TEXT NOT NULL,
  metadata      JSONB,
  ip            INET,
  user_agent    TEXT,
  occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now()
) PARTITION BY RANGE (occurred_at);
