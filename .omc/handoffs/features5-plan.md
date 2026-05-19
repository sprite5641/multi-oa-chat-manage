## Handoff: team-plan → team-exec (Features 5 — 2026-05-19)

- **Decided**: 3-phase rollout to avoid file conflicts.
  - Phase 1 (parallel): F1 Reminders + F2 Dashboard — disjoint files, no schema changes.
  - Phase 2 (parallel after P1): F3 Auto-response + F4 Auto-segmentation — both touch ingest.processor.ts + app.module.ts + workers.module.ts; workers must read latest before editing.
  - Phase 3 (solo): F5 LINE Group support — high-risk migration on conversations + messages tables.

- **Migration numbering (fixed)**: 0007 = F3 auto_replies, 0008 = F4 segments, 0009 = F5 line_groups.

- **Rejected**:
  - 5-way parallel fan-out (too many concurrent writers on schema.ts, workers.module.ts, ingest.processor.ts).
  - Single sequential executor (slower, ignores team parallelism opportunity for disjoint Phase 1).

- **Risks**:
  - schema.ts: appended to by F3, F4, F5 — must be edited sequentially within each phase.
  - workers.module.ts and app.module.ts: also shared wiring files.
  - ingest.processor.ts: modified by F3 (auto-reply hook) + F4 (segments enqueue) + F5 (group branching) — biggest conflict hotspot.
  - F5 migration requires ALTER on existing conversations table (contact_id nullable + new constraint) — verify on dev DB first.

- **Files**: No code yet. Full file lists are in TaskList descriptions for tasks #1–#5.

- **Remaining**:
  1. Spawn worker-reminders (task #1) and worker-dashboard (task #2) in parallel — NOW.
  2. After both complete + verify, claim tasks #3 and #4, spawn two new workers.
  3. After P2 verify, claim task #5, spawn one solo worker.

- **Verification gates** between phases: API typecheck (`pnpm --filter @oa-chat-center/api typecheck`) + Web typecheck (`pnpm --filter @oa-chat-center/web typecheck`) must pass before next phase begins.
