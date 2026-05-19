"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.mintAccessToken = mintAccessToken;
exports.clearTokenCache = clearTokenCache;
const crypto = __importStar(require("crypto"));
const https = __importStar(require("https"));
const tokenCache = new Map();
function base64url(buf) {
    return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}
function signJwt(payload, privateKey) {
    const header = base64url(Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
    const body = base64url(Buffer.from(JSON.stringify(payload)));
    const signing = `${header}.${body}`;
    const sig = crypto.sign('sha256', Buffer.from(signing), { key: privateKey, padding: crypto.constants.RSA_PKCS1_PADDING });
    return `${signing}.${base64url(sig)}`;
}
function httpsPost(url, body, headers) {
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        const req = https.request({ hostname: u.hostname, path: u.pathname, method: 'POST', headers: { ...headers, 'Content-Length': Buffer.byteLength(body) } }, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve(Buffer.concat(chunks).toString()));
            res.on('error', reject);
        });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}
async function mintAccessToken(channelId, privateKey) {
    const cacheKey = channelId;
    const cached = tokenCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
        return cached.token;
    }
    const now = Math.floor(Date.now() / 1000);
    const jwt = signJwt({
        iss: channelId,
        sub: channelId,
        aud: 'https://api.line.me/',
        exp: now + 1800,
        token_exp: 86400,
    }, privateKey);
    const body = new URLSearchParams({
        grant_type: 'client_credentials',
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: jwt,
    }).toString();
    const raw = await httpsPost('https://api.line.me/oauth2/v2.1/token', body, { 'Content-Type': 'application/x-www-form-urlencoded' });
    const parsed = JSON.parse(raw);
    if (!parsed.access_token)
        throw new Error(`Token mint failed: ${raw}`);
    // Cache until 5 minutes before expiry
    tokenCache.set(cacheKey, {
        token: parsed.access_token,
        expiresAt: Date.now() + (parsed.expires_in - 300) * 1000,
    });
    return parsed.access_token;
}
function clearTokenCache(channelId) {
    if (channelId)
        tokenCache.delete(channelId);
    else
        tokenCache.clear();
}
//# sourceMappingURL=token.js.map