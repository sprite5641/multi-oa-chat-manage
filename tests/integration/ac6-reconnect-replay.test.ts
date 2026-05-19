import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// AC6: WebSocket client reconnect within 60s replays missed messages via sync event
// MVP Plan §10 verification table: AC6
// Prerequisites: running API + WebSocket gateway (#13) + Postgres
//
// TODO (when #13 + #22 land):
// - Connect WebSocket client as agent
// - Subscribe to conversation room
// - Disconnect socket
// - Insert 3 messages to DB while disconnected
// - Reconnect and emit sync { conversationId, lastSeq: <last seen seq> }
// - Assert server emits exactly 3 missing messages in response
// - Test: reconnect after >60s → no replay guarantee (document behavior)

describe('AC6 — WebSocket reconnect + missed message replay', () => {
  it.todo('client subscribes, disconnects, 3 messages inserted, reconnects → receives all 3 via sync');
  it.todo('sync event with lastSeq=0 returns all messages in conversation');
  it.todo('sync event with current lastSeq returns empty array');
  it.todo('reconnect latency < 1s (socket.io reconnection backoff default)');
});
