import * as crypto from 'crypto';
import * as https from 'https';

export interface TokenSource {
  staticToken?: string;
  assertion?: {
    channelId: string;
    privateKey: crypto.KeyObject;
  };
}

interface CachedToken {
  token: string;
  expiresAt: number;
}

const tokenCache = new Map<string, CachedToken>();

function base64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function signJwt(payload: object, privateKey: crypto.KeyObject): string {
  const header = base64url(Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const body = base64url(Buffer.from(JSON.stringify(payload)));
  const signing = `${header}.${body}`;
  const sig = crypto.sign('sha256', Buffer.from(signing), { key: privateKey, padding: crypto.constants.RSA_PKCS1_PADDING });
  return `${signing}.${base64url(sig)}`;
}

function httpsPost(url: string, body: string, headers: Record<string, string>): Promise<string> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(
      { hostname: u.hostname, path: u.pathname, method: 'POST', headers: { ...headers, 'Content-Length': Buffer.byteLength(body) } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks).toString()));
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

export async function mintAccessToken(channelId: string, privateKey: crypto.KeyObject): Promise<string> {
  const cacheKey = channelId;
  const cached = tokenCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.token;
  }

  const now = Math.floor(Date.now() / 1000);
  const jwt = signJwt(
    {
      iss: channelId,
      sub: channelId,
      aud: 'https://api.line.me/',
      exp: now + 1800,
      token_exp: 86400,
    },
    privateKey,
  );

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
    client_assertion: jwt,
  }).toString();

  const raw = await httpsPost(
    'https://api.line.me/oauth2/v2.1/token',
    body,
    { 'Content-Type': 'application/x-www-form-urlencoded' },
  );

  const parsed = JSON.parse(raw) as { access_token: string; expires_in: number };
  if (!parsed.access_token) throw new Error(`Token mint failed: ${raw}`);

  // Cache until 5 minutes before expiry
  tokenCache.set(cacheKey, {
    token: parsed.access_token,
    expiresAt: Date.now() + (parsed.expires_in - 300) * 1000,
  });

  return parsed.access_token;
}

export function clearTokenCache(channelId?: string): void {
  if (channelId) tokenCache.delete(channelId);
  else tokenCache.clear();
}
