# OA Chat Center

Multi-tenant LINE OA chat center for Thai SMBs.

**Stack:** NestJS (Fastify) + Nuxt 4 + Postgres 16 + Redis 7 + BullMQ + Socket.IO + Cloudflare R2 + Meilisearch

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
# Edit infra/compose/.env with your values

# 3. Start local services (Postgres, Redis, Meilisearch, MinIO)
docker compose -f infra/compose/docker-compose.yml up -d

# 4. Run DB migrations
pnpm --filter @oa-chat-center/api db:migrate

# 5. Start all apps in dev mode
pnpm dev
```

The API will be available at `http://localhost:3000` and the web app at `http://localhost:3001`.

## Project structure

```
oa-chat-center/
├── apps/
│   ├── api/          # NestJS backend (HTTP + WebSocket + BullMQ workers)
│   └── web/          # Nuxt 4 agent UI
├── packages/
│   ├── shared-types/ # Zod schemas + TS types shared between api and web
│   ├── line-sdk-wrapper/ # Thin wrapper around @line/bot-sdk
│   └── eslint-config/   # Shared ESLint config
├── db/
│   ├── migrations/   # SQL migration files
│   ├── seed/         # Local dev seed data
│   └── rls/          # Row-level security policies
├── infra/
│   ├── docker/       # Dockerfiles per app
│   ├── compose/      # docker-compose for local dev
│   └── terraform/    # AWS infrastructure (Phase 4)
└── .github/
    └── workflows/    # CI/CD pipelines
```

## Common commands

```bash
# Run linter across all packages
pnpm lint

# Type-check all packages
pnpm type-check

# Run tests
pnpm test

# Format code
pnpm format

# Build all apps
pnpm build
```

## Local services

| Service     | URL                     | Credentials               |
|-------------|-------------------------|---------------------------|
| Postgres    | `localhost:5432`        | see `.env`                |
| Redis       | `localhost:6379`        | see `.env`                |
| Meilisearch | `http://localhost:7700` | master key in `.env`      |
| MinIO UI    | `http://localhost:9001` | minio_admin / see `.env`  |
| MinIO S3    | `http://localhost:9000` | S3-compatible endpoint    |

## Architecture

See `.omc/plans/2026-05-19-line-oa-chat-center-mvp-plan.md` for the full MVP implementation plan.
