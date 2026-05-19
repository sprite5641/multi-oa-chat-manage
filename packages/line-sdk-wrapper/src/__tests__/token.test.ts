import * as crypto from 'crypto';
import { clearTokenCache } from '../token';

// Mock https to avoid real network calls
jest.mock('https', () => {
  const EventEmitter = require('events');
  return {
    request: jest.fn((_opts: unknown, cb: (res: unknown) => void) => {
      const res = new EventEmitter();
      (res as { statusCode: number }).statusCode = 200;
      const req = new EventEmitter();
      (req as { write: (d: unknown) => void }).write = jest.fn();
      (req as { end: () => void }).end = () => {
        cb(res);
        // Emit mock token response
        res.emit('data', Buffer.from(JSON.stringify({ access_token: 'mock-token-123', expires_in: 86400 })));
        res.emit('end');
      };
      return req;
    }),
  };
});

describe('mintAccessToken', () => {
  beforeEach(() => {
    clearTokenCache();
    jest.resetModules();
  });

  it('returns an access token using a generated RSA key', async () => {
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const { mintAccessToken } = await import('../token');
    const token = await mintAccessToken('test-channel-id', privateKey);
    expect(token).toBe('mock-token-123');
  });

  it('caches the token on second call (https.request called only once)', async () => {
    const https = require('https');
    const { mintAccessToken } = await import('../token');
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const callsBefore = (https.request as jest.Mock).mock.calls.length;
    await mintAccessToken('cached-channel', privateKey);
    await mintAccessToken('cached-channel', privateKey);
    const callsAfter = (https.request as jest.Mock).mock.calls.length;
    expect(callsAfter - callsBefore).toBe(1);
  });
});
