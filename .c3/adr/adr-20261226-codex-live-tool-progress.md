---
id: adr-20261226-codex-live-tool-progress
c3-seal: 736b1960753a1451d8601c4602435ac23c1fa6eb820baa7b63ba601a9576411a
title: codex-live-tool-progress
type: adr
goal: 'While a Codex command or MCP tool call is in flight, show its latest activity as the chat''s live block, and remove the block when that item completes: the last non-empty line of a command''s output, or the latest progress message of an MCP tool call.'
status: proposed
date: "2026-12-26"
---

## Goal

While a Codex command or MCP tool call is in flight, show its latest activity as the chat's live block, and remove the block when that item completes: the last non-empty line of a command's output, or the latest progress message of an MCP tool call.

## Context

adr-20261226-codex-live-text gave Codex chats live reply text through chat.live, and named item/commandExecution/outputDelta and item/mcpToolCall/progress (new in Codex 0.180.0) as follow-up work. isServerNotification did not list either method, so the lines were dropped, and a Codex command that ran for minutes showed only a spinner on its Bash row until item/completed. A chat has one live block while a Codex turn can run commands in parallel and interleave them with reply text, and tool\_result is not a settling kind, so a tool's block is not cleared by its own entry. codex-app-server.ts sits near its module-size allowance.

## Decision

codex-app-server-protocol.ts parses both notifications. CodexLiveText grows into CodexLiveBlocks (codex-live-block.ts), held on the PendingTurn and built with a sink that pushes a live HarnessEvent onto the turn's queue; it is the one owner of a Codex turn's live block. It records each started tool item's name from the tool\_call entry translateItemToToolCalls already builds, keeps each reply item's text apart from the record of which item is shown, keeps a bounded tail of each running command's output with ANSI escapes stripped, and shows a tool\_use block whose subject is bounded by boundLiveSubject in live-block.ts, now shared with the Claude accumulator. An update for an item that never started in the pending turn is ignored. item/completed clears the block only when the completed item is the tool whose block is shown, so a parallel command finishing never wipes another's progress or the reply text, and a reply item's text is still settled by its assistant\_text entry. A live HarnessEvent may carry a null block, which LiveBlockPublisher.show treats as a clear, so neither runner adds a branch. codex-app-server.ts gets only the dispatch lines.

Rejected: adding tool\_result to the settling kinds, which the client and Claude chats share and which would clear live text whenever any parallel result lands; streaming the whole command output as a live text block, which duplicates the tool\_result that adr-20261008-live-block-streaming kept out of the live channel; a new LiveBlock kind, since tool\_use with a subject already renders this; pushing chat.live from codex-app-server.ts directly, which skips runTurn's ownership check.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-211 | component | Parses command output and MCP progress notifications and yields live tool\_use blocks for a Codex turn | c3-211#n14570@v1:sha256:ff401ed0098e074d0a2db575eac0117ac2ce4ba08846e7d16db685dcb69dc4e2 | codex-app-server.ts stays within its module-size allowance |
| c3-210 | component | A live event carrying no block clears the block runTurn published | c3-210#n14482@v1:sha256:02734cb8bb3703f06672da567846c106de74f26b49250d635e1066dc20c88853 | exhaustive never checks in every HarnessEvent switch |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/codex-live-block.test.ts src/server/codex-app-server.test.ts src/server/claude-turn-runner.test.ts | pass; the last non-empty output line is the subject, ANSI escapes are stripped, a long subject is bounded, reply text survives a command's output shown in between, completing an item that is not shown pushes no clear, MCP progress yields a tool\_use block named for the MCP tool and its completion clears it before the tool\_result entry, and a null live event clears the published block |
