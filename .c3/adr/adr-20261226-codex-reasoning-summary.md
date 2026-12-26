---
id: adr-20261226-codex-reasoning-summary
c3-seal: e57dd9f0552bf5977cfd895cd50681c8c97b3da2ac34a6de7749b0352de3c5c2
title: codex-reasoning-summary
type: adr
goal: 'Show a Codex chat''s reasoning summary the way Claude and Antigravity chats show their thinking: stream item/reasoning/summaryTextDelta as a live thinking block while the model reasons, and keep the completed reasoning item''s summary in the transcript as one assistant\_thinking entry.'
status: proposed
date: "2026-12-26"
---

## Goal

Show a Codex chat's reasoning summary the way Claude and Antigravity chats show their thinking: stream item/reasoning/summaryTextDelta as a live thinking block while the model reasons, and keep the completed reasoning item's summary in the transcript as one assistant\_thinking entry.

## Context

adr-20261226-codex-live-text left item/reasoning/summaryTextDelta unstreamed because a reasoning item produced no transcript entry, so a thinking block would have had no entry of its own to settle on. translateItemToToolResults returned nothing for a reasoning item, and isServerNotification did not list the delta method, so a high-effort Codex turn showed tool rows and the Running indicator but nothing of what the model weighed. The Codex 0.180.0 schema gives a reasoning item summary and content as string arrays, and the delta as threadId, turnId, itemId, delta and summaryIndex. A Codex compaction summary turn diverts only assistant\_text into its summary and appends every other entry kind to the chat. codex-app-server.ts sits near its module-size allowance.

## Decision

translateItemToToolResults turns a completed reasoning item into one assistant\_thinking entry whose text is the non-empty summary parts joined by a blank line; an item with no summary text adds nothing. ReasoningItem types summary and content as string arrays, per the schema. codex-app-server-protocol.ts parses item/reasoning/summaryTextDelta, and CodexLiveBlocks folds its deltas per item into a bounded thinking LiveBlock, putting a blank line where summaryIndex changes so the live text matches the entry that settles it; a new item starts fresh. assistant\_thinking is already a settling kind, so the entry clears the block as assistant\_text clears live text. codex-app-server.ts gets only the dispatch case. runTurn drops assistant\_thinking from a codex\_summary compaction turn, so a summary turn's reasoning never lands in the chat. Raw reasoning content and item/reasoning/textDelta stay out, and turn/start sends no summary setting, so the user's Codex config keeps deciding whether summaries are produced.

Rejected: rendering reasoning as a tool row, since the three reasoning providers share the assistant\_thinking kind and its renderer; a live thinking block with no entry, which vanishes at turn end and leaves nothing in history; forcing summary auto on turn/start, which overrides a user who set model\_reasoning\_summary to none; mixing raw content into the summary, which only open-weight models return.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-211 | component | Translates a reasoning item into an assistant\_thinking entry and streams its summary deltas as live thinking blocks | c3-211#n14586@v1:sha256:21fc08c4c9ef0402c1cd47c8395890072de16e2e1afdb728986855e0498f0c16 | codex-app-server.ts stays within its module-size allowance |
| c3-210 | component | runTurn keeps a codex\_summary turn's assistant\_thinking out of the chat | c3-210#n14498@v1:sha256:d961d972f1a903526d9ebde7a3156d8671d1f00f6cda8906cc61c33032bfd755 | exhaustive never checks in every HarnessEvent switch |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/codex-transcript-translator.test.ts src/server/codex-live-block.test.ts src/server/codex-app-server.test.ts src/server/claude-turn-runner.test.ts | pass; a reasoning item with two summary parts yields one assistant\_thinking entry joined by a blank line, an empty or whitespace-only summary yields none, two deltas for one item yield Pla then Plan and a second item starts fresh, a fake app-server's summary deltas yield live thinking events before the assistant\_thinking entry, and a codex\_summary turn appends no thinking entry |
