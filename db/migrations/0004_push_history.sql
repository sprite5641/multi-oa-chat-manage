-- 0004_push_history.sql
-- Per-channel monthly push quota history table

CREATE TABLE IF NOT EXISTS channel_push_history (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id   UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  year_month   CHAR(7) NOT NULL,   -- format: YYYY-MM
  count        BIGINT NOT NULL DEFAULT 0,
  archived_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (channel_id, year_month)
);

CREATE INDEX idx_push_history_channel ON channel_push_history(channel_id, year_month DESC);
CREATE INDEX idx_push_history_tenant  ON channel_push_history(tenant_id, year_month DESC);

-- Enable RLS to match other tenant-scoped tables
ALTER TABLE channel_push_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_push_history ON channel_push_history
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);
