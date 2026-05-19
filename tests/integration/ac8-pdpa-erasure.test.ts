import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// AC8: PDPA per-contact erasure removes PII; tenant data export includes all records
// MVP Plan §10 verification table: AC8
// Prerequisites: running API + Postgres (#21 PdpaModule)
//
// TODO (when #21 lands):
// - Seed contact with displayName, pictureUrl, statusMessage, lineUserId
// - Seed 5 messages from that contact
// - POST /api/v1/pdpa/contacts/:id/erase (owner-only)
// - Assert contact.displayName = null, contact.pictureUrl = null, contact.lineUserId = 'ERASED'
// - Assert messages.content does not contain original PII
// - Tenant export: GET /api/v1/pdpa/export → assert ZIP contains all conversations + messages
// - Assert erased contact is present but anonymized in export

describe('AC8 — PDPA erasure + tenant data export', () => {
  it.todo('contact erasure nulls displayName, pictureUrl, statusMessage');
  it.todo('contact erasure anonymizes lineUserId to ERASED');
  it.todo('messages from erased contact do not contain original PII in content');
  it.todo('tenant data export includes all conversations and messages');
  it.todo('erased contact appears anonymized in tenant export');
  it.todo('erasure is idempotent (second erase call = 200, same result)');
});
