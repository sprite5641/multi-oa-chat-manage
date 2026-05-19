import * as crypto from 'crypto';
import { verifySignature } from '../signature';

const SECRET = 'test-channel-secret';

function makeSignature(secret: string, body: Buffer): string {
  return crypto.createHmac('sha256', secret).update(body).digest('base64');
}

describe('verifySignature', () => {
  it('returns true for a valid signature', () => {
    const body = Buffer.from(JSON.stringify({ events: [] }));
    const sig = makeSignature(SECRET, body);
    expect(verifySignature(SECRET, body, sig)).toBe(true);
  });

  it('returns false for a tampered body', () => {
    const body = Buffer.from(JSON.stringify({ events: [] }));
    const sig = makeSignature(SECRET, body);
    const tampered = Buffer.from(JSON.stringify({ events: [{ type: 'fake' }] }));
    expect(verifySignature(SECRET, tampered, sig)).toBe(false);
  });

  it('returns false for a wrong secret', () => {
    const body = Buffer.from(JSON.stringify({ events: [] }));
    const sig = makeSignature('wrong-secret', body);
    expect(verifySignature(SECRET, body, sig)).toBe(false);
  });

  it('returns false for an empty signature', () => {
    const body = Buffer.from('hello');
    expect(verifySignature(SECRET, body, '')).toBe(false);
  });

  it('is timing-safe (different lengths return false, not throw)', () => {
    const body = Buffer.from('test');
    expect(verifySignature(SECRET, body, 'short')).toBe(false);
  });
});
