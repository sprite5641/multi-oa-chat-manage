# Runbook: PDPA Data Breach — 72-Hour Response

**Severity:** P0 (regulatory; legal team must be notified immediately)
**On-call channel:** #incident-oncall + #legal
**Regulator:** Office of the Personal Data Protection Committee (PDPC), Thailand

> **CRITICAL:** The 72-hour PDPC notification clock starts from when the data controller (tenant) **becomes aware** of the breach — not when it is confirmed. Err on the side of starting the clock early.

---

## Hour 0–1: Detection and Initial Assessment

### Potential breach indicators

- Unauthorized access to `messages`, `contacts`, or `message_attachments` tables
- Audit log (`audit_events`) shows access from unknown `actor_user_id` or unusual `ip`
- R2 (Cloudflare) access logs show bulk downloads of attachment objects
- Employee reports accessing data outside their tenant scope
- External report (security researcher, affected user)

### Immediate actions

1. **Notify DPO / legal counsel immediately** — do not wait for confirmation.
2. **Do NOT delete any data** — preserve evidence. Do not run erasure jobs until legal clears.
3. Assign an incident commander and a scribe (separate people).
4. Start the 72-hour countdown: `T+0 = <YYYY-MM-DD HH:MM UTC>`

---

## Hour 1–4: Containment

### Revoke access if breach is from a compromised credential

```sql
-- Disable the compromised user account
UPDATE users SET password_hash = NULL WHERE id = '<user_id>';

-- Revoke their memberships
UPDATE memberships SET status = 'disabled' WHERE user_id = '<user_id>';
```

```bash
# Invalidate all active sessions (flush Redis session store)
redis-cli -h $REDIS_HOST FLUSHDB
# Note: this logs out ALL users — coordinate with support team
```

### If breach is from an API vulnerability

- Immediately deploy a hotfix or toggle a feature flag to disable the affected endpoint
- If not possible: take the API offline (set ECS desired count to 0) — LINE webhooks will buffer on LINE's side for ~1 hour

### Preserve forensic evidence

```bash
# Export audit logs for the breach window to S3 for preservation
psql $DATABASE_URL -c "\COPY (
  SELECT * FROM audit_events
  WHERE occurred_at BETWEEN '<breach_start>' AND now()
  ORDER BY occurred_at
) TO STDOUT CSV HEADER" | aws s3 cp - s3://oa-forensics/breach-<date>/audit_events.csv

# Export inbound_events access trail
psql $DATABASE_URL -c "\COPY (
  SELECT ie.id, ie.tenant_id, ie.received_at, ie.event_type
  FROM inbound_events ie
  WHERE ie.received_at BETWEEN '<breach_start>' AND now()
) TO STDOUT CSV HEADER" | aws s3 cp - s3://oa-forensics/breach-<date>/inbound_events.csv
```

### Attachment access trail (Cloudflare R2)

```bash
# R2 access logs (if enabled in Cloudflare)
# Download logs for the breach window from Cloudflare Logs → R2 Access Logs
# Filter by bucket: oa-chat-center-attachments
# Look for GET requests not matching known agent IP ranges
```

---

## Hour 4–24: Investigation

### Forensics checklist

- [ ] Identify which tenant(s) were affected
- [ ] Identify which data categories were exposed: names, phone numbers, LINE IDs, message content, attachments
- [ ] Estimate number of affected data subjects (contacts)
- [ ] Determine whether data was exfiltrated or only accessed
- [ ] Identify the attack vector (credential compromise, SQL injection, IDOR, insider)
- [ ] Review `audit_events` for all actions by the suspected actor:

```sql
SELECT actor_user_id, action, resource, ip, user_agent, occurred_at
FROM audit_events
WHERE occurred_at BETWEEN '<breach_start>' AND '<breach_end>'
  AND (actor_user_id = '<suspect_id>' OR ip = '<suspect_ip>')
ORDER BY occurred_at;
```

- [ ] Check RLS was enforced (cross-tenant access):

```sql
-- Verify no cross-tenant message access occurred
SELECT m.tenant_id, m.conversation_id, ae.actor_user_id
FROM audit_events ae
JOIN messages m ON ae.resource = 'message:' || m.id::text
WHERE ae.occurred_at BETWEEN '<breach_start>' AND '<breach_end>'
  AND m.tenant_id != (
    SELECT memberships.tenant_id FROM memberships
    WHERE memberships.user_id = ae.actor_user_id LIMIT 1
  );
```

---

## Hour 24–72: PDPC Notification

### PDPC Notification Requirements (PDPA Section 37)

The data controller (tenant) must notify PDPC within **72 hours** unless the breach is unlikely to result in risk to data subjects.

