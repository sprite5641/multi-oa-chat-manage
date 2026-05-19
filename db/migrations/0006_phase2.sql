-- 0006_phase2.sql
-- Phase 2 features: quick replies, conversation notes, auto-tag rules,
-- broadcasts, and broadcast recipients.

-- ============================================================
-- 1. quick_replies — tenant-shared and user-private snippets
-- ============================================================
CREATE TABLE IF NOT EXISTS quick_replies (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  owner_user_id   UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = tenant-shared
  shortcut        TEXT NOT NULL,                                -- e.g. "/greet"
  title           TEXT NOT NULL,
  body            TEXT NOT NULL,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_by_user_id UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Shortcut uniqueness scoped to tenant + scope (owner_user_id or NULL)
CREATE UNIQUE INDEX quick_replies_tenant_shortcut_shared_uniq
  ON quick_replies (tenant_id, shortcut)
  WHERE owner_user_id IS NULL;
CREATE UNIQUE INDEX quick_replies_tenant_user_shortcut_uniq
  ON quick_replies (tenant_id, owner_user_id, shortcut)
  WHERE owner_user_id IS NOT NULL;
CREATE INDEX idx_quick_replies_tenant ON quick_replies (tenant_id, sort_order);

ALTER TABLE quick_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_quick_replies ON quick_replies
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);

-- ============================================================
-- 2. conversation_notes — internal notes + follow-up reminders
-- ============================================================
CREATE TABLE IF NOT EXISTS conversation_notes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  author_user_id  UUID NOT NULL REFERENCES users(id),
  body            TEXT NOT NULL,
  remind_at       TIMESTAMPTZ,
  reminded_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notes_conv_created ON conversation_notes (conversation_id, created_at DESC);
CREATE INDEX idx_notes_pending_reminders ON conversation_notes (remind_at)
  WHERE remind_at IS NOT NULL AND reminded_at IS NULL;

ALTER TABLE conversation_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_conv_notes ON conversation_notes
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);

-- ============================================================
-- 3. auto_tag_rules — keyword -> tag rules applied to inbound messages
-- ============================================================
CREATE TABLE IF NOT EXISTS auto_tag_rules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  keyword         TEXT NOT NULL,
  tag             TEXT NOT NULL,
  match_mode      TEXT NOT NULL DEFAULT 'contains'
                  CHECK (match_mode IN ('contains', 'equals', 'startsWith', 'regex')),
  case_sensitive  BOOLEAN NOT NULL DEFAULT FALSE,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_auto_tag_rules_tenant_active ON auto_tag_rules (tenant_id, is_active);

ALTER TABLE auto_tag_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_auto_tag_rules ON auto_tag_rules
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);

-- ============================================================
-- 4. broadcasts — campaign metadata
-- ============================================================
CREATE TABLE IF NOT EXISTS broadcasts (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id         UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft', 'queued', 'sending', 'completed', 'failed', 'canceled')),
  recipient_filter   JSONB NOT NULL DEFAULT '{}',  -- e.g. { "tags": ["vip"], "tagMode": "any" }
  content            JSONB NOT NULL,                -- LINE messages payload
  scheduled_at       TIMESTAMPTZ,
  started_at         TIMESTAMPTZ,
  finished_at        TIMESTAMPTZ,
  total_recipients   BIGINT NOT NULL DEFAULT 0,
  sent_count         BIGINT NOT NULL DEFAULT 0,
  failed_count       BIGINT NOT NULL DEFAULT 0,
  created_by_user_id UUID REFERENCES users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_broadcasts_tenant_status ON broadcasts (tenant_id, status, created_at DESC);

ALTER TABLE broadcasts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_broadcasts ON broadcasts
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);

-- ============================================================
-- 5. broadcast_recipients — per-contact delivery state
-- ============================================================
CREATE TABLE IF NOT EXISTS broadcast_recipients (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  broadcast_id    UUID NOT NULL REFERENCES broadcasts(id) ON DELETE CASCADE,
  contact_id      UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  failure_reason  TEXT,
  sent_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (broadcast_id, contact_id)
);

CREATE INDEX idx_broadcast_recipients_broadcast_status
  ON broadcast_recipients (broadcast_id, status);

ALTER TABLE broadcast_recipients ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_broadcast_recipients ON broadcast_recipients
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);
