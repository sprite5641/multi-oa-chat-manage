-- 0009_line_groups.sql
-- Phase 5: LINE OA group/room conversation support
--   line_groups          — group/room metadata per channel
--   conversations ALTER  — add source_type + group_id (nullable contact_id for group convs)
--   messages ALTER       — add sender_line_user_id for group message attribution

-- ============================================================
-- 1. line_groups — group or room the OA is a member of
-- ============================================================
CREATE TABLE IF NOT EXISTS line_groups (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel_id      UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  line_group_id   TEXT NOT NULL,          -- Cx… (group) or Rx… (room) from LINE source
  source_type     TEXT NOT NULL DEFAULT 'group'
                  CHECK (source_type IN ('group', 'room')),
  name            TEXT,                   -- populated if LINE returns group summary
  picture_url     TEXT,
  member_count    INT,
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT line_groups_channel_line_group_uniq UNIQUE (channel_id, line_group_id)
);

CREATE INDEX idx_line_groups_tenant   ON line_groups (tenant_id);
CREATE INDEX idx_line_groups_channel  ON line_groups (channel_id);

ALTER TABLE line_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_line_groups ON line_groups
  FOR ALL
  USING  (tenant_id = current_setting('app.current_tenant', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant', true)::uuid);

-- ============================================================
-- 2. conversations — add source_type + group_id columns
--    contact_id becomes nullable (NULL for group/room convs)
-- ============================================================

-- 2a. Allow contact_id to be NULL (group conversations have no single contact)
ALTER TABLE conversations
  ALTER COLUMN contact_id DROP NOT NULL;

-- 2b. Add source_type: 'user' (default, backward-compat) | 'group' | 'room'
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'user'
  CHECK (source_type IN ('user', 'group', 'room'));

-- 2c. Add group_id FK (NULL for 1:1 user conversations)
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES line_groups(id) ON DELETE SET NULL;

-- 2d. XOR constraint: exactly one of (contact_id, group_id) must be set
--     Existing rows have source_type='user' with contact_id set and group_id NULL — passes.
ALTER TABLE conversations
  ADD CONSTRAINT conv_source_xor CHECK (
    (source_type = 'user'  AND contact_id IS NOT NULL AND group_id IS NULL) OR
    (source_type IN ('group', 'room') AND group_id IS NOT NULL AND contact_id IS NULL)
  );

-- 2e. Index for group conversation lookups
CREATE INDEX idx_conv_group ON conversations (group_id, status)
  WHERE group_id IS NOT NULL;

-- ============================================================
-- 3. messages — add sender_line_user_id for group attribution
--    (who in the group sent this message)
-- ============================================================
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS sender_line_user_id TEXT;

-- Backfill existing inbound messages from contacts table
-- Single UPDATE — no loop needed
UPDATE messages m
SET    sender_line_user_id = c.line_user_id
FROM   conversations conv
JOIN   contacts c ON c.id = conv.contact_id
WHERE  m.conversation_id = conv.id
  AND  m.direction = 'inbound'
  AND  m.sender_type = 'contact'
  AND  conv.contact_id IS NOT NULL
  AND  m.sender_line_user_id IS NULL;

-- ============================================================
-- DOWN (rollback) — kept as a comment for reference
-- ============================================================
-- ALTER TABLE messages DROP COLUMN IF EXISTS sender_line_user_id;
-- ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conv_source_xor;
-- DROP INDEX IF EXISTS idx_conv_group;
-- ALTER TABLE conversations DROP COLUMN IF EXISTS group_id;
-- ALTER TABLE conversations DROP COLUMN IF EXISTS source_type;
-- ALTER TABLE conversations ALTER COLUMN contact_id SET NOT NULL;
-- DROP POLICY IF EXISTS tenant_isolation_line_groups ON line_groups;
-- DROP TABLE IF EXISTS line_groups;
