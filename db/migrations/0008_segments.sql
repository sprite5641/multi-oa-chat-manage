-- 0008_segments.sql
-- Phase 4: contact segments (auto-segmentation)
--   segments         — named segments with a rule definition (jsonb)
--   segment_contacts — membership materialised by the recompute worker

-- ============================================================
-- 1. segments
-- ============================================================
CREATE TABLE IF NOT EXISTS segments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  description     TEXT,
  -- definition: { logic: 'and'|'or', rules: [{ field, op, value }] }
  definition      JSONB NOT NULL DEFAULT '{"logic":"and","rules":[]}',
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  contact_count   BIGINT NOT NULL DEFAULT 0,
  created_by_user_id UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_segments_tenant_active
  ON segments (tenant_id, is_active);

ALTER TABLE segments ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_segments ON segments
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);

-- ============================================================
-- 2. segment_contacts — materialised membership
-- ============================================================
CREATE TABLE IF NOT EXISTS segment_contacts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  segment_id  UUID NOT NULL REFERENCES segments(id) ON DELETE CASCADE,
  contact_id  UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  added_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_segment_contacts_segment_contact
  ON segment_contacts (segment_id, contact_id);

CREATE INDEX idx_segment_contacts_tenant
  ON segment_contacts (tenant_id);

CREATE INDEX idx_segment_contacts_contact
  ON segment_contacts (contact_id);

ALTER TABLE segment_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_segment_contacts ON segment_contacts
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);
