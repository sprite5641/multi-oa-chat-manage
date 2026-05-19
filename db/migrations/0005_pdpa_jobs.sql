-- pdpa_jobs: tracks tenant data-export and per-contact erasure jobs
CREATE TABLE pdpa_jobs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('export', 'erasure')),
  status      TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'ready', 'failed')),
  metadata    JSONB NOT NULL DEFAULT '{}',
  download_url TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX idx_pdpa_jobs_tenant_kind_status ON pdpa_jobs (tenant_id, kind, status);

-- RLS: tenants see only their own jobs
ALTER TABLE pdpa_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY pdpa_jobs_tenant_isolation ON pdpa_jobs
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);
