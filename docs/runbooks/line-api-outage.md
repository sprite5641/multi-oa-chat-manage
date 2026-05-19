# Runbook: LINE API Outage

**Severity:** P2 (inbound still works; outbound delivery degraded)
**On-call channel:** #incident-oncall

---

## Symptoms

- Prometheus alert: `rate(line_api_call_total{result="error"}[5m]) / rate(line_api_call_total[5m]) > 0.1`
- `outbound.line.send` BullMQ queue depth rising
- Messages stuck in `status=sending` or failing to `status=failed`
- LINE Status Page (https://status.line-biz.com) shows incident

## Detection

```promql
# Error rate > 10% on LINE API calls
rate(line_api_call_total{result="error"}[5m])
  / rate(line_api_call_total[5m]) > 0.1

# Outbound queue backing up
bullmq_queue_size{queue="outbound.line.send"} > 100
```

Check `line_api_duration_seconds` histogram — p99 spike indicates throttling or gateway timeout, not full outage.

---

## Impact Assessment

| Scenario | Impact |
|---|---|
| LINE Push API down | Outbound messages queue up in BullMQ (`outbound.line.send`); delivered on recovery. Inbound still works (webhooks independent). |
| LINE Webhook delivery stopped | No new inbound events — `inbound_events` table stops receiving rows. Nothing to do except wait. |
| LINE token minting (v2.1) down | All API calls fail (push, reply, profile fetch). `line-sdk-wrapper` retries with backoff. |
| Partial (specific op down) | Only affected message types fail; text may still work while media fails. |

---

## Mitigation Steps

### Immediate

1. Confirm it is LINE-side:
   - Check https://status.line-biz.com
   - Check `line_api_call_total{op="pushMessage", result="error"}` vs `result="success"`
   - Try a test push via curl with a known-good access token:
     ```bash
     curl -X POST https://api.line.me/v2/bot/message/push \
       -H "Authorization: Bearer $LINE_TEST_TOKEN" \
       -H "Content-Type: application/json" \
       -d '{"to":"<your_line_id>","messages":[{"type":"text","text":"ping"}]}'
     ```

2. **Do NOT retry aggressively** — BullMQ is already configured with exponential backoff (1s, 2s, 4s, 8s, 16s × 5 attempts). Let it handle retries automatically.

3. If LINE is returning `429 Too Many Requests`:
   - Check `Retry-After` header — `line-sdk-wrapper` respects this automatically
   - Temporarily reduce `OutboundProcessor` concurrency in BullMQ config if rate limit is channel-wide:
     ```bash
     # Hot config via Redis (BullMQ limiter)
     redis-cli SET bullmq:limiter:outbound.line.send:max 5
     ```

4. If LINE is returning persistent 5xx:
   - Pause the outbound queue to prevent wasted retries exhausting job attempts:
     ```bash
     # Via BullMQ dashboard (if deployed) or admin API
     curl -X POST http://localhost:3001/api/v1/admin/queues/outbound.line.send/pause \
       -H "Cookie: $ADMIN_SESSION"
     ```
   - Set expected timeline based on LINE status page ETA.

---

## Customer Communications

### Thai (ลูกค้า / ผู้ใช้งาน)

> **แจ้งเตือน:** ขณะนี้ระบบ LINE กำลังประสบปัญหาทางเทคนิค ส่งผลให้การส่งข้อความอาจล่าช้า ข้อความทั้งหมดจะถูกบันทึกไว้และจัดส่งโดยอัตโนมัติเมื่อระบบกลับมาปกติ ขออภัยในความไม่สะดวก

### English (Agents / Tenant Admin)

> **Notice:** LINE's messaging API is currently experiencing issues. Outbound messages are queued and will be delivered automatically once LINE recovers. Inbound messages continue to be received normally. We are monitoring the situation.

Post to tenant status channel and update status page at `status.<your-domain>.com`.

---

## Queued Message Backlog Handling

When LINE recovers:

1. **Resume the outbound queue** if it was paused:
   ```bash
   curl -X POST http://localhost:3001/api/v1/admin/queues/outbound.line.send/resume \
     -H "Cookie: $ADMIN_SESSION"
   ```

2. BullMQ will drain the backlog automatically. Monitor drain rate:
   ```promql
   rate(bullmq_job_completed_total{queue="outbound.line.send"}[1m])
   ```

3. Check for jobs that exhausted all retries (moved to failed):
   ```bash
   redis-cli LLEN bull:outbound.line.send:failed
   ```
   If any, check the failure reason — if it was a transient LINE error during the outage window, retry them:
   ```bash
   # Via admin API or BullMQ dashboard — retry all failed jobs
   curl -X POST http://localhost:3001/api/v1/admin/queues/outbound.line.send/retry-failed \
     -H "Cookie: $ADMIN_SESSION"
   ```

4. Verify `messages` table — any rows stuck in `status=sending` that need manual reset:
   ```sql
   UPDATE messages
   SET status = 'queued', failure_reason = NULL
   WHERE status = 'sending'
     AND sent_at IS NULL
     AND created_at < now() - interval '10 minutes';
   ```

---

## Replay-on-Recovery Semantics

- Inbound messages are idempotent: LINE retries delivery of webhooks for ~1 hour. If our webhook endpoint was up during the LINE outage, all events were received and stored in `inbound_events`. No replay needed.
- Outbound messages: BullMQ's `jobId = messageId` ensures each message is enqueued exactly once. LINE Push API is idempotent for our usage because each call uses a fresh message (no dedup key on LINE side) — agents may see a duplicate delivered if a retry succeeded after a previous attempt that LINE accepted but we didn't get the 200 for. This edge case is logged as `line_api_duplicate_send_total` metric.

---

## Post-Mortem Template

```
## Incident: LINE API Outage — <DATE>

### Timeline (UTC)
- HH:MM — Error rate alert fired
- HH:MM — Confirmed LINE-side issue
- HH:MM — Customer comms sent
- HH:MM — LINE recovered
- HH:MM — Backlog drained
- HH:MM — Incident closed

### Root Cause (LINE's explanation)

### Messages Impacted
- Delayed: N (all delivered)
- Permanently failed (exhausted retries): N
- Duplicates sent: N

### Action Items
| Action | Owner | Due |
|---|---|---|
```
