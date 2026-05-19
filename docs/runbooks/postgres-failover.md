# Runbook: Postgres Failover

**Severity:** P1 (all write operations fail; read operations may succeed on replica)
**On-call channel:** #incident-oncall

---

## Symptoms

- Prometheus alert: `pg_up == 0` on primary
- NestJS logs: `connection refused` or `ECONNREFUSED` from Drizzle/pg pool
- `/readyz` returns 503
- BullMQ jobs failing with DB errors (`IngestProcessor`, `OutboundProcessor`)
- Agents cannot load conversations (all API calls return 500)

## Detection

```promql
pg_up{role="primary"} == 0
rate(http_request_duration_seconds_count{status=~"5.."}[2m]) > 10
```

Check RDS console → `oa-chat-center-pg` → Events for `Multi-AZ failover` or `instance failure`.

---

## RPO / RTO Estimates

| Metric | Value |
|---|---|
| RPO (data loss) | < 1 second (Multi-AZ synchronous replication) |
| RTO (auto-failover) | 60–120 seconds (RDS Multi-AZ promotion) |
| RTO (manual failover) | 5–10 minutes |
| Connection drain | PgBouncer reconnects automatically post-DNS update |

---

## Impact Assessment

| Component | Impact |
|---|---|
| Webhook ingest | LINE receives 200 (fast ack); but `inbound_events` insert fails → event lost for that request window. BullMQ job not enqueued. **Risk: gap in inbound_events during failover window.** |
| Outbound messages | Cannot be inserted or updated. |
| Auth / sessions | Login fails (users table unreachable). Existing sessions (Redis) still valid. |
| LINE webhooks | LINE will retry within 1 minute — if failover completes < 1 min, retries succeed. |

---

## Mitigation Steps

### Immediate (< 2 min)

1. Check if RDS Multi-AZ auto-failover is in progress:
   ```bash
   aws rds describe-events \
     --source-identifier oa-chat-center-pg \
     --source-type db-instance \
     --duration 60
   ```
   Expected event: `Multi-AZ instance failover started` → `completed`.

2. During failover, the DNS endpoint (`oa-chat-center-pg.xxxx.rds.amazonaws.com`) automatically points to the promoted replica. **Do not change application config** — PgBouncer resolves DNS on reconnect.

3. Monitor PgBouncer stats to confirm reconnection:
   ```bash
   psql -h localhost -p 5432 -U pgbouncer pgbouncer -c "SHOW POOLS;"
   ```

4. If auto-failover has NOT triggered within 2 minutes, manually force:
   ```bash
   aws rds reboot-db-instance \
     --db-instance-identifier oa-chat-center-pg \
     --force-failover
   ```

### Client Reconnect Handling

PgBouncer (`infra/docker/pgbouncer.ini`) is configured with:
- `server_login_retry = 15` — retries connections for 15 seconds
- `query_timeout = 30` — queries fail-fast so the app doesn't hang

NestJS Drizzle pool (`apps/api/src/infra/db.module.ts`) uses:
- `max_retries = 5` with exponential backoff
- On reconnect, no action needed — pool establishes new connections automatically

### Cache Invalidation After Failover

Redis caches that may be stale after failover:
- `channels:webhook_hash:{hash}` — TTL 60s, expires naturally
- `tenant:{id}:members` — TTL 300s, expires naturally
- No manual invalidation needed for MVP; add a post-failover flush script if stale data causes issues:
  ```bash
  redis-cli -h $REDIS_HOST FLUSHDB  # nuclear option — use only if stale data confirmed
  ```

---

## Recovery Procedure

1. Confirm new primary is accepting writes:
   ```sql
   SELECT pg_is_in_recovery();  -- must return false
   ```

2. Verify RLS is active on promoted replica:
   ```sql
   SELECT tablename, rowsecurity FROM pg_tables
   WHERE schemaname = 'public' AND rowsecurity = true;
   ```

3. Check for any transactions that were in-flight during failover:
   ```sql
   SELECT id, received_at, processed_at, processing_error
   FROM inbound_events
   WHERE received_at BETWEEN '<failover_start>' AND '<failover_end>'
     AND processed_at IS NULL;
   ```
   Re-enqueue any found (LINE will have retried these anyway — check for duplicates via `UNIQUE(channel_id, line_webhook_event_id)`).

4. Run smoke test:
   ```bash
   curl -s http://localhost:3001/healthz | jq .
   curl -s http://localhost:3001/readyz | jq .
   ```

5. Verify PgBouncer is serving all pools:
   ```bash
   psql -h localhost -p 5432 -U pgbouncer pgbouncer -c "SHOW STATS;"
   ```

6. Close incident once write latency (`pg_query_duration_seconds{quantile="0.95"}`) returns to baseline.

---

## Post-Mortem Template

```
## Incident: Postgres Failover — <DATE>

### Timeline (UTC)
- HH:MM — Alert fired / failover detected
- HH:MM — Auto-failover completed (or manual action taken)
- HH:MM — Application reconnected
- HH:MM — Full recovery confirmed

### Root Cause

### Data Loss Assessment
- inbound_events gap: <N> events (LINE retries covered: Y/N)
- messages lost: <N>
- RPO actual: <X> seconds

### Action Items
| Action | Owner | Due |
|---|---|---|
```
