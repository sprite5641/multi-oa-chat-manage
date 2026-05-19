# Runbook: Webhook Traffic Spike

**Severity:** P2 (elevated; P1 if webhook endpoint breaches 500ms p99 SLA)
**On-call channel:** #incident-oncall

---

## Symptoms

- Prometheus alert: `webhook_latency_seconds{quantile="0.99"} > 0.5`
- `bullmq_queue_size{queue="ingest.webhook.line"}` rising above 500
- LINE dashboard shows webhook delivery failures (LINE retries if we don't respond in 10s)
- CPU on API pods elevated > 80%
- Cloudflare dashboard shows spike in `webhooks/line/*` traffic

## Baseline vs Spike

| Metric | Normal | Warning | Critical |
|---|---|---|---|
| Webhook req/sec | < 10 | 50 | > 100 |
| `ingest.webhook.line` queue depth | < 20 | 200 | > 1000 |
| Webhook p99 latency | < 100ms | 300ms | > 500ms |
| API pod CPU | < 40% | 70% | > 85% |

---

## Root Causes (in order of likelihood)

1. **Viral campaign / contest** — tenant pushed a broadcast and many users replied simultaneously.
2. **LINE system replay** — LINE retrying a large backlog of previously failed deliveries.
3. **BullMQ processing slow** — Redis slow, IngestProcessor CPU-bound, DB connection exhaustion.
4. **DDoS / spoofed webhooks** — high volume of invalid-signature events (Cloudflare WAF should catch this).

---

## Step 1: Triage

```bash
# Check signature validation rate (spoofed traffic?)
rate(webhook_signature_invalid_total[5m])

# Check BullMQ IngestProcessor throughput
rate(bullmq_job_completed_total{queue="ingest.webhook.line"}[5m])

# Is the bottleneck the HTTP handler or the processor?
# If queue depth grows but p99 stays low → processor is the bottleneck
# If p99 spikes → HTTP handler is the bottleneck
```

Check Cloudflare Analytics → `webhooks/line/*` path for traffic origin (country, ASN — spoofed traffic often has unusual distribution).

---

## Step 2: Cloudflare Rate Limiting

Cloudflare WAF rules are pre-configured in `infra/cloudflare/waf-rules.tf`:

```hcl
# Default: 200 req/min per IP on /webhooks/line/*
# Increase the threshold or add a LINE IP allowlist if legitimate traffic is being blocked
```

To check if LINE's IP ranges are allowlisted:
- LINE Webhook IPs: documented at https://developers.line.biz/en/docs/messaging-api/receiving-messages/
- Verify the Cloudflare rule `line-webhook-allowlist` is active and up to date.

If spoofed (invalid signatures > 5% of traffic):
```bash
# Tighten Cloudflare rate limit to 50 req/min for non-LINE IPs
# via Terraform or Cloudflare dashboard → Security → WAF → Rate Limiting
```

---

## Step 3: BullMQ Backpressure

The `IngestProcessor` runs with `concurrency: 30` by default.

If DB is the bottleneck (slow queries during spike):
```bash
# Check pg_stat_activity for long-running queries
psql $DATABASE_URL -c "
  SELECT pid, now() - query_start AS duration, query
  FROM pg_stat_activity
  WHERE state = 'active' AND query_start < now() - interval '5s'
  ORDER BY duration DESC LIMIT 20;"
```

If IngestProcessor is CPU-bound:
```bash
# Temporarily reduce concurrency to shed load gracefully
# Hot config via Redis:
redis-cli SET bullmq:concurrency:ingest.webhook.line 15
# Then restart the worker to pick up the new value (or implement dynamic concurrency)
```

If queue depth is unmanageable (> 5000 jobs):
- Jobs are safe in Redis — LINE has already received 200s. No data loss.
- Let the processor drain at its own pace; do not drop jobs.

---

## Step 4: Scale-Up Procedure

### Horizontal scaling (preferred)

The webhook handler is stateless. Scale API pods:

```bash
# AWS ECS (if deployed on ECS)
aws ecs update-service \
  --cluster oa-chat-center \
  --service api \
  --desired-count 4

# Kubernetes
kubectl scale deployment oa-api --replicas=4
```

After scaling, PgBouncer `max_client_conn` may need to increase:
```bash
# Edit infra/docker/pgbouncer.ini and reload
max_client_conn = 200  # from 100
kill -HUP $(pidof pgbouncer)
```

### Vertical scaling (last resort)

Upgrade RDS instance class via AWS console — requires a reboot (< 2 min downtime with Multi-AZ).

---

## Step 5: LINE Webhook Retry Behavior

LINE retries failed webhook deliveries (non-200 responses) at:
- 1 second, 3 seconds, 10 seconds, 30 seconds, 1 minute, 5 minutes, 30 minutes

If our endpoint is returning 200 quickly (< 500ms) but processing is slow, LINE will NOT retry — this is fine. BullMQ has the jobs.

If our endpoint is timing out (> 10s), LINE will retry — causing double-enqueue. The `UNIQUE(channel_id, line_webhook_event_id)` constraint on `inbound_events` prevents duplicate processing.

---

## Recovery / Resolution

1. Confirm queue depth falling: `bullmq_queue_size{queue="ingest.webhook.line"} < 50`
2. Confirm p99 latency back below 200ms
3. Scale back to baseline pod count
4. Add a post-incident note to the tenant if the spike was from their campaign (so they can plan future broadcasts with a heads-up)

---

## Post-Mortem Template

```
## Incident: Webhook Spike — <DATE>

### Peak Metrics
- Max req/sec: N
- Max queue depth: N
- Max p99 latency: Xms
- Duration above SLA: X minutes

### Root Cause

### Actions Taken
- Cloudflare: Y/N (describe)
- BullMQ concurrency change: Y/N
- Horizontal scale: Y/N (N pods → M pods)

### SLA Breach
- AC3 (< 500ms p99): breached for X minutes

### Action Items
| Action | Owner | Due |
|---|---|---|
```
