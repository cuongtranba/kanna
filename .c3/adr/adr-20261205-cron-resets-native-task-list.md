---
id: adr-20261205-cron-resets-native-task-list
c3-seal: 79819f6eb08ed3907e8fcde970896e7191fb1f57c95340ebeba18027705a13d8
title: cron-resets-native-task-list
type: adr
goal: 'Make an inline cron run start with an empty native Claude task list again: when an inline fire clears the chat''s context and no loop is armed, Kanna resets the chat''s native list (kanna-CHAT_ID under the Claude config dir) the way the CLI''s own resetTaskList does, and records the reset in the chat-task projection so the Tasks card drops the earlier runs'' tasks.'
status: proposed
date: "2026-12-05"
---

## Goal

Make an inline cron run start with an empty native Claude task list again: when an inline fire clears the chat's context and no loop is armed, Kanna resets the chat's native list (kanna-CHAT_ID under the Claude config dir) the way the CLI's own resetTaskList does, and records the reset in the chat-task projection so the Tasks card drops the earlier runs' tasks.

## Context

adr-20261130-native-claude-task-authority deleted the inline cron clear because Kanna stopped owning a task store, on the stated premise that the CLI resets a list once every task in it is completed. That reset exists only in the interactive TUI: the task-list watcher arms a hide timer when every task is completed and its callback calls resetTaskList. A headless SDK session, which is how Kanna runs Claude, never starts that watcher, so a list keyed by chat through CLAUDE\_CODE\_TASK\_LIST\_ID only grows. Chat 1a1ca18a, an inline job firing every 30 minutes, holds 131 task files, all completed, one per run since Dec 1, and the Tasks card shows all of them. The earlier fix for the same symptom (PR 1531) cleared Kanna's own task store, which no longer exists.

## Decision

fireCronJob gains a resetChatTaskList port and calls it right after clearChatContext on an inline run, skipped while deriveLoopState reports an armed loop, as the 1531 fix did. The coordinator implements it with resetClaudeTaskList (src/server/claude-task-list.adapter.ts), which mirrors the CLI reset: it takes the list lock the CLI's proper-lockfile uses (the .lock.lock directory; a fresh one held by another process means the reset is skipped and the next tick retries, a stale one older than 10 s is broken), raises .highwatermark to the highest task id so the CLI never reuses an id, and deletes the task files. Unlike the CLI it resets a list that still has unfinished tasks, because the run that owned them ended with the context the fire just cleared. When the files are gone, EventStore.recordNativeTaskListReset appends native\_task\_list\_reset (listId, no tool use id) if the projection still shows current tasks; the fold marks every task cleared, and compaction keeps only the latest reset per chat, so the log does not grow by one event per run. Rejected: a new list id per run, which leaves one orphaned directory per fire; asking the model to delete its tasks, which is not deterministic; waiting for the CLI, which never resets headless.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-233 | component | The inline fire resets the chat's native task list after clearing context, unless a loop is armed | c3-233#n14512@v1:sha256:2477ebe06fb7d868ad917a936d83f7f091fbb0155be64d1bece73cef5c4f9951 | rule-colocated-bun-test: fire.test.ts covers reset, armed loop and spawn |
| c3-210 | component | The coordinator wires resetChatTaskList to the new claude-task-list adapter, its only IO leaf | c3-210#n13267@v1:sha256:ca6753652cc74facb772fe9c0b2c181c8ccf8285292b29d8bde2240ded58671b | ref-provider-adapter: a Codex chat has no list directory, so the reset is a no-op |
| c3-206 | component | EventStore records native\_task\_list\_reset on the chat-tasks log; compaction keeps the latest one | c3-206#n13040@v1:sha256:e04d56e73404382bba111d31d12fd30ce75cd0fa5acbb6ba5811a68709533460 | ref-event-sourcing: the event uses STORE\_VERSION and replays through the same fold |
| c3-301 | component | NativeTaskEvent gains native\_task\_list\_reset and the bus gains the task.listReset subject | c3-301#n15429@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 | ref-strong-typing: a named union member, no unknown |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Adapter | resetClaudeTaskList locks, raises the high-water mark and deletes task files | claude-task-list.adapter.test.ts |
| Projection | native\_task\_list\_reset clears every task; compaction keeps one reset | event-store-tasks.test.ts |
| Cron | inline fire resets unless a loop is armed; spawn never resets | cron/fire.test.ts |
| Docs | kanna-cron and kanna-loop skills name the headless gap; the wiki cron page already describes the cleared list | .claude/skills/kanna-cron/SKILL.md |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Rotate CLAUDE\_CODE\_TASK\_LIST\_ID per run | Leaves one directory per fire under the Claude config dir, about 48 a day for a half-hourly job, and splits list identity that claudeTaskListId owns |
| Tell the model to delete its tasks at the start of each run | Depends on the model obeying a prompt, which is exactly what drifted in chat 1a1ca18a |
| Reset only an all-completed list, as the CLI does | One unfinished task from a cancelled run would block every later reset and the list would grow again |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| The CLI changes its task file layout or lock | The adapter never throws; a failed reset leaves the list and the projection unchanged and the next tick retries | claude-task-list.adapter.test.ts lock case |
| A reset races a live session writing the list | The fire runs only when the chat is idle with no background work, and the CLI lock is honoured | cron/fire.test.ts busy and background skips |

## Verification

| Check | Result |
| --- | --- |
| bun run test | 10019 passed, 1 skipped |
| bun run check | exit 0 |
| bun run check:arch | exit 0 |
| bun run lint:usestate and bun run lint:limits | exit 0 |
