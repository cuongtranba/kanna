---
id: c3-203
c3-version: 4
c3-seal: 74f440d14abf9729cdb04b8f616aaae7e8912d28a5abecf6411384e340dace2d
title: auth
type: component
category: foundation
parent: c3-2
goal: Gate the WebSocket and the `/api` routes behind a launch-password session cookie when `--password` is set.
uses:
    - ref-local-first-data
---

# auth

## Goal

Gate the WebSocket and the `/api` routes behind a launch-password session cookie when `--password` is set.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Protect remote/shared servers behind launch-password" |
| Category | foundation |
| Lifecycle | Middleware module bound at HTTP server boot |
| Replaceability | Replaceable provided cookie + 401 contract preserved |

## Purpose

Issues and validates a launch-password session cookie, and blocks unauthenticated `/ws` and `/api` requests when `--password` is set; the static client shell stays public so the client can show its password screen. Better Auth owns credential hashing, session storage, cookie signing and sign-in rate limiting behind a hidden owner user whose credential is the CLI password; Kanna owns the `/auth/*` routes, the origin check and the per-request Secure attribute. The same Better Auth instance is also the OAuth 2.1 authorization server for the remote MCP endpoint (c3-242): the `mcp()` and `jwt()` plugins issue the tokens, an allowlist (`handleOAuth`) is the only way requests reach it, and the launch password is accepted as a bearer through one cached sign-in so the hash check and the limiter stay the only verifier. Non-goals: per-user accounts, multi-tenant auth — single launch password only.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | CLI flag --password provided when sharing | c3-201 |
| Input — paths | Reads auth-secret and auth.db (both 0600) from the data dir | c3-204 |
| Internal state | Sessions, owner credential and rate-limit counters in the Better Auth SQLite database | c3-203 |
| Initialization | Bound by http-ws-server before route registration | c3-202 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Public/shared servers stay safe behind a password | c3-218 |
| Primary path | POST /auth/login → rate-limited Better Auth sign-in for the owner → kanna_session cookie attached to subsequent reqs | c3-202 |
| Alternate — local-only | No password set: no login, but the request origin guard still refuses cross-origin sockets and writes and any non-loopback Host | c3-202 |
| Failure — 401 | Answers 401 to the /ws upgrade and to /api requests without a valid session | c3-101 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | Wider surfaces should set a password | must follow | Local-only bind is unauthenticated; a no-password server beyond loopback still starts, with a logged warning |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| createAuthManager(backend, options) | OUT | Returns the AuthManager (isAuthenticated, validateOrigin, login, logout and status handlers) the HTTP dispatcher calls to gate /ws and /api; createPasswordAuth builds it over the Better Auth backend | c3-202 | src/server/auth.ts, src/server/better-auth.adapter.ts |
| Login endpoint | IN | Accepts password form, sets session cookie | c3-202 | src/server/auth.ts |
| WS auth check | OUT | Rejects upgrade without valid cookie | c3-208 | src/server/auth.ts |
| originMatchesRequest, hasSessionCookie | OUT | Exported pure checks the request origin guard (c3-202) shares with validateOrigin, so one rule says what same-origin means, including the forwarded origin when trust proxy is set | c3-202 | src/server/auth.ts, src/server/request-origin-guard.ts |
| Public share paths | OUT | /api/share/:token needs no session because the HTTP dispatcher answers it before the auth gate; isPublicSharePath is exported but nothing calls it | c3-228 | src/server/http-dispatcher.ts, src/server/auth.ts |
| AuthBackend port | OUT | signIn, getSession, signOut over Better Auth; the only importer of better-auth and the auth database; changing --password rotates the owner credential and deletes every session | c3-203 | src/server/better-auth.adapter.ts |
| handleOAuth allowlist | OUT | AuthBackend.handleOAuth forwards a request to Better Auth only when isRemoteMcpOAuthPath accepts the path (authorize, token, register, revoke, jwks, the well-known documents); everything else returns null, and the bare discovery paths are rewritten to the path-aware form the provider serves | c3-242 | src/server/better-auth-oauth.adapter.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Cookie leakage | Wrong cookie attributes | Token shows up in non-secure context | bun run check + smoke src/server/auth.ts with --password |
| Bypass on WS upgrade | Middleware skipped for upgrade | Unauthorized clients connect | bun run check + manual upgrade smoke against src/server/auth.ts |
| Password brute force | Sign-in bypasses the Better Auth handler, or forwarded IP headers trusted from a non-loopback peer | Repeated wrong passwords never return 429 | bun run test src/server/auth.test.ts |
| Forged client IP evades the OAuth rate limits | A route forwards a client-supplied x-kanna-client-ip to Better Auth, which rate-limits on that header | Eight registrations with eight forged addresses never return 429 | bun run test src/server/remote-mcp/remote-mcp-http-routes.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/auth.ts | c3-203 Contract | Middleware detail | src/server/auth.ts |
| src/server/better-auth.adapter.ts | c3-203 Contract | Better Auth configuration detail | src/server/better-auth.adapter.ts |
| src/server/better-auth-oauth.adapter.ts | c3-203 Contract | Better Auth call detail | src/server/better-auth-oauth.adapter.ts |
