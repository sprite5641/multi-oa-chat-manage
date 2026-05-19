import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// AC5: Duplicate LINE webhook events produce exactly one DB row (idempotency)
// MVP Plan §10 verification table: AC5
// Prerequisites: running API + Postgres + Redis + BullMQ
//
// TODO (when #22 infra lands):
// - POST the same signed webhook payload twice within 1s
// - Assert inbound_events has exactly 1 row for the webhookEventId
// - Assert messages has exactly 1 row for the lineMessageId
// - Assert BullMQ job was deduplicated (jobId collision → single processing)
// - Test under concurrent load: 10 parallel identical POSTs → still 1 row

describe('AC5 — Webhook idempotency', () => {
  it.todo('same webhookEventId posted twice → exactly 1 inbound_events row');
  it.todo('same webhookEventId posted twice → exactly 1 messages row');
  it.todo('10 concurrent identical posts → exactly 1 message row (race condition safe)');
  it.todo('BullMQ jobId dedup: second enqueue of same jobId is no-op');
});
