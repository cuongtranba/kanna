---
id: adr-20261201-surface-sdk-warnings
c3-seal: 72e64feaf385cd4d0b36e3ec227a17867e259aee722291ac7db919b082cda48c
title: surface-sdk-warnings
type: adr
goal: 'Surface two Claude Agent SDK warnings that `normalizeClaudeStreamMessage` dropped: `system/informational` at level `warning` or `suggestion` (or with `prevent_continuation`), and `system/session_writes_lost`. Map both to the existing `status` transcript entry with a new optional `persistent` flag, which keeps the row visible after later messages and renders it as a still warning instead of the pulsing activity line.'
status: proposed
date: "2026-12-01"
---

## Goal

Surface two Claude Agent SDK warnings that `normalizeClaudeStreamMessage` dropped: `system/informational` at level `warning` or `suggestion` (or with `prevent_continuation`), and `system/session_writes_lost`. Map both to the existing `status` transcript entry with a new optional `persistent` flag, which keeps the row visible after later messages and renders it as a still warning instead of the pulsing activity line.

## Context

The normalizer had no branch for either subtype, so they fell through to an empty result and never reached the event log, the transcript or the UI. The SDK sends `settings_not_in_effect`, `managed_hooks_not_loaded` and `hook_no_verdict` as informational warnings about Kanna's own configuration, and sends `session_writes_lost` after the turn's result when a full disk or quota kept Claude Code from saving the transcript, so the next resume can miss turns. A plain `status` entry is not enough: the transcript shows a status only while it is the last message, and renders it pulsing. Issue 1568 records the reproduction.

## Decision

Extend `StatusEntry` with an optional `persistent` boolean (additive in the zod schema, so existing event logs still parse). The normalizer emits `status` entries with `persistent: true` for informational warnings and suggestions, for any informational line with `prevent_continuation`, and for `session_writes_lost`, whose text names the error code and what was lost. Informational `info` and `notice` lines stay out, as the SDK documents them as transcript-mode-only or inactive. `KannaTranscript` shows a persistent status wherever it sits, and `StatusMessage` renders it with a warning icon and warning text, without the pulse. A new entry kind was rejected because the persistent warning is still a one-line status from the provider and needs no data beyond its text; Kanna takes no action on lost writes beyond telling the user.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-210 | component | Adds informational and session\_writes\_lost branches to normalizeClaudeStreamMessage, emitting the existing status entry kind | c3-210#n5826@v1:sha256:ca6753652cc74facb772fe9c0b2c181c8ccf8285292b29d8bde2240ded58671b "Drive turn lifecycle across providers: start/cancel/res" | Colocated normalizer tests cover each level and the lost-writes text |
| c3-301 | component | StatusEntry gains an optional persistent field in transcript-types and its zod schema | c3-301#n15302@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 "Declare core domain types (projects, chats, turns, transcript entries, provider catalog shape) shared by client and server." | Field is optional so stored events parse unchanged |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-event-sourcing | The persisted status entry gains one optional field; older events stay valid | ref-event-sourcing#n7397@v1:sha256:1ff5f5fcbeeb85e1ccfe24b3e3e63babaec81436d2a50381b8e0b560132fd0aa "Every state mutation is first captured as an immutable " | comply |
| ref-tool-hydration | c3-210 cites it; the new branches emit a non-tool status entry and leave tool-call hydration untouched | ref-tool-hydration#n16128@v1:sha256:376e5fee261bd3b463633f19523020439854d9bd11ddc28ff5cffe12d8ed485e "Provider tool calls (Read, Edit, Bash, plan, diff, ...) are normalized into unified transcript entries by src/shared/tools.ts before rendering." | review |
| ref-strong-typing | The new field is a named, optional type in src/shared with a matching schema | ref-strong-typing#n16095@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af "No any / untyped shapes at boundaries — everything that crosses client↔server, provider↔coordinator, or log↔read-model is a named type in src/shared or the owni" | comply |
| ref-colocated-bun-test | New cases sit in the colocated test files | ref-colocated-bun-test#n15890@v1:sha256:21109196beee9320d022834bf1118ff1f09000f2d2b1009e74dd42bb16896135 "Tests sit next to the file under test, named *.test.ts(x), and run on Vitest through vp test inside the Bun runtime — no separate test directory, no second runn" | comply |
| ref-provider-adapter | Only the Claude SDK normalizer changes; Codex and Antigravity translators never see these messages | ref-provider-adapter#n7463@v1:sha256:6c354267518fab769e6ba895dc71c3d27f8216ea10e1cb84a52a488e8ff7e972 "Normalize Claude Agent SDK and Codex App Server into on" | comply |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-strong-typing | The persisted StatusEntry crosses the event-log boundary; persistent is declared in the type and the zod schema together, with no casts | rule-strong-typing#n16289@v1:sha256:7e110467821b764c655f13db69c1331592e23c71af38ac5825037c97b15ea180 "All values crossing a Kanna boundary (client↔server WebSocket envelopes, JSONL events↔read-models, provider adapter↔agent coordinator, shared module exports) mu" | comply |
| rule-colocated-bun-test | New cases live in claude-message-normalizer.test.ts and KannaTranscript.test.tsx next to the code | rule-colocated-bun-test#n16227@v1:sha256:48dcb9602c7cfb6e2a8b3933fc13f87f51f51520d2d99aaa9ab9569233ccff2b "Every Kanna test must sit next to the file under test, share its basename" | comply |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Normalizer | informational and session\_writes\_lost branches emit persistent status entries | src/server/claude-message-normalizer.ts |
| Contract | optional persistent on StatusEntry and its schema | src/shared/transcript-types.ts |
| Client | persistent status stays visible and renders as a still warning | src/client/components/messages/StatusMessage.tsx |

## Underlay C3 Changes

| Underlay area | Exact C3 change | Verification evidence |
| --- | --- | --- |
| N.A - runtime-behavior ADR | No C3 CLI, validator, schema or template change | c3x check clean post-change |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| src/server/claude-message-normalizer.test.ts | Fails if a warning, suggestion, prevent\_continuation line or lost-writes message stops surfacing, or if info and notice lines start surfacing | bun run test src/server/claude-message-normalizer.test.ts |
| src/client/app/KannaTranscript.test.tsx | Fails if a persistent status is hidden by a later message or pulses | bun run test src/client/app/KannaTranscript.test.tsx |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/claude-message-normalizer.test.ts src/client/app/KannaTranscript.test.tsx | pass |
