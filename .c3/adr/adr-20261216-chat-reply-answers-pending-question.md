---
id: adr-20261216-chat-reply-answers-pending-question
c3-seal: f652e9c9c0632014235e9d83bd6fce8c0eaf8f76a13903364d79ed829eb66ffc
title: chat-reply-answers-pending-question
type: adr
goal: 'Let a user answer a pending main-chat `AskUserQuestion` in a Claude chat by typing in the chat box: the typed message reaches the live turn as the answer instead of waiting in the queue behind the question.'
status: proposed
date: "2026-12-16"
---

## Goal

Let a user answer a pending main-chat `AskUserQuestion` in a Claude chat by typing in the chat box: the typed message reaches the live turn as the answer instead of waiting in the queue behind the question.

## Context

A parked question makes `isChatBusy` true, so `sendCommand` queued a chat message until the form was answered and the turn ended, and Claude kept waiting on a question the user thought they had answered. Steer was the only way through, and it cancels the turn: the parked question settles as discarded and Claude reads "The user cancelled this turn before answering." Claude Code (SDK 0.3.346) lets an answer set `annotations[question].unanswered = "replied_in_chat"`, which the tool result echoes, and documents that it must be sent only to a session whose `system/init` lists the `ask_user_question_unanswered_v1` capability, because an older CLI on a strict host refuses the whole answer. The model does not read the annotation value, so the text it should read goes in `answers`. Issue #1683.

## Decision

The Claude harness stream turns the `system/init` capabilities into a `cli_capabilities` harness event, and the session runner records them on the live `ClaudeSessionState` (`acceptsUnansweredQuestions`), never in the transcript. When a chat message reaches a busy chat whose parked tool is a main-chat `ask_user_question` from a Claude SDK provider, the session advertises the capability, the active turn belongs to that session, no turn is starting, nothing is queued, the message has no attachment, is not a slash command and is not from a peer chat, then `replyAnswersParkedQuestion` in claude-send-command.ts injects the message through the session's existing `injectPrompt` first, and only after the session accepts it takes the slot with the new `replied_in_chat` resolution, records the tool result through `recordToolAnswer`, the step `respondTool` uses, and the `user_prompt`, and resolves the question with an `answers` text and the `replied_in_chat` annotation. Injecting first means Claude never reads "the user replied in chat" with no message to read. If the injection is refused, nothing settles and the message is queued as before. `canUseTool` passes an answer's `annotations` through to Claude Code. Rejected: interrupting the turn and starting a new one, which is today's Steer and tells Claude the user cancelled; annotating without the capability check, which a strict older CLI refuses; answering ExitPlanMode, subagent questions, or Codex and Antigravity questions from a chat message.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc "${GOAL}" | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n12968@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce "Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate Claude + Codex agent turns, persist events, and broadcast derived read models." | none |
| c3-210 | component | The send path answers a parked question with a chat reply; the harness gains the cli\_capabilities event; the session state records capabilities; the pending tool slot gains the replied\_in\_chat resolution | c3-210#n13520@v1:sha256:ca6753652cc74facb772fe9c0b2c181c8ccf8285292b29d8bde2240ded58671b "Drive turn lifecycle across providers: start/cancel/resume Claude + Codex sessions, emit normalized transcript events." | ref-provider-adapter: Codex and Antigravity question paths are untouched |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Capability capture | init capabilities become a cli\_capabilities harness event that the runner records on the session | src/server/claude-harness-stream.ts, src/server/claude-session-runner.ts, src/server/claude-session-state.ts, src/server/harness-types.ts |
| Send path | a busy chat with a parked question tries the chat-reply answer before queuing | src/server/claude-send-command.ts, src/server/claude-tool-respond.ts |
| Resolution | chat\_tool\_resolved records replied\_in\_chat; canUseTool forwards annotations | src/shared/types.ts, src/server/pending-tool-slot.ts, src/server/claude-spawn-helpers.ts |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| claude-send-command.test.ts | with the capability the reply is injected, the question settles as replied\_in\_chat and nothing is queued; without it, with a parked plan, with a refused injection or with a slash command the message is queued and the question stays parked | bun run test src/server/claude-send-command.test.ts |
| claude-harness-stream.test.ts, claude-session-runner.test.ts | init capabilities reach the live session and are not stored in the transcript | bun run test src/server/claude-harness-stream.test.ts src/server/claude-session-runner.test.ts |
| claude-spawn-helpers.test.ts | an answer's annotations reach Claude Code | bun run test src/server/claude-spawn-helpers.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test | pass |
| bun run check, bun run check:arch, bun run lint:limits, bun run lint:usestate | exit 0 |
| c3x check | exits 0 |
