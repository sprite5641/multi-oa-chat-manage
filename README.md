# OA Chat Center

Multi-tenant LINE OA chat center for Thai SMBs — NestJS + Nuxt 4 + Postgres + Redis + Socket.IO.

## Stack

| Layer | Technology |
|---|---|
| API | NestJS 10 (Fastify adapter) |
| Frontend | Nuxt 4 (SSR, Pinia, vue-virtual-scroller) |
| Database | Postgres 16 with Row-Level Security |
| Cache / Queues | Redis 7 + BullMQ |
| Realtime | Socket.IO with Redis Streams adapter |
| File storage | Cloudflare R2 (MinIO locally) |
| Search | Meilisearch |
| Auth | Email/password + Google OIDC + TOTP 2FA |
| Observability | OpenTelemetry → Grafana + Prometheus |
| Encryption | AES-256-GCM via KMS (local mock in dev) |

## Prerequisites

- Node.js 20 LTS (`nvm use`)
- pnpm 9+ (`npm install -g pnpm`)
- Docker + Docker Compose

## Getting started

```bash
# 1. Install dependencies
pnpm install

# 2. Copy environment file
cp infra/compose/.env.example infra/compose/.env
# Edit infra/compose/.env — at minimum set SESSION_SECRET and TOTP_APP_KEY

# 3. Start local services (Postgres, Redis, Meilisearch, MinIO)
docker compose -f infra/compose/docker-compose.yml up -d

# 4. Run DB migrations
pnpm --filter @oa-chat-center/api db:migrate

# 5. Start all apps in dev mode
pnpm dev
```

- API: `http://localhost:3001`
- Web: `http://localhost:3000`
- Web proxies `/api/*` to the API automatically in dev.

## Environment variables

All variables live in `infra/compose/.env` (local) or your deployment secrets manager (production).

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string |
| `REDIS_URL` | Yes | Redis connection string (with password) |
| `SESSION_SECRET` | Yes | Fastify secure-session key, ≥32 chars |
| `TOTP_APP_KEY` | Yes | TOTP secret encryption key, ≥32 chars |
| `KMS_PROVIDER` | Yes | `local` in dev, `aws` in production |
| `KMS_LOCAL_KEY` | Dev only | AES key for local KMS mock |
| `MEILISEARCH_URL` | Yes | Meilisearch base URL |
| `MEILI_MASTER_KEY` | Yes | Meilisearch master key |
| `MINIO_ENDPOINT` | Yes | S3-compatible endpoint (MinIO locally) |
| `MINIO_ACCESS_KEY` | Yes | S3 access key |
| `MINIO_SECRET_KEY` | Yes | S3 secret key |
| `MINIO_BUCKET` | Yes | Bucket name (`oa-chat-attachments`) |
| `GOOGLE_CLIENT_ID` | Optional | Google OIDC app client ID |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OIDC app client secret |
| `GOOGLE_CALLBACK_URL` | Optional | Google OIDC redirect URI |
| `SENTRY_DSN` | Optional | Sentry error tracking DSN |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Production | OpenTelemetry collector endpoint |

## Project structure

```
oa-chat-center/
├── apps/
│   ├── api/          # NestJS backend (HTTP + WebSocket + BullMQ workers)
│   └── web/          # Nuxt 4 agent UI
├── packages/
│   ├── shared-types/     # Zod schemas + TS types shared between api and web
│   ├── line-sdk-wrapper/ # Thin wrapper around @line/bot-sdk (push/reply + metrics)
│   └── eslint-config/   # Shared ESLint config
├── db/
│   ├── migrations/   # SQL migration files (run in order: 0001 → 0005)
│   ├── seed/         # Local dev seed data
│   └── rls/          # Row-level security policies
├── infra/
│   ├── docker/       # Dockerfiles per app
│   ├── compose/      # docker-compose for local dev + .env.example
│   └── terraform/    # AWS infrastructure (Phase 4)
├── docs/
│   ├── runbooks/     # Incident runbooks (see below)
│   ├── templates/    # Legal templates (DPA, privacy notice)
│   └── architecture.md
└── tests/            # k6 load tests + acceptance criteria
```

## Common commands

```bash
# Lint all packages
pnpm lint

# Type-check all packages
pnpm type-check

# Run tests (API: Jest, Web: Vitest)
pnpm test

# Format code
pnpm format

# Build all apps
pnpm build
```

## Local services

| Service     | URL                       | Credentials                    |
|-------------|---------------------------|--------------------------------|
| Postgres    | `localhost:5432`          | see `.env`                     |
| Redis       | `localhost:6379`          | see `.env`                     |
| Meilisearch | `http://localhost:7700`   | master key in `.env`           |
| MinIO UI    | `http://localhost:9001`   | `minio_admin` / see `.env`     |
| MinIO S3    | `http://localhost:9000`   | S3-compatible endpoint         |

## Architecture

See [docs/architecture.md](docs/architecture.md) for the full system diagram.

## Runbooks

| Runbook | Severity | Description |
|---|---|---|
| [Redis Outage](docs/runbooks/redis-outage.md) | P1 | ElastiCache failover, BullMQ replay |
| [Postgres Failover](docs/runbooks/postgres-failover.md) | P1 | RDS failover, PgBouncer reconnect |
| [LINE API Outage](docs/runbooks/line-api-outage.md) | P2 | Graceful degradation, retry strategy |
| [Webhook Spike](docs/runbooks/webhook-spike.md) | P2 | Rate limiting, queue backpressure |
| [PDPA Breach — 72h Response](docs/runbooks/pdpa-breach-72h.md) | P0 | Legal + technical PDPA incident response |
| [Tenant Onboarding](docs/runbooks/tenant-onboarding.md) | Ops | New tenant setup checklist |
| [Tenant Offboarding](docs/runbooks/tenant-offboarding.md) | Ops | Data export + erasure checklist |

## Legal templates

- [Privacy Notice (Thai)](apps/web/public/templates/privacy-notice-template.th.md)
- [Privacy Notice (English)](apps/web/public/templates/privacy-notice-template.en.md)
- [Data Processing Agreement](docs/templates/dpa-template.md)

## Deployment notes

1. Run migrations before deploying new API pods: `pnpm --filter @oa-chat-center/api db:migrate`
2. BullMQ workers run inside the same API process — scale horizontally with caution (concurrency is set per queue).
3. Socket.IO requires sticky sessions or a Redis Streams adapter — the Redis adapter is enabled by default.
4. Set `KMS_PROVIDER=aws` and configure IAM roles for envelope encryption in production.
5. Cloudflare WAF rules live in `infra/terraform/` — apply before exposing the webhook endpoint publicly.

## MVP implementation plan

See `.omc/plans/2026-05-19-line-oa-chat-center-mvp-plan.md` for the full phase-by-phase plan.
