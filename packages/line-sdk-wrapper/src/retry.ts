const MAX_ATTEMPTS = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function withRetry<T>(op: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await op();
    } catch (err: unknown) {
      lastErr = err;
      const retryAfterMs = extractRetryAfter(err);
      if (retryAfterMs === null) throw err; // non-429 errors: fail fast
      if (attempt < MAX_ATTEMPTS) await sleep(retryAfterMs);
    }
  }
  throw lastErr;
}

function extractRetryAfter(err: unknown): number | null {
  if (!isLineApiError(err)) return null;
  const status = (err as { status?: number }).status;
  if (status !== 429) return null;
  const retryAfter = (err as { headers?: Record<string, string> }).headers?.['retry-after'];
  if (retryAfter) return parseInt(retryAfter, 10) * 1000;
  return 1000; // default 1s back-off if header missing
}

function isLineApiError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'status' in err;
}
