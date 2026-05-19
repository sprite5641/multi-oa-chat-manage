# Database

Postgres 16 schema for the LINE OA Chat Center. All migrations are raw SQL files run via `node-pg-migrate`.

## Structure

```
db/
├── migrations/
│   ├── 0001_init.sql       — core tables (tenants, users, memberships, channels, contacts,
│   │                         conversations, messages, message_attachments, inbound_events, audit_events)
│   ├── 0002_rls.sql        — Row-Level Security policies + app_user role
│   └── 0003_partitions.sql — 12 months of audit_events range partitions (2026-05 → 2027-04)
├── seed/
│   └── dev.sql             — minimal local seed (1 tenant, 1 owner user, 1 membership)
└── README.md
```

## Running migrations

```bash
# Start Postgres via Docker Compose
docker compose -f infra/compose/docker-compose.yml up -d postgres

# Apply all pending migrations
DATABASE_URL=postgres://postgres:postgres@localhost:5432/oa_chat_center pnpm --filter @oa-chat-center/db migrate

# Seed local dev data
DATABASE_URL=postgres://postgres:postgres@localhost:5432/oa_chat_center pnpm --filter @oa-chat-center/db seed
```

## Multi-tenancy via RLS

All tenant-scoped tables have Row-Level Security enabled. The app role (`app_user`) does **not** bypass RLS. Before any query, the NestJS `TenantContextMiddleware` sets:

```sql
SET LOCAL app.current_tenant = '<tenant-uuid>';
```

This GUC is read by every RLS policy. Without it set, queries against tenant-scoped tables return zero rows.

The migration role (superuser or a role with `BYPASSRLS`) is used only for schema migrations and never for application queries.

## Schema notes

- `audit_events` is range-partitioned by `occurred_at` (monthly). New partitions must be created before the month begins — the `quota.rollover` BullMQ repeatable job handles this automatically.
- `message_attachments.width`, `height`, `duration_ms` are `BIGINT` to match the Drizzle ORM schema.
- `contacts.tags` uses a GIN index for efficient `@>` (contains) queries.
- `inbound_events` is the idempotency log for LINE webhooks. The `(channel_id, line_webhook_event_id)` unique constraint prevents duplicate processing.
