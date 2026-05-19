"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withRetry = withRetry;
const MAX_ATTEMPTS = 3;
function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
async function withRetry(op) {
    let lastErr;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            return await op();
        }
        catch (err) {
            lastErr = err;
            const retryAfterMs = extractRetryAfter(err);
            if (retryAfterMs === null)
                throw err; // non-429 errors: fail fast
            if (attempt < MAX_ATTEMPTS)
                await sleep(retryAfterMs);
        }
    }
    throw lastErr;
}
function extractRetryAfter(err) {
    if (!isLineApiError(err))
        return null;
    const status = err.status;
    if (status !== 429)
        return null;
    const retryAfter = err.headers?.['retry-after'];
    if (retryAfter)
        return parseInt(retryAfter, 10) * 1000;
    return 1000; // default 1s back-off if header missing
}
function isLineApiError(err) {
    return typeof err === 'object' && err !== null && 'status' in err;
}
//# sourceMappingURL=retry.js.map