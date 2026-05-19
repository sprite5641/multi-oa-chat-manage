# Runbook: Tenant Offboarding

**When:** A tenant is leaving the platform, or their account is being deleted.
**Who:** Platform admin + (optionally) tenant's designated contact.
**PDPA obligation:** All personal data must be erased or returned within a reasonable time per the DPA.

---

## Overview: 30-Day Soft-Delete Pipeline

```
Day 0: offboard request
  → tenant.status = 'pending_deletion'
  → LINE channel disconnected
  → agents disabled (cannot log in)
  → 30-day countdown starts

Day 1–29: data export window
  → export job triggered (NDJSON + attachments → R2 presigned ZIP)
  → export link emailed to tenant owner
  → tenant can download their data

Day 30: hard deletion
  → pdpa.erasure job triggered for all contacts
  → all messages, attachments (R2 objects), contact data deleted
  → tenant record soft-deleted (slug reserved to prevent re-registration)
  → KMS DEK destroyed (cryptographic erasure — data unrecoverable even if backups restored)
  → audit_events retained for 7 years (PDPA compliance record)
```

---

## Step 1: Initiate Offboarding

```bash
curl -X POST http://localhost:3001/api/v1/admin/tenants/$TENANT_ID/offboard \
  -H "Cookie: $ADMIN_SESSION" \
  -H "Content-Type: application/json" \
  -d '{
    "reason": "customer_request",
    "requestedBy": "admin@our-platform.com",
    "confirmedByTenant": true
  }'
```

This will:
1. Set `tenants.status = 'pending_deletion'`
2. Disable all memberships (`memberships.status = 'disabled'`) — agents are immediately logged out
3. Set `channels.status = 'suspended'` — no new webhooks accepted
4. Schedule the data export job and hard-delete job in BullMQ

Confirm:
```sql
SELECT status FROM tenants WHERE id = '<tenant_uuid>';
-- Expected: pending_deletion

SELECT status FROM memberships WHERE tenant_id = '<tenant_uuid>';
-- Expected: all disabled

SELECT status FROM channels WHERE tenant_id = '<tenant_uuid>';
-- Expected: all suspended
```

---

## Step 2: Disconnect LINE Channel

In LINE Developers Console (have the tenant do this, or if they have consented, do it for them):

1. Go to the Messaging API channel settings
2. **Webhook URL** → clear the URL or replace with a no-op endpoint
3. This prevents LINE from sending further webhooks to our platform

---

## Step 3: Data Export Job

The export job is triggered automatically on offboard, but can also be triggered manually:

```bash
curl -X POST http://localhost:3001/api/v1/admin/tenants/$TENANT_ID/export \
  -H "Cookie: $ADMIN_SESSION"
```

The `pdpa.export` BullMQ job (`concurrency: 1` per tenant) will:
1. Dump all `contacts`, `conversations`, `messages`, `message_attachments` for the tenant to NDJSON files
2. Create presigned R2 URLs for each attachment object
3. Bundle into a ZIP and upload to `r2://oa-exports/<tenant_id>/<timestamp>.zip`
4. Email the presigned download link to the tenant owner (link expires in 7 days)

Monitor export progress:
```bash
redis-cli LLEN bull:pdpa.export:active
# Check BullMQ dashboard or logs for job completion
```

Verify export complete:
```sql
SELECT metadata->>'exportedAt' FROM tenants WHERE id = '<tenant_uuid>';
```

---

## Step 4: Hard Deletion (Day 30)

> **WARNING:** This is irreversible. Verify the export was successfully delivered before proceeding.

The hard-delete is scheduled automatically. To trigger manually (e.g., tenant requests earlier deletion):

```bash
curl -X POST http://localhost:3001/api/v1/admin/tenants/$TENANT_ID/erase \
  -H "Cookie: $ADMIN_SESSION" \
  -H "Content-Type: application/json" \
  -d '{"confirmedIrreversible": true}'
```

This triggers the `pdpa.erasure` job for **every contact** in the tenant sequentially:

### What the erasure job does (per contact)

1. Delete all `messages` rows for this contact's conversations
2. Delete all `message_attachments` rows (metadata)
3. Delete R2 objects (actual files):
   ```bash
   aws s3 rm s3://oa-chat-center-attachments/tenants/<tenant_id>/ --recursive
   ```
4. Delete `conversations` for this contact
5. Nullify contact PII (`display_name`, `picture_url`, `status_message`, `language`, `metadata`):
   ```sql
   UPDATE contacts SET
     display_name = '[erased]',
     picture_url = NULL,
     status_message = NULL,
     language = NULL,
     metadata = '{}'
   WHERE id = '<contact_id>';
   ```
6. Record erasure in `audit_events`:
   ```sql
   INSERT INTO audit_events (tenant_id, actor_kind, action, resource, metadata)
   VALUES ('<tenant_id>', 'system', 'contact.erased', 'contact:<contact_id>',
           '{"reason": "tenant_offboarding", "requestedAt": "<iso_timestamp>"}');
   ```

### After all contacts erased

```sql
-- Soft-delete the tenant (preserve slug)
UPDATE tenants SET
  status = 'deleted',
  name = '[deleted]',
  updated_at = now()
WHERE id = '<tenant_uuid>';

-- Revoke KMS DEK (cryptographic erasure)
-- Even if DB backups are restored, data encrypted with this key is unrecoverable
aws kms schedule-key-deletion \
  --key-id $(psql $DATABASE_URL -t -c "SELECT kms_dek_id FROM tenants WHERE id='<tenant_uuid>'") \
  --pending-window-in-days 7
```

---

## Verification Checklist

After hard deletion:

- [ ] `messages` count for tenant = 0
  ```sql
  SELECT COUNT(*) FROM messages WHERE tenant_id = '<tenant_uuid>';
  ```
- [ ] `contacts` PII nullified
  ```sql
  SELECT display_name FROM contacts WHERE tenant_id = '<tenant_uuid>' LIMIT 5;
  -- Expected: '[erased]'
  ```
- [ ] R2 objects deleted
  ```bash
  aws s3 ls s3://oa-chat-center-attachments/tenants/<tenant_uuid>/
  # Expected: no output (empty)
  ```
- [ ] `audit_events` has erasure records
  ```sql
  SELECT COUNT(*) FROM audit_events
  WHERE tenant_id = '<tenant_uuid>' AND action = 'contact.erased';
  ```
- [ ] KMS key scheduled for deletion
- [ ] `tenants.status = 'deleted'`
- [ ] No active memberships (login impossible)

---

## Edge Cases

| Situation | Handling |
|---|---|
| Tenant requests data deletion before 30 days | Trigger erasure immediately after export confirmed delivered |
| Export download link expired | Re-trigger export job; new link issued |
| Tenant has active conversations during offboard | Conversations are suspended; final state exported |
| Tenant cancels offboard within 30 days | Set `status = 'active'`, re-enable memberships and channels via admin API |
| Disputed erasure (legal hold) | Do NOT run erasure job; notify legal; document in `audit_events` |

---

## PDPA Compliance Record

Retain in `audit_events` (never erased, 7-year retention per Thai accounting/legal requirements):
- `tenant.offboard_initiated`
- `tenant.export_completed`
- `contact.erased` (one per contact)
- `tenant.kms_dek_destroyed`
- `tenant.deleted`

These records use `tenant_id` and UUIDs — no PII — so they satisfy PDPA record-keeping without retaining personal data.
