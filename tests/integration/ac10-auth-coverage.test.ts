import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// AC10: Auth coverage — all protected routes require session; TOTP enforced when enabled
// MVP Plan §10 verification table: AC10
// Prerequisites: running API + Postgres
//
// TODO (when #22 land):
// - Enumerate all routes via reflection or a route listing endpoint
// - Assert each non-@Public() route returns 401 without session cookie
// - Assert each tenant-scoped route returns 403 without active tenant in session
// - Test TOTP: enable TOTP for user, login without OTP → 403; login with valid OTP → 200
// - Test Google OIDC callback sets session correctly
// - Test session expiry: use expired session cookie → 401

describe('AC10 — Authentication and authorization coverage', () => {
  it.todo('unauthenticated request to /api/v1/conversations returns 401');
  it.todo('unauthenticated request to /api/v1/channels returns 401');
  it.todo('unauthenticated request to /api/v1/attachments/:id/signed-url returns 401');
  it.todo('session without activeTenantId returns 403 on tenant-guarded routes');
  it.todo('TOTP enabled: login without OTP code returns 403');
  it.todo('TOTP enabled: login with valid TOTP code returns 200 + session');
  it.todo('expired session cookie returns 401 on protected routes');
  it.todo('/webhooks/line/:hash is public (always 200, never 401)');
  it.todo('/health is public (always 200)');
});
