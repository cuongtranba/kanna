---
id: adr-20261207-antigravity-native-fork
c3-seal: def8722bb0343406424385440970a30daa445068edd43c2d7ff0e797a7442af8
title: antigravity-native-fork
type: adr
goal: 'Fork an Antigravity chat natively: when agy advertises the ACP session/fork capability, the forked chat branches the source agy conversation with session/fork and sends its first prompt without the text history primer; an older agy or a recoverable fork failure keeps the session/new plus primer path.'
status: proposed
date: "2026-12-07"
---

## Goal

Fork an Antigravity chat natively: when agy advertises the ACP session/fork capability, the forked chat branches the source agy conversation with session/fork and sends its first prompt without the text history primer; an older agy or a recoverable fork failure keeps the session/new plus primer path.

## Context

adr-20261117-antigravity-acp-provider recorded that a fork starts a new session, because agy 1.5.9 had no fork. The forked chat's only view of the source was the history primer, which renders a tool call as its name alone and is capped at PRIMER\_MAX\_CHARS (60,000 characters), and agy's own state (compaction summary, plan, model, thinking level) did not carry over. agy 1.5.23 added the standard ACP session/fork method, advertised through sessionCapabilities.fork in the initialize result, which branches an existing conversation into a new session ready for prompts. Claude and Codex chats already fork natively, and the primer decision for them was fixed in PR 1617: a native fork carries the history, so the first prompt is sent without the primer. For Antigravity the fork outcome is only known after startSession, because agy may not advertise the capability or may fail the fork.

## Decision

AntigravityAcpManager.startSession takes pendingForkSessionToken, mirroring the Codex driver. It reads agentCapabilities.sessionCapabilities.fork from the initialize result; when the capability is present and a fork token is pending, openSession sends session/fork with sessionId set to the source token, the chat's cwd, the same mcpServers as session/new and session/resume (custom MCP servers plus the main scope's bridge grant), and the developer instructions in \_meta.antigravity.systemPrompt.append, because whether agy carries them across a fork is not documented. A recoverable error (the same not-found family that already makes session/resume fall back) falls through to session/resume or session/new; any other error fails the start. startSession returns the session token and whether the session was forked. The turn starter computes the prompt after the provider session starts: shouldInjectPrimer takes a forkedNatively flag, which is the pending fork for Claude and Codex (they always fork natively) and the reported fork outcome for Antigravity, so the primer is sent only when the session lacks the history. The pending fork token is cleared only once a session token came back, as the Codex branch already does. providerForksNatively is deleted because the decision now comes from the fork outcome. No minimum agy version is required.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-250 | component | startSession forks with session/fork when agy advertises it and reports whether it forked | c3-250#n15410@v1:sha256:bce736909919a21896937098336b7a67ac4b1f9d00fe701a4df8665b88a78a3c | ref-strong-typing: the initialize result is narrowed with objectField, no casts |
| c3-210 | component | The turn starter passes the pending fork token to the Antigravity manager and decides the primer from the fork outcome | c3-210#n13305@v1:sha256:ca6753652cc74facb772fe9c0b2c181c8ccf8285292b29d8bde2240ded58671b | ref-provider-adapter: the coordinator passes the token and never speaks ACP |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-provider-adapter | The coordinator passes the fork token and the ACP wire stays in the manager | ref-provider-adapter#n16189@v1:sha256:6c354267518fab769e6ba895dc71c3d27f8216ea10e1cb84a52a488e8ff7e972 | comply |
| ref-side-effect-adapter | No new IO; agy is still spawned only by antigravity-spawn.adapter.ts | ref-side-effect-adapter#n16221@v1:sha256:d97da3a35cbbfc743202e4b37a53c5ae837c6f8c802bdd22685991e0bfe439ee | comply |
| ref-strong-typing | The initialize result is narrowed with objectField, no casts or unknown | ref-strong-typing#n16260@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af | comply |
| ref-event-sourcing | No new event; the existing pending\_fork\_session\_token\_set is cleared only after a session token | ref-event-sourcing#n16123@v1:sha256:1ff5f5fcbeeb85e1ccfe24b3e3e63babaec81436d2a50381b8e0b560132fd0aa | comply |
| ref-tool-hydration | Transcript entries and tool results are unchanged | ref-tool-hydration#n16293@v1:sha256:376e5fee261bd3b463633f19523020439854d9bd11ddc28ff5cffe12d8ed485e | N.A - no tool hydration change |
| ref-colocated-bun-test | The new tests sit next to their modules | ref-colocated-bun-test#n16055@v1:sha256:21109196beee9320d022834bf1118ff1f09000f2d2b1009e74dd42bb16896135 | comply |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-strong-typing | Capability decoding crosses a JSON boundary | rule-strong-typing#n16454@v1:sha256:7e110467821b764c655f13db69c1331592e23c71af38ac5825037c97b15ea180 | comply |
| rule-colocated-bun-test | The fork and primer tests are colocated | rule-colocated-bun-test#n16392@v1:sha256:48dcb9602c7cfb6e2a8b3933fc13f87f51f51520d2d99aaa9ab9569233ccff2b | comply |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| ACP runtime | Fork capability decoding, session/fork with fallback, the forked flag on startSession | src/server/antigravity-acp.test.ts |
| Turn starter | Primer computed per provider branch from the fork outcome; pending token cleared only after a session token | src/server/claude-turn-starter.test.ts |
| Primer | shouldInjectPrimer takes forkedNatively; providerForksNatively removed | src/server/history-primer.test.ts |
| Test helper | FakeAcpAgent advertises configurable agentCapabilities and answers session/fork | src/server/test-helpers/fake-acp-process.ts |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Keep the primer-only fork | Tool inputs and outputs are dropped and history past 60,000 characters is lost |
| Replay the transcript with session/load | The same lossy text path plus a protocol round trip |
| Call ACP from the turn starter | Leaks the protocol out of c3-250; the coordinator should only pass the token, as it does for Codex |
| Require agy 1.5.23 | Breaks users on older agy; the capability check keeps the old path for them |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| agy rejects or duplicates the \_meta instructions on session/fork | Instructions are appended the same way as on session/new; a live run decides whether to drop them | Live run on agy 1.5.23 or later, not run yet |
| A fork that fails after the capability check | Recoverable errors fall back to session/new with the primer; other errors fail the start and leave the pending token for a retry | src/server/antigravity-acp.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/antigravity-acp.test.ts src/server/claude-turn-starter.test.ts src/server/history-primer.test.ts | Required green before merge |
| bun run check, bun run check:arch, bun run lint:limits and bun run lint:usestate | Required green before merge |
| Live fork of an Antigravity chat on agy 1.5.23 or later | Not run: agy is not installed in the KSEP container |
