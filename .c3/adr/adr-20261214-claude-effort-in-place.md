---
id: adr-20261214-claude-effort-in-place
c3-seal: b1fadea975e442f2c4112d2ef71128276c83276e38a0e661ec47f47778d1ed4c
title: claude-effort-in-place
type: adr
goal: Change a live Claude session's reasoning effort in place with the SDK's `Query.applyFlagSettings({ effortLevel })`, the way a model change already goes through `setModel`, instead of closing the Claude Code process and resuming the chat in a new one, so a user who changes effort mid-chat keeps the session's background tasks, monitors and SDK workflows.
status: proposed
date: "2026-12-14"
---

## Goal

Change a live Claude session's reasoning effort in place with the SDK's `Query.applyFlagSettings({ effortLevel })`, the way a model change already goes through `setModel`, instead of closing the Claude Code process and resuming the chat in a new one, so a user who changes effort mid-chat keeps the session's background tasks, monitors and SDK workflows.

## Context

`spawnClaudeTurn` in claude-session-spawner.ts treated `session.effort !== args.effort` as a respawn trigger, beside the endpoint fingerprint, cwd, fork, additional directories, loop arming, harness key, a pending context clear and a stale MCP bearer. The respawn closes the CLI process with `q.close()`, which ends every background Bash task, Monitor and SDK workflow that process ran, unregisters the chat's workflow directory and pays a cold CLI start before the turn. The trigger dates from the first persistent-session commit and no ADR gave a reason for it. Effort is not carried in the spawn environment, so nothing needs a new process. The pinned SDK 0.3.346 (Claude Code 2.1.346) exposes `Query.applyFlagSettings`, which merges into the flag settings layer mid-session; `effortLevel: null` returns the session to the model's default effort, and the call rejects when a value would make Claude Code discard the flag settings layer. A live probe against a fake Anthropic endpoint showed the next request in the same process carrying the new effort. Codex sends effort per turn and Antigravity already sets it in place, so only the Claude harness (claude, openrouter and custom providers) is affected.

## Decision

`ClaudeSessionHandle` gains an optional `setEffort(effort)`. The handle that startClaudeSession returns implements it as `q.applyFlagSettings({ effortLevel: toSdkEffort(effort) ?? null })`: Kanna's undefined effort means the model default, so it sends null rather than omitting the key, which would leave the earlier level in force; it sends no `ultracode` key. Effort leaves the respawn condition. A reused session is retuned by one function, retuneReusedSession, in a fixed order: model first, because Claude Code clamps the effort to the current model's support, then effort, then permission mode. When the handle has no setter or the setter rejects, the session cannot be retuned and the turn takes the respawn path as before, which stays correct and is only the expensive path. The setter is optional on the handle, like injectPrompt and pushChannelPrompt, because a handle that cannot change effort in place has exactly one correct behaviour, the respawn, and the spawner already owns it. Rejected: setMaxThinkingTokens, which sets a thinking budget and not the effort level; updateSettings for userSettings, which writes the user's settings file and does not set the running session's level.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc "${GOAL}" | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n12968@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce "Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate Claude + Codex agent turns, persist events, and broadcast derived read models." | none |
| c3-210 | component | The spawner no longer respawns on an effort change and retunes a reused session in place; the session handle gains setEffort; the SDK query port gains applyFlagSettings | c3-210#n13520@v1:sha256:ca6753652cc74facb772fe9c0b2c181c8ccf8285292b29d8bde2240ded58671b "Drive turn lifecycle across providers: start/cancel/resume Claude + Codex sessions, emit normalized transcript events." | ref-provider-adapter: Codex and Antigravity effort paths are untouched |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Session handle | setEffort maps Kanna effort to the SDK effort level, undefined to null | src/server/claude-session-start.ts, src/server/harness-types.ts, src/server/claude-sdk-queue.ts |
| Spawner | effort removed from the respawn condition; retuneReusedSession sets model, then effort, then permission mode and returns false when effort cannot be set in place | src/server/claude-session-spawner.ts |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| claude-session-spawner.test.ts | effort changes in place without closing or starting a session and keeps background tasks; clearing effort is set in place; the model is set before the effort; a rejected or missing setter respawns with the new effort | bun run test src/server/claude-session-spawner.test.ts |
| claude-session-start.test.ts | setEffort sends effortLevel, null for no effort, and rejects when Claude Code refuses | bun run test src/server/claude-session-start.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/claude-session-spawner.test.ts src/server/claude-session-start.test.ts | pass |
| bun run check, bun run check:arch, bun run lint:limits, bun run lint:usestate | exit 0 |
| c3x check | exits 0 |
