# Runbook: Tenant Onboarding

**When:** A new tenant (company) is being set up on the platform.
**Who:** Platform admin + tenant's technical contact.
**Time required:** ~30 minutes.

---

## Prerequisites

Before starting:
- [ ] Tenant has a LINE Official Account (OA) set up in LINE Developers Console
- [ ] Tenant has agreed to terms of service and signed DPA
- [ ] Platform admin has access to the admin panel
- [ ] Tenant's designated LINE OA admin has Messaging API enabled on their channel

---

## Step 1: Create Tenant Record

Via admin panel or direct DB (admin API preferred):

```bash
curl -X POST http://localhost:3001/api/v1/admin/tenants \
  -H "Cookie: $ADMIN_SESSION" \
  -H "Content-Type: application/json" \
  -d '{
    "slug": "acme-co",
    "name": "ACME Co., Ltd.",
    "plan": "starter",
    "region": "th"
  }'
# Returns: { "id": "<tenant_uuid>", ... }
export TENANT_ID="<tenant_uuid>"
```

Verify in DB:
```sql
SELECT id, slug, name, plan, status FROM tenants WHERE slug = 'acme-co';
```

---

## Step 2: Create Owner Account

```bash
curl -X POST http://localhost:3001/api/v1/admin/tenants/$TENANT_ID/members \
  -H "Cookie: $ADMIN_SESSION" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@acme.co.th",
    "displayName": "ACME Admin",
    "role": "owner",
    "sendInvite": true
  }'
```

The invite email will contain a one-time setup link. Tenant owner must click it within 24 hours to set their password.

---

## Step 3: Connect LINE Channel

Have the tenant owner log into the platform. Alternatively, do this with them on a screen share.

### 3a. In LINE Developers Console (tenant does this)

1. Go to https://developers.line.biz → their provider → their Messaging API channel
2. **Channel settings** → note down:
   - **Channel ID** (numeric, e.g., `1234567890`)
   - **Channel Secret** (32-char hex)
3. **Webhook settings** → enable "Use webhook"
4. Leave the Webhook URL blank for now (we'll set it in step 3c)

### 3b. In OA Chat Center — Connect Channel

```bash
curl -X POST http://localhost:3001/api/v1/channels \
  -H "Cookie: $TENANT_OWNER_SESSION" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "line",
    "lineChannelId": "1234567890",
    "channelSecret": "<32-char-secret>",
    "displayName": "ACME Official Account"
  }'
# Returns: { "id": "<channel_uuid>", "webhookHash": "<opaque_slug>", ... }
export WEBHOOK_HASH="<opaque_slug>"
```

### 3c. Set Webhook URL in LINE Console

The webhook URL is:
```
https://api.<your-domain>.com/webhooks/line/<WEBHOOK_HASH>
```

Paste this into LINE Developers Console → Webhook URL → Save → **Verify** (LINE will send a test event).

Expected: LINE console shows "Verify succeeded."

If verification fails:
- Check that the API pod is reachable from the internet
- Check Cloudflare WAF isn't blocking LINE's verification IP
- Check `inbound_events` for a row with `event_type = 'verify'` to confirm the request arrived

---

## Step 4: Send a Test Message

From a personal LINE account (or the tenant's test account), send a message to the LINE OA.

Verify it appears:
```sql
-- Should see a new row within 2 seconds
SELECT id, event_type, received_at, processed_at FROM inbound_events
WHERE channel_id = '<channel_uuid>'
ORDER BY received_at DESC LIMIT 5;

-- Should see a new contact
SELECT id, display_name, line_user_id FROM contacts
WHERE channel_id = '<channel_uuid>'
ORDER BY created_at DESC LIMIT 5;

-- Should see a new conversation
SELECT id, status, last_message_at FROM conversations
WHERE channel_id = '<channel_uuid>'
ORDER BY created_at DESC LIMIT 5;
```

The agent inbox (`/inbox`) should show the new conversation in real-time.

---

## Step 5: Agent Invitation

Invite the tenant's agents:

```bash
# For each agent:
curl -X POST http://localhost:3001/api/v1/memberships \
  -H "Cookie: $TENANT_OWNER_SESSION" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "agent1@acme.co.th",
    "displayName": "Agent 1",
    "role": "agent"
  }'
```

Agents receive an invite email, click the link, set a password, and can log in.

---

## Step 6: Smoke Test Flow

Run through the full end-to-end flow before handing off:

- [ ] Send inbound message from LINE → appears in inbox < 2 seconds
- [ ] Agent replies from inbox → appears in user's LINE app < 5 seconds
- [ ] Push-quota counter increments in channel settings
- [ ] Conversation can be assigned, snoozed, resolved
- [ ] Presence dot shows agent as online
- [ ] Agent can log out and back in

---

## Step 7: Handoff

Provide the tenant with:

1. Login URL: `https://app.<your-domain>.com`
2. Owner credentials (or confirm they set their password via invite)
3. Agent invitation links (or confirm they're sent)
4. Support contact: `support@<your-domain>.com`
5. Brief orientation (15-min screen share recommended)

Mark tenant as `active` in the platform:
```sql
UPDATE tenants SET status = 'active' WHERE id = '<tenant_uuid>';
```

---

## Troubleshooting

| Problem | Check |
|---|---|
| Webhook verification fails | Cloudflare WAF, API pod health, `webhook_hash` in URL |
| Messages not appearing in inbox | `inbound_events.processed_at`, IngestProcessor logs, Redis queue |
| Agent can't log in | Membership status, invite expiry (24h), password reset |
| Real-time not working | Socket.IO connection, Redis pub/sub, browser console |
