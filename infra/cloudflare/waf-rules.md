# Cloudflare WAF Rules — OA Chat Center

## Overview

All traffic enters via Cloudflare. The API origin is behind a Cloudflare Worker/Tunnel.
Bot Fight Mode is **disabled** for `/webhooks/line/*` — LINE's delivery IPs are not browser traffic and would be blocked.

---

## Rate Limiting Rules

### Rule 1: Per-IP webhook rate limit
**Purpose:** Prevent webhook flooding from a single IP (e.g. spoofed requests, scanner abuse).

| Field | Value |
|-------|-------|
| Expression | `http.request.uri.path matches "^/webhooks/line/"` |
| Characteristics | `ip.src` |
| Period | 60 seconds |
| Requests threshold | 300 |
| Action | Block (HTTP 429) |
| Mitigation timeout | 60 seconds |

### Rule 2: Per-hash webhook rate limit
**Purpose:** A single LINE channel hash should not receive more than LINE's own delivery rate. LINE retries aggressively — cap at 500/min per hash to absorb retries without letting a leaked hash flood the origin.

| Field | Value |
|-------|-------|
| Expression | `http.request.uri.path matches "^/webhooks/line/"` |
| Characteristics | `http.request.uri.path` (the full path includes the hash) |
| Period | 60 seconds |
| Requests threshold | 500 |
| Action | Block (HTTP 429) |
| Mitigation timeout | 60 seconds |

---

## Firewall Rules (WAF Custom Rules)

### Rule 3: Block non-POST to webhook endpoint
LINE only sends POST requests to webhooks. Any GET/HEAD/etc. is a probe.

| Field | Value |
|-------|-------|
| Expression | `http.request.uri.path matches "^/webhooks/line/" and not http.request.method eq "POST"` |
| Action | Block |

### Rule 4: Require x-line-signature header on webhooks
Requests without the signature header are not from LINE.

| Field | Value |
|-------|-------|
| Expression | `http.request.uri.path matches "^/webhooks/line/" and not any(http.request.headers.names[*] eq "x-line-signature")` |
| Action | Block |

### Rule 5: API auth brute-force protection
| Field | Value |
|-------|-------|
| Expression | `http.request.uri.path eq "/api/v1/auth/login" and http.request.method eq "POST"` |
| Characteristics | `ip.src` |
| Period | 60 seconds |
| Requests threshold | 10 |
| Action | Block |
| Mitigation timeout | 300 seconds |

---

## Bot Fight Mode

| Path | Setting |
|------|---------|
| `/webhooks/line/*` | **OFF** — LINE delivery IPs fail bot scoring |
| All other paths | ON (Super Bot Fight Mode recommended) |

Use a Firewall Rule to skip Bot Fight Mode for webhook paths:
```
Expression: http.request.uri.path matches "^/webhooks/line/"
Action: Skip → Bot Fight Mode
```

---

## Cache Rules

| Path | Cache |
|------|-------|
| `/api/*` | Bypass (all API responses are dynamic) |
| `/webhooks/*` | Bypass |
| Static assets (`/_nuxt/*`, `/favicon.*`) | Cache Everything, Edge TTL 1 day |

---

## Security Headers (via Transform Rules)

Add these response headers to all `api/*` responses:

```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), camera=(), microphone=()
```

---

## Deployment Notes

1. Apply rules in order listed — Cloudflare evaluates in priority order.
2. Rate limit rules use "counting" mode — do not terminate early.
3. Test with `curl -v -X POST https://<host>/webhooks/line/test` to verify Bot Fight Mode skip.
4. Monitor WAF analytics dashboard for false positives after each deployment.
