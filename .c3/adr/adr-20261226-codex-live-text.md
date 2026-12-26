---
id: adr-20261226-codex-live-text
c3-seal: c0df08779c76a847c1c50350dc334b84c29cc148f4641a47dbeaea80bd1b6103
title: codex-live-text
type: adr
goal: Stream a Codex main chat's reply text into the chat as it is generated, through the same chat.live channel the Claude session uses, instead of showing it only when each reply item completes.
status: proposed
date: "2026-12-26"
---

## Goal

Stream a Codex main chat's reply text into the chat as it is generated, through the same chat.live channel the Claude session uses, instead of showing it only when each reply item completes.

## Context

adr-20261008-live-block-streaming gave Claude main chats a live block and scoped it to the Claude SDK session. The Codex app-server already sends each reply's text as item/agentMessage/delta notifications (threadId, turnId, itemId, delta), but isServerNotification did not list the method, so the line was dropped. Text reached the chat only as the assistant\_text entry at item/completed. runTurn, the runner for every non-Claude main chat, also discarded any live HarnessEvent and had no sink, so a Codex reply that streamed for a minute showed only the Running indicator and then arrived whole.

## Decision

codex-app-server-protocol.ts parses item/agentMessage/delta. CodexLiveText in codex-live-block.ts, held on the PendingTurn, folds the deltas of one item into a bounded text LiveBlock and starts a fresh text when a delta names another item, because each agentMessage item settles at its own assistant\_text entry. codex-app-server.ts pushes the block as a live HarnessEvent on the pending turn's queue. runTurn takes an optional onLiveBlock sink and publishes through createLiveBlockPublisher: it shows a block only while its ActiveTurn still owns the chat, clears it when an entry kind settlesLiveBlock names lands, and clears it again in its finally. The coordinator already spreads its registry, which carries onLiveBlock, into the runTurn deps, so the same LiveBlockHub serves both providers. A Codex compaction summary turn publishes nothing, since its text never lands as an entry. Quick-response one-shots and subagents keep ignoring live events.

Rejected: pushing chat.live from codex-app-server.ts directly, which would skip runTurn's ownership check and settle ordering; streaming deltas as transcript entries, rejected by adr-20261008-live-block-streaming for the chat broadcast and ChatOpLog cost. item/reasoning/summaryTextDelta is not streamed: a reasoning item produces no transcript entry, so a thinking block would have no entry of its own to settle on.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-211 | component | Parses item/agentMessage/delta and yields live text blocks for a Codex turn | c3-211#n14538@v1:sha256:852f3b805577e70650dd14f93d4ee2be61dabddc89a5712257c7f9b07f5e42a8 | codex-app-server.ts stays within its module-size allowance |
| c3-210 | component | runTurn publishes live blocks to the coordinator's live-block sink | c3-210#n14450@v1:sha256:8b1ac8668977a427cef96ec35c044e09f6f7bc0772d478bab810e2de2fd8e79c | exhaustive never checks in every HarnessEvent switch |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/codex-app-server.test.ts src/server/claude-turn-runner.test.ts src/server/codex-live-block.test.ts src/server/agent.test.ts | pass; two deltas for one item yield Hel then Hello before the assistant\_text entry, a second item starts fresh, runTurn publishes, clears on the entry and again when the stream ends, and a Codex chat's live text reaches the coordinator's LiveBlockHub |
