# Runbook: Redis Outage

**Severity:** P1 (real-time delivery and job processing degraded)
**On-call channel:** #incident-oncall

---

## Symptoms

- Prometheus alert fires: `redis_up == 0` for > 1 minute
- `bullmq_queue_wait_duration_seconds` rises sharply (jobs not dequeuing)
- Socket.IO connections fail to join rooms (pub/sub broken)
- Agents see "reconnecting…" banner in the UI (realtime store `connected = false`)
- `/readyz` returns 503 (health check includes Redis ping)

## Detection

```promql
# Alert rule (already configured in infra/grafana/alerts.yaml)
redis_up == 0
rate(bullmq_job_failed_total[5m]) > 5
```

Check ElastiCache console → `oa-chat-center-redis` → Events tab for failover or OOM events.

---

## Impact Assessment

| Component | Impact during outage |
|---|---|
| Webhook ingest | LINE returns 200; events are inserted into `inbound_events` table via Postgres — **no data loss**. BullMQ jobs cannot be enqueued but raw events survive. |
| Outbound messages | Queued in `messages` table with `status=queued`; OutboundProcessor cannot pick up — **delayed, not lost**. |
| Socket.IO realtime | New connections fail room join; existing connections lose pub/sub — agents must refresh manually. |
| Session auth | Sessions stored in Redis via `@fastify/secure-session` — **existing sessions invalid**. Agents are logged out. |
| Presence/typing | Lost for duration of outage — cosmetic only. |

---

## Mitigation Steps

### Immediate (< 5 min)

1. Verify it is Redis and not a network partition:
   ```bash
   aws elasticache describe-cache-clusters --show-node-info \
     --cache-cluster-id oa-chat-center-redis
   ```
2. Check if ElastiCache Multi-AZ auto-failover is in progress (usually completes in 1-2 min). If so, **wait** — do not take further action until failover completes.
3. If ElastiCache shows `available` but API pods cannot connect, check security group rules and VPC routing.
4. Notify agents via status page / Slack: "Real-time features temporarily unavailable. Messages are being saved and will be delivered on recovery."

### If failover does NOT auto-complete within 5 min

5. Manually initiate failover:
   ```bash
   aws elasticache test-failover \
     --replication-group-id oa-chat-center-redis \
     --node-group-id 0001
   ```
6. Monitor CloudWatch → `ReplicationLag` metric on the replica.

### If Redis is unrecoverable (e.g., OOM, data corruption)

7. Flush and restart (data is ephemeral by design — all durable state is in Postgres):
   ```bash
   aws elasticache modify-cache-cluster \
     --cache-cluster-id oa-chat-center-redis \
     --apply-immediately
   # or in extremis, delete and recreate from Terraform:
   terraform apply -target=aws_elasticache_replication_group.redis
   ```

---

## Recovery Procedure

Once Redis is back (`redis_up == 1`):

1. **BullMQ replay** — jobs that could not be enqueued need to be replayed from `inbound_events`:
   ```sql
   -- Find unprocessed events that arrived during the outage window
   SELECT id FROM inbound_events
   WHERE processed_at IS NULL
     AND received_at BETWEEN '<outage_start>' AND '<outage_end>'
   ORDER BY received_at;
   ```
   Then re-enqueue via the admin script:
   ```bash
   pnpm --filter @oa/api run replay-inbound-events --since <outage_start>
   ```

2. **Session recovery** — agents will need to log in again (sessions lost). This is expected. Notify agents.

3. **Outbound message retry** — OutboundProcessor will automatically pick up `status=queued` messages when BullMQ reconnects. Verify:
   ```promql
   bullmq_job_completed_total{queue="outbound.line.send"}
   ```

4. **Verify Socket.IO reconnect** — agents should see the reconnecting banner resolve within 30s of Redis recovery (Socket.IO Redis adapter reconnects automatically).

5. Close the incident only after:
   - `/healthz` and `/readyz` return 200
   - `bullmq_queue_size{queue="ingest.webhook.line"}` returns to near-zero
   - At least 5 end-to-end messages flow successfully (inbound + outbound)

---

## Post-Mortem Template

```
## Incident: Redis Outage — <DATE>

### Timeline (UTC)
- HH:MM — Alert fired
- HH:MM — On-call acknowledged
- HH:MM — Root cause identified
- HH:MM — Mitigation applied
- HH:MM — Recovery confirmed

### Root Cause
<one paragraph>

### Impact
- Duration: X minutes
- Agents affected: N
- Messages delayed: N (all delivered post-recovery)
- Messages lost: 0 (expected — Postgres durable)

### Contributing Factors

### Action Items
| Action | Owner | Due |
|---|---|---|

### What went well

### What to improve
```
