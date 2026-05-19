import * as crypto from 'crypto';

export function verifySignature(channelSecret: string, rawBody: Buffer, signature: string): boolean {
  if (!signature) return false;
  const hmac = crypto.createHmac('sha256', channelSecret);
  hmac.update(rawBody);
  const expected = hmac.digest('base64');
  // Timing-safe compare requires same length buffers
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}
