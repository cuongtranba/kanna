---
id: adr-20261215-claude-mcp-bearer-in-place
c3-seal: 34079f1be5131a154a68725ab993e00626aac084f745c4085afd04eaa36b56dd
title: claude-mcp-bearer-in-place
type: adr
goal: Keep a live Claude session's OAuth bearers for custom MCP servers fresh in place with the SDK's `Query.setMcpServers`, instead of treating an expired bearer as a respawn trigger, so an idle chat is not torn down and cold-started every token lifetime and a chat holding a background task or workflow stops sending an expired header that makes every call to that MCP server fail with 401.
status: proposed
date: "2026-12-15"
---

## Goal

Keep a live Claude session's OAuth bearers for custom MCP servers fresh in place with the SDK's `Query.setMcpServers`, instead of treating an expired bearer as a respawn trigger, so an idle chat is not torn down and cold-started every token lifetime and a chat holding a background task or workflow stops sending an expired header that makes every call to that MCP server fail with 401.

## Context

`spawnClaudeTurn` in claude-session-spawner.ts recorded the soonest bearer expiry on `ClaudeSessionState.mcpBearersUsableUntil`, and `mcpBearersStale(now)` joined the respawn condition once it passed, unless `isHoldingWork(now)`. The premise was that an MCP header is fixed for the life of the Claude Code process. An idle session therefore paid a full respawn (cold CLI start, every MCP server reconnecting) to change one header, and a session holding work kept the expired header, so every `mcp__<server>__*` call returned 401 until the work ended. With 15-minute tokens both happen every quarter hour. The pinned SDK 0.3.346 (Claude Code 2.1.346) exposes `Query.setMcpServers`; a credential-free probe with `mcpServersDelivery: "initialize"` showed the same process reconnecting an http server with the new `Authorization` header. The call replaces every in-process SDK server, including those passed in the `mcpServers` option, so it must carry the session's `kanna` server. Only the Claude harness (claude, openrouter and custom providers) is affected; Codex and Antigravity respawn on `usableUntil` through their own protocols.

## Decision

`ClaudeSessionHandle` gains an optional `setMcpBearers(oauthBearers)`. The handle that startClaudeSession returns builds the `kanna` SDK server once and keeps it, and one function builds the session's whole MCP set from it plus `buildUserMcpServers(customMcpServers, bearers)`; the start options and `setMcpBearers` both use it, so the set has one owner. `setMcpBearers` sends that set to `q.setMcpServers` and rejects only when Claude Code reports an error for a server that call gave a bearer: a custom server whose id is in the bearer map, matched by name, because `buildUserMcpServers` keys its entries by name. An error for any other server is logged at warn level and ignored, since Claude Code reports every server of the `mcpServers` option as added on a session's first `setMcpServers`, so one server that cannot start (a missing stdio binary, a remote server that is down) would otherwise fail every refresh and respawn an idle chat at each expiry, and a respawn cannot repair it. The SDK keeps an already-registered in-process server of the same name, so `mcp__kanna__*` stays connected. In the spawner, `mcpBearersStale` gives way to `mcpBearersExpired` and `keepMcpBearersFresh`: after expiry a reused session rebuilds the bearers and calls `setMcpBearers`, then moves `mcpBearersUsableUntil` forward. When the handle has no setter, or the call rejects, the old behaviour stands: an idle session respawns, and a session holding work keeps the header and the next turn tries again. The reason is logged. Rejected: refreshing earlier or shortening the respawn window, which still kills background work; `reconnectMcpServer(name)`, which reconnects with the config the process already holds, so the header stays stale.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc "${GOAL}" | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n12968@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce "Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate Claude + Codex agent turns, persist events, and broadcast derived read models." | none |
| c3-210 | component | An expired MCP bearer no longer respawns a reused Claude session; the session handle gains setMcpBearers; the SDK query port gains setMcpServers | c3-210#n13520@v1:sha256:ca6753652cc74facb772fe9c0b2c181c8ccf8285292b29d8bde2240ded58671b "Drive turn lifecycle across providers: start/cancel/resume Claude + Codex sessions, emit normalized transcript events." | ref-provider-adapter: Codex and Antigravity bearer paths are untouched |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Session handle | The kanna SDK server is built once; one function builds the MCP set for start and for setMcpBearers; setMcpBearers rejects only on an error reported for a bearer-carrying server, and logs the rest | src/server/claude-session-start.ts, src/server/harness-types.ts, src/server/claude-sdk-queue.ts |
| Spawner | mcpBearersStale removed from the respawn condition; keepMcpBearersFresh refreshes in place and falls back to respawn when idle | src/server/claude-session-spawner.ts, src/server/claude-session-state.ts |
| Skill | kanna-mcp states the in-place refresh and its fallback | .claude/skills/kanna-mcp/SKILL.md |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| claude-session-spawner.test.ts | an expired bearer is refreshed in place without closing or starting a session, idle or holding work, and moves usableUntil forward; a rejected or missing setter respawns an idle session and keeps a busy one; usable bearers are left alone | bun run test src/server/claude-session-spawner.test.ts |
| claude-session-start.test.ts | setMcpBearers sends the started kanna instance and the new bearer header, rejects on an error for the server it gave a bearer, and resolves when the only error names a server without one | bun run test src/server/claude-session-start.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/claude-session-spawner.test.ts src/server/claude-session-start.test.ts src/server/claude-session-state.test.ts | pass |
| bun run check, bun run check:arch, bun run lint:limits, bun run lint:usestate | exit 0 |
| c3x check | exits 0 |
