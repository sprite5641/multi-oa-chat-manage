# Phase 1 Complete — Backend Core Handoff

**Commit range**: c732198..0026117
**Tasks**: #1 (scaffold), #2 (DB), #3 (API skeleton), #4 (AuthModule), #5 (TenantsModule)

---

## What landed

### AuthModule (apps/api/src/auth/)
- Email/password signup + login with Argon2id (memoryCost=65536, timeCost=3, parallelism=1)
- @fastify/secure-session cookie sessions (not JWT) — `req.session.set('user', sessionUser)`
- Google OAuth2 via passport-google-oauth20 (callback redirects to /inbox)
- TOTP 2FA via otplib (setup/verify/disable)
- Invitation acceptance via SHA-256 token hash stored in `invitations.token_hash`
- SessionGuard registered as APP_GUARD globally — all routes require auth by default
- Public routes use `@SetMetadata(IS_PUBLIC_KEY, true)` decorator (signup, login, google, health)

### TenantsModule (apps/api/src/tenants/)
- CRUD: create (slug unique), findById, update (explicit patch object — required for exactOptionalPropertyTypes)
- Memberships: listMembers, removeMember (soft-disable), updateMemberRole — owner/admin only
- Invite: randomBytes(32) token → SHA-256 hex hash stored; raw token returned to caller
- TenantContextMiddleware: sets `SET app.current_tenant = ${tenantId}` at connection level

### RLS pattern
- DB superuser is `oa_chat` (BYPASSRLS) — used for migrations and seeding
- App-level role is `app_user` (NOLOGIN, subject to RLS)
- To enforce RLS in transactions: `SET LOCAL ROLE app_user` THEN `SET LOCAL app.current_tenant = '<uuid>'`
- Omitting SET ROLE means superuser bypasses all policies silently — tests pass but RLS is not tested

### Infrastructure gotchas

**Local Postgres shadows Docker on localhost:5432**
macOS Homebrew Postgres 17 binds `localhost:5432`. Docker binds `0.0.0.0:5432`.
`localhost` resolves to the local instance. Use host LAN IP (`192.168.1.3`) to reach Docker.
CI/CD won't have this issue — only local dev with both running simultaneously.

**pino-pretty transport**
Only load in `NODE_ENV === 'development'`. Loading in `test` causes "unable to determine transport target" error because pino-pretty is a dev dependency not available in test worker threads.

**@fastify/secure-session salt**
Salt must be exactly 16 bytes (`sodium.crypto_pwhash_SALTBYTES = 16`). Strings shorter/longer throw at startup.

**SET LOCAL syntax**
`SET LOCAL app.current_tenant = $1` fails — Postgres SET does not accept bind parameters.
Use `sql.raw(\`SET LOCAL app.current_tenant = '${uuid}'\`)` (UUID is safe since it comes from DB insert return, not user input).

**GoogleStrategy instantiation**
passport-oauth2 throws if clientID is empty string (even `''`). Always pass non-empty values in tests via env vars: `GOOGLE_CLIENT_ID=test-client-id`.

---

## For Phase 2/3 workers

- `app_user` role has SELECT/INSERT/UPDATE/DELETE on all public tables via DEFAULT PRIVILEGES
- New tables added after migration must run `GRANT ... ON TABLE ... TO app_user` explicitly (DEFAULT PRIVILEGES covers future tables created by the same role/schema owner)
- TenantContextMiddleware is applied in TenantsModule but Phase 2 modules (Channels, Conversations, etc.) should apply it too via `consumer.apply(TenantContextMiddleware).forRoutes(...)`
- Session user shape: `{ id, email, displayName, totpEnabled }` — defined in `@oa-chat-center/shared-types`
