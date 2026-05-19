import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// AC7: Push count counter is accurate over 100 sends; per-channel dashboard shows correct value
// MVP Plan §10 verification table: AC7
// Prerequisites: running API + LINE mock + Postgres
//
// TODO (when #22 land):
// - Seed channel with pushCountInPeriod = 0
// - Send 100 outbound messages through OutboundProcessor (mock LINE Push API response 200)
// - Query channels.push_count_in_period
// - Assert count = 100
// - Verify GET /api/v1/channels/:id returns correct pushCountInPeriod
// - Test: reply-token path does NOT increment push counter (Reply API is free)
// - Test: failed sends do NOT increment counter

describe('AC7 — Push quota counter accuracy', () => {
  it.todo('100 successful Push API calls → push_count_in_period = 100');
  it.todo('Reply API path (reply token used) → push_count_in_period unchanged');
  it.todo('failed LINE send → push_count_in_period unchanged');
  it.todo('GET /api/v1/channels/:id returns correct pushCountInPeriod');
});