### Breach Report Template (Thai — ภาษาไทย)

```
แบบแจ้งเหตุการณ์ละเมิดข้อมูลส่วนบุคคล
ตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 มาตรา 37

1. ชื่อและที่อยู่ผู้ควบคุมข้อมูลส่วนบุคคล:
   [ชื่อบริษัท/องค์กร]

2. ลักษณะของการละเมิด:
   [อธิบายว่าเกิดอะไรขึ้น เช่น การเข้าถึงโดยไม่ได้รับอนุญาต / การรั่วไหลของข้อมูล]

3. ประเภทข้อมูลส่วนบุคคลที่ได้รับผลกระทบ:
   [เช่น ชื่อ, ข้อมูลการติดต่อ, เนื้อหาการสื่อสาร]

4. จำนวนผู้ที่ได้รับผลกระทบโดยประมาณ:
   [ระบุจำนวน]

5. ผลกระทบที่คาดว่าจะเกิดขึ้น:
   [ความเสี่ยงต่อสิทธิและเสรีภาพของเจ้าของข้อมูล]

6. มาตรการที่ได้ดำเนินการและแผนดำเนินการ:
   [ขั้นตอนที่ดำเนินการแล้ว และแผนป้องกันในอนาคต]

7. ชื่อและข้อมูลติดต่อ DPO:
   [ชื่อ DPO, อีเมล, เบอร์โทรศัพท์]

8. วันและเวลาที่เกิดเหตุการณ์ (UTC+7):
   [วันที่ เวลา]

9. วันและเวลาที่รับทราบเหตุการณ์ (UTC+7):
   [วันที่ เวลา]
```

Submit via: https://www.pdpc.or.th/Home/Content/แจ้งเหตุการณ์ละเมิดข้อมูล

### Affected User Communication Template (Thai)

```
เรียนผู้ใช้บริการ,

เราขอแจ้งให้ท่านทราบว่า ระบบของเราได้รับผลกระทบจากเหตุการณ์ด้านความปลอดภัย
ซึ่งอาจมีผลกระทบต่อข้อมูลส่วนบุคคลของท่าน

ข้อมูลที่อาจได้รับผลกระทบ: [ระบุประเภทข้อมูล]
ช่วงเวลาที่เกิดเหตุการณ์: [วันที่ - วันที่]

สิ่งที่เราดำเนินการแล้ว:
- [ขั้นตอน 1]
- [ขั้นตอน 2]

สิ่งที่ท่านควรดำเนินการ:
- เปลี่ยนรหัสผ่านของท่าน
- [คำแนะนำเพิ่มเติม]

หากมีข้อสงสัย กรุณาติดต่อ: [email] หรือโทร [เบอร์]

ขอแสดงความนับถือ,
[ชื่อบริษัท]
```

### English Version

```
Dear User,

We are writing to inform you of a security incident that may have affected your personal data.

Data potentially affected: [data types]
Incident period: [date range]

Actions we have taken:
- [step 1]
- [step 2]

Actions you should take:
- Change your password immediately
- [additional advice]

For questions: [email] or [phone]

Sincerely,
[Company Name]
```

---

## Post-Breach Checklist

- [ ] PDPC notification submitted within 72 hours
- [ ] Affected users notified within reasonable time
- [ ] Vulnerability patched and verified
- [ ] Penetration test scheduled (within 30 days)
- [ ] Security controls review completed
- [ ] DPA (Data Processing Agreement) reviewed with affected tenant
- [ ] Cyber insurance claim filed if applicable
- [ ] Internal post-mortem completed
- [ ] PDPC follow-up report submitted (if required)

---

## Forensics Audit Log Queries

```sql
-- All actions on a specific contact's data
SELECT ae.action, ae.resource, ae.actor_user_id, ae.ip, ae.occurred_at
FROM audit_events ae
WHERE ae.resource LIKE 'contact:<contact_id>%'
   OR ae.resource LIKE 'message:%'
    AND ae.tenant_id = '<tenant_id>'
ORDER BY ae.occurred_at;

-- All data exports or bulk reads in the breach window
SELECT * FROM audit_events
WHERE action IN ('contact.export', 'messages.list', 'attachment.download')
  AND occurred_at BETWEEN '<start>' AND '<end>';

-- Unusual access patterns (high volume from single user)
SELECT actor_user_id, COUNT(*) as actions, MIN(occurred_at), MAX(occurred_at)
FROM audit_events
WHERE occurred_at BETWEEN '<start>' AND '<end>'
GROUP BY actor_user_id
HAVING COUNT(*) > 100
ORDER BY actions DESC;
```
