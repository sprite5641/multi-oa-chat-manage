# Test Infrastructure

This directory contains integration and load tests that run against a live stack.

## Test layers

| Layer | Location | Runner | When to run |
|---|---|---|---|
| Unit | `apps/api/src/**/*.spec.ts` | Jest | Every PR, fast |
| API e2e | `apps/api/test/**/*.e2e-spec.ts` | Jest (NestJS) | Every PR, needs Postgres + Redis |
| Integration (AC) | `tests/integration/ac*.test.ts` | Vitest | Every PR, needs full stack |
| Load (AC3) | `tests/load/webhook-50rps.js` | k6 | Main branch only |

## Running integration tests

Prerequisites: Docker Compose stack running (`docker compose up -d`), migrations applied.

```bash
# All integration AC tests
pnpm --filter @oa-chat-center/integration-tests test

# Single AC test
pnpm --filter @oa-chat-center/integration-tests test ac4-rls
```

## Running load tests

Install k6: https://k6.io/docs/getting-started/installation/

```bash
# AC3: 50 RPS webhook load test
k6 run tests/load/webhook-50rps.js \
  --env WEBHOOK_URL=http://localhost:3000 \
  --env WEBHOOK_HASH=<your-hash> \
  --env CHANNEL_SECRET=<your-secret>

# Full roundtrip test (requires LINE test account)
k6 run tests/load/full-roundtrip.js \
  --env API_BASE=http://localhost:3000 \
  --env WEBHOOK_HASH=<your-hash>
```

## Acceptance Criteria mapping (MVP Plan §10)

| AC | File | Description |
|---|---|---|
| AC1 | `full-roundtrip.js` + manual | LINE message → inbox within 2s |
| AC2 | `full-roundtrip.js` + manual | Agent reply → LINE user within 3s |
| AC3 | `webhook-50rps.js` | 50 RPS, p99 < 500ms |
| AC4 | `ac4-rls.test.ts` | RLS: tenant isolation |
| AC5 | `ac5-webhook-idempotency.test.ts` | Duplicate webhooks = 1 DB row |
| AC6 | `ac6-reconnect-replay.test.ts` | WebSocket reconnect replay |
| AC7 | `ac7-push-quota.test.ts` | Push counter accuracy |
| AC8 | `ac8-pdpa-erasure.test.ts` | PDPA erasure + export |
| AC9 | `ac9-redis-outage.test.ts` | Redis outage graceful degradation |
| AC10 | `ac10-auth-coverage.test.ts` | Auth coverage all routes |

## CI

`.github/workflows/verify-acs.yml` spins up the full docker-compose stack and runs all AC tests. Load tests run on main branch only.
