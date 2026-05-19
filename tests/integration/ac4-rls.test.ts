import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// AC4: Tenant A cannot read Tenant B's conversations/messages (RLS enforcement)
// MVP Plan §10 verification table: AC4
// Prerequisites: two seeded tenants, Postgres with RLS enabled, app_user role
//
// TODO (when #22 infra lands):
// - Spin up test DB with migrations applied
// - Seed tenant A and tenant B with conversations
// - Set GUC app.current_tenant = tenant_A_id and query conversations
// - Assert tenant B rows are invisible
// - Verify direct SQL as app_user (not superuser) cannot bypass via SET LOCAL

describe('AC4 — Row-Level Security (multi-tenant isolation)', () => {
  it.todo('tenant A session cannot read tenant B conversations via REST API');
  it.todo('tenant A session cannot read tenant B messages via REST API');
  it.todo('direct Postgres query as app_user with wrong tenant GUC returns 0 rows');
  it.todo('superuser can read all rows (bypass RLS) — baseline sanity check');
  it.todo('attempting SET ROLE to bypass RLS from app_user is denied');
});
