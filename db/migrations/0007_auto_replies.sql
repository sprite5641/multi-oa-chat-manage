-- 0007_auto_replies.sql
-- Phase 3: auto-reply / greeting flows
--   auto_reply_rules  — CRUD-managed rules (keyword / follow / any_inbound triggers)
--   auto_reply_fires  — audit log + cooldown enforcement

-- ============================================================
-- 1. auto_reply_rules
-- ============================================================
CREATE TABLE IF NOT EXISTS auto_reply_rules (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  trigger             TEXT NOT NULL DEFAULT 'keyword'
                      CHECK (trigger IN ('keyword', 'follow', 'any_inbound')),
  keyword             TEXT,
  match_mode          TEXT NOT NULL DEFAULT 'contains'
                      CHECK (match_mode IN ('contains', 'equals', 'startsWith', 'regex')),
  case_sensitive      BOOLEAN NOT NULL DEFAULT FALSE,
  reply_body          TEXT NOT NULL,
  cooldown_seconds    BIGINT NOT NULL DEFAULT 0,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id  UUID REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_auto_reply_rules_tenant_active
  ON auto_reply_rules (tenant_id, is_active);

ALTER TABLE auto_reply_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_auto_reply_rules ON auto_reply_rules
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);

-- ============================================================
-- 2. auto_reply_fires — tracks each rule firing for cooldown
-- ============================================================
CREATE TABLE IF NOT EXISTS auto_reply_fires (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  rule_id         UUID NOT NULL REFERENCES auto_reply_rules(id) ON DELETE CASCADE,
  contact_id      UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  fired_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_auto_reply_fires_rule_contact
  ON auto_reply_fires (rule_id, contact_id, fired_at DESC);

ALTER TABLE auto_reply_fires ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_auto_reply_fires ON auto_reply_fires
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);
