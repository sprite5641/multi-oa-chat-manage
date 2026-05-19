-- dev.sql — minimal local development seed
-- Run AFTER migrations with: psql $DATABASE_URL -f db/seed/dev.sql

-- Seed tenant
INSERT INTO tenants (id, slug, name, plan, status)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'dev-tenant',
  'Dev Tenant',
  'pro',
  'active'
) ON CONFLICT (slug) DO NOTHING;

-- Seed owner user (password: 'password' hashed with argon2id — replace before real use)
INSERT INTO users (id, email, display_name, password_hash)
VALUES (
  '00000000-0000-0000-0000-000000000002',
  'owner@dev.local',
  'Dev Owner',
  '$argon2id$v=19$m=65536,t=3,p=4$placeholder$placeholder'
) ON CONFLICT (email) DO NOTHING;

-- Seed membership (owner role)
INSERT INTO memberships (tenant_id, user_id, role, status)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  'owner',
  'active'
) ON CONFLICT (tenant_id, user_id) DO NOTHING;
