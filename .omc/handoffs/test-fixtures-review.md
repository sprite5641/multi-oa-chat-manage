# LINE Webhook Test Fixtures Review

Reviewed against LINE Messaging API docs (Webhook event objects spec, 2024).
Worker-2 owns these files — notes only, no modifications made.

---

## Issues Found

### 1. `sticker.json` — missing `stickerResourceType` field
**File**: `test/fixtures/line/sticker.json`
**Issue**: Real LINE sticker events include `stickerResourceType` (e.g. `"STATIC"`, `"ANIMATION"`, `"SOUND"`, `"ANIMATION_SOUND"`, `"POPUP"`, `"POPUP_SOUND"`, `"NAME_TEXT"`, `"PER_STICKER_TEXT"`). The fixture omits it entirely.
**Impact**: Any processor code that reads `stickerResourceType` to decide handling (animated vs static) will get `undefined` from test data but a string in production.
**Fix suggestion**: Add `"stickerResourceType": "STATIC"` to the message object.

### 2. `follow.json` — `replyToken` present but deprecated context
**File**: `test/fixtures/line/follow.json`
**Issue**: Follow events do include `replyToken` in the LINE spec, so the field is not wrong. However, as of the 2023 LINE API update, reply tokens on follow events are no longer guaranteed to work (the bot should use push instead). Minor: fine for fixture testing but worth noting for processor implementation.

### 3. `memberJoined.json` — `replyToken` included but spec says it's absent
**File**: `test/fixtures/line/memberJoined.json`
**Issue**: The LINE API spec documents that `memberJoined` events do NOT include a `replyToken`. The fixture has `"replyToken": "reply-token-memberjoined-001"`. Processor code that checks for presence of `replyToken` to decide whether to reply will behave differently against real webhooks.
**Impact**: Medium — could cause a `405` or ignored reply attempt in production if processor unconditionally calls reply with the token.
**Fix suggestion**: Remove `replyToken` from this fixture.

### 4. `postback.json` — `params` should be omitted when empty, not `{}`
**File**: `test/fixtures/line/postback.json`
**Issue**: The LINE spec only includes `params` on postback events when the postback is triggered from a datetime picker or rich menu action (contains `date`, `time`, or `datetime` keys). For a plain postback, `params` is absent entirely — not `{}`.
**Impact**: Low — `{}` vs absent is unlikely to cause bugs in practice, but could affect strict schema validation.
**Fix suggestion**: Remove `"params": {}` from the postback object.

### 5. `unsend.json` — missing `replyToken` is correct
**File**: `test/fixtures/line/unsend.json`
**Confirmed correct**: Unsend events do not have a `replyToken` per spec. No issue.

### 6. `accountLink.json` — structure is correct
**Confirmed correct**: `link.result` + `link.nonce` matches spec. `replyToken` present as per spec.

### 7. `video.json` / `audio.json` — missing `contentProvider.originalContentUrl` for external providers
**Files**: `test/fixtures/line/video.json`, `audio.json`
**Issue**: Both fixtures use `"contentProvider": { "type": "line" }` which is correct for LINE-hosted content. However, if test cases ever exercise the `external` content provider path, `originalContentUrl` (and optionally `previewImageUrl` for video) would need to be present. Not an issue with current fixtures — just note for completeness.

---

## All Other Fixtures — Confirmed Correct

| Fixture | Assessment |
|---------|-----------|
| `text.json` | Correct — `webhookEventId`, `source`, `message.text`, `replyToken` all per spec |
| `image.json` | Correct — `contentProvider.type: "line"` is valid |
| `location.json` | Correct — `title`, `address`, `latitude`, `longitude` all present |
| `follow.json` | Correct (see note #2) |
| `unfollow.json` | Correct — no `replyToken` as per spec |
| `audio.json` | Correct — `duration` in ms present |
| `video.json` | Correct — `duration` in ms present |

---

## Summary

**Critical**: None  
**Medium**: `memberJoined.json` has `replyToken` that LINE doesn't send in production  
**Low**: `sticker.json` missing `stickerResourceType`; `postback.json` has empty `params: {}` instead of omitting it  

Worker-2 should patch `memberJoined.json` (remove `replyToken`) and `sticker.json` (add `stickerResourceType`) before the IngestProcessor tests (#10) are finalized.
