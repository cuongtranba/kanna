---
id: c3-228
c3-seal: 964e53685bf629fd559204a27475802f634a4ca2057cc184a43ac6ed9270c2d4
title: session-share
type: component
category: feature
parent: c3-2
goal: Mint time-limited read-only share tokens for Kanna chats, persist frozen snapshots under ~/.kanna/data/shares/, serve them at /share/:token without auth, and delete the files of expired tokens.
uses:
    - ref-cqrs-read-models
    - ref-event-sourcing
    - ref-local-first-data
    - ref-side-effect-adapter
    - ref-strong-typing
---

## Goal

Mint time-limited read-only share tokens for Kanna chats, persist frozen snapshots under ~/.kanna/data/shares/, serve them at /share/:token without auth, and delete the files of expired tokens.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Provide opt-in session sharing without requiring recipient auth" |
| Category | feature |
| Lifecycle | Service started at boot; route registered before HTTP server binds; sweep timer fires on interval |
| Replaceability | Replaceable provided token mint, snapshot GET, and sweep contract preserved |

## Purpose

Owns the complete lifecycle of a read-only session share: receive mint request from ws-router (c3-208), build a frozen JSON snapshot from the event store (c3-206), persist it under ~/.kanna/data/shares/<token>.json (mode 0600) via snapshot-store adapter, append share.token_minted to the shares JSONL log (c3-206), return the public URL. Serves the snapshot JSON at GET /api/share/:token, which the HTTP dispatcher (c3-202) answers before its auth check; the client page /share/:token renders it. Runs a TTL sweep that deletes expired files. Non-goals include live transcript streaming to viewers, per-viewer access logs, multi-tenant user accounts, and hosting snapshots outside ~/.kanna/.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Server running; the chat exists. Public reachability is a deployment concern, not a runtime gate. | c3-206 |
| Input — ws-router | share.mint command whose payload carries chatId and an optional ttlHours; mint receives originHost captured at WS upgrade and uses it as the base URL | c3-208 |
| Input — event-store | Replayed event log for the target chat | c3-206 |
| Input — snapshot sources | Chat title, creation time and transcript entries from the event store | c3-206 |
| Input — paths-config | ~/.kanna/data/shares/ directory resolved at boot | c3-204 |
| Internal state | In-memory share projection (token → ShareRecord) rebuilt from shares JSONL on startup | c3-228 |
| Initialization | SessionShareService registered in server bootstrap; HTTP route added to c3-202 | c3-202 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Owner receives a URL they can paste to any browser; recipient sees the frozen transcript rendered by the chat's own row components, and generative views show the data captured at mint | c3-2 |
| Primary path | ws share.mint → build snapshot (allowlisted entries plus frozen dataset rows) → write file (mode 0600) → append share.token_minted → return ${originHost}/share/<token> | c3-208 |
| Alternate — legacy snapshot | A version 1 snapshot minted before the transcript-entry format is upgraded in the viewer; tool results pair with calls by order because v1 kept no tool id | c3-228 |
| Alternate — revoke | share.revoke, or deleting the chat → append share.token_revoked → delete the file | c3-208 |
| Alternate — sweep expiry | runSweep, at boot and every 24 hours, deletes the file of each unrevoked token past expiresAt; no event is appended | c3-228 |
| Alternate — startup replay | On boot, replay shares JSONL; expiresAt is checked on every read, so a token past TTL is refused | c3-206 |
| Failure — snapshot read error | File missing on GET: return 500 snapshot_read_failed | c3-228 |
| Failure — expired token on GET | Token past TTL or revoked: return 410 Gone | c3-228 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | Snapshots must live under ~/.kanna/data/shares/ (mode 0600) | must follow | No remote upload |
| ref-event-sourcing | ref | share.token_minted and share.token_revoked appended before the projection changes | must follow | Shares log is append-only JSONL |
| ref-cqrs-read-models | ref | Share lookup reads from in-memory projection rebuilt from shares log | must follow | No direct disk scan for token lookup |
| ref-side-effect-adapter | ref | All fs reads/writes in snapshot-store.adapter.ts only | must follow | No direct fs calls in service or route |
| ref-strong-typing | ref | ChatSnapshot, ShareRecord, share event payloads — no any | must follow | bun run typecheck |
| adr-20260524-session-share | adr | Original decision record. Tunnel precondition row superseded by adr-20260525-share-decouple-tunnel. | governs this component | Accepted |
| adr-20260525-share-decouple-tunnel | adr | Removes the cloudflared-tunnel precondition: mint accepts a baseUrl argument supplied by the ws-router from the WS upgrade request origin. | governs this component | Implemented |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| mintToken({chatId, ttlHours}, baseUrl) | IN | ttlHours defaults to the shareDefaultTtlHours setting. Builds snapshot, persists file, appends event, returns ${baseUrl}/share/<token>. Caller (ws-router) passes the request origin captured at WS upgrade. | c3-208 | src/server/session-share/index.ts |
| buildChatSnapshot | IN | Version 2 snapshot: TranscriptEntry list restricted by shareableEntries (prompts, assistant text and thinking, tool calls and results, results, errors, compaction and interrupt markers; no account info, system init, attachments, hidden entries, or debugRaw beyond the tool_use_result sidecar) plus datasets keyed by datasetFreezeKey | c3-306 | src/server/session-share/snapshot-builder.ts |
| freezeDataset | OUT | GenUIDatasetService.freeze loads each non-inline dataset a kanna-ui view declares under the chat's own authorization and keeps only the columns the declaration reads; an unapproved MCP tool or an oversized result is recorded as unavailable, never called or truncated | c3-240 | src/server/genui/dataset-service.ts |
| GET /api/share/:token | IN | Returns ok and the frozen ChatSnapshot JSON if valid; 404 if unknown; 410 if expired or revoked; 500 if the file is missing | c3-202 | src/server/session-share/http-routes.ts |
| runSweep() | IN | Deletes the file of each unrevoked token past TTL and returns the count | internal timer | src/server/session-share/index.ts, src/server/session-share/sweep.ts |
| snapshot-store adapter | IN/OUT | readSnapshot(token), writeSnapshot(token, data), deleteSnapshot(token) | c3-204 | src/server/session-share/snapshot-store.adapter.ts |
| share projection | IN | Projects share events into Map<token, ShareRecord>; rebuilt on startup replay | c3-206 | src/server/session-share/share-projection.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Auth bypass widened | /api/share/ prefix check widened, or a protected route moved ahead of the dispatcher's auth check | Unauthenticated requests reach protected routes | bun run test src/server/auth.test.ts: an API path without a session still returns 401 |
| Snapshot disk leak | Sweep timer stopped or runSweep stops deleting | ~/.kanna/data/shares/ grows unbounded | bun run test src/server/session-share/session-share.test.ts: asserts expired snapshots are deleted |
| Stale snapshot served | GET route reads file without checking projection expiry | Expired token returns 200 instead of 410 | bun run test src/server/session-share/http-routes.test.ts: expired fixture returns 410 |
| Event schema drift | New share event kind added without projection handler | Replay corrupts in-memory map | bun run test src/server/session-share/share-projection.test.ts covers all event kinds |
| Token collision | PRNG weakness produces duplicate 256-bit token | Two chats share same file | bun run test src/server/session-share/token.test.ts |
| Private data published | An entry kind or field added to the snapshot without review | A public link shows an email, attachment path, or raw provider payload | bun run test src/server/session-share/snapshot-builder.test.ts |
| Viewer diverges from chat | Share view gets its own renderer again | Tool calls render as raw JSON | bun run test src/client/app/share-view/ShareViewPage.test.tsx |
| Dataset columns leak | Frozen rows keep columns the view never reads | A shared report carries unrelated columns | bun run test src/server/genui/dataset-service.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/session-share/index.ts | c3-228 Contract: mintToken | Orchestration detail | src/server/session-share/index.ts |
| src/server/session-share/snapshot-builder.ts | c3-228 Contract: buildChatSnapshot | Snapshot assembly detail | src/server/session-share/snapshot-builder.ts |
| src/server/session-share/shareable-entries.ts | c3-228 Contract: buildChatSnapshot | Allowlist detail | src/server/session-share/shareable-entries.ts |
| src/server/session-share/http-routes.ts | c3-228 Contract: GET /api/share/:token | HTTP framework detail | src/server/session-share/http-routes.ts |
| src/server/session-share/snapshot-store.adapter.ts | c3-228 Contract: snapshot-store adapter | fs implementation detail | src/server/session-share/snapshot-store.adapter.ts |
| src/server/session-share/share-projection.ts | c3-228 Contract: share projection | Projection implementation | src/server/session-share/share-projection.ts |
| src/server/session-share/sweep.ts | c3-228 Contract: runSweep | Timer detail | src/server/session-share/sweep.ts |
| src/server/session-share/http-routes.test.ts | c3-228 Contract: GET /api/share/:token | Test fixture detail | src/server/session-share/http-routes.test.ts |
