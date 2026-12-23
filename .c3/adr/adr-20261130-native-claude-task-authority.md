---
id: adr-20261130-native-claude-task-authority
c3-seal: d2af5fbbe429e31e6f6ca2e1e1a6a1907f33cb126bab1a70931685b76b37a4dd
title: native-claude-task-authority
type: adr
goal: Make Claude's native task list (TaskCreate, TaskUpdate, TaskGet, TaskList in the installed Agent SDK 0.3.332) the only task authority for Claude sessions in Kanna. Kanna stops owning a writable task store, stops exposing its own task tools, and stops turning markdown files into tasks; it keeps one native list per chat by setting CLAUDE_CODE_TASK_LIST_ID on every Claude spawn and only observes successful native tool results into a read-only projection for the UI, loop wakes, history and reconnect.
status: proposed
date: "2026-11-30"
---

## Goal

Make Claude's native task list (TaskCreate, TaskUpdate, TaskGet, TaskList in the installed Agent SDK 0.3.332) the only task authority for Claude sessions in Kanna. Kanna stops owning a writable task store, stops exposing its own task tools, and stops turning markdown files into tasks; it keeps one native list per chat by setting CLAUDE_CODE_TASK_LIST_ID on every Claude spawn and only observes successful native tool results into a read-only projection for the UI, loop wakes, history and reconnect.

## Context

Kanna ran two task systems side by side. Its own event-sourced store (ids k:..., written by eight mcp__kanna__task_* tools including an atomic claim protocol for parallel loops, seeded by setup_loop, imported from a tracking file, cleared by inline cron runs, and recommended by the system prompt) competed with Claude's native task list (ids n:..., mirrored from TaskCreate and TaskUpdate results). The two diverged in practice: the model saw both tool sets; Kanna's /clear starts a new Claude session, so the native list (kept under ~/.claude/tasks/SESSION_ID) was stranded and Kanna marked its mirror stale; an in-process native subagent writes the session's own list in SDK 0.3.332 (verified live: its TaskCreate took id 8 after the parent's 1 to 7) but the mirror scoped it as a separate list; an update for an unseen id fabricated a task; a TaskList reconcile deleted completed history; the tracking-document tools seeded a Completed/Remaining task skeleton, a third hand-written task list. The production data dir holds 2,462 Kanna-owned tasks in 441 chats, 107 of them unfinished across 55 chats, and 452 notes. The CLI documents CLAUDE_CODE_TASK_LIST_ID as the way to share one list across sessions, says tasks persist across compaction, resets a list once every task is completed, and moves the list on its own /clear. Codex keeps its own update\_plan, rendered as todo\_write, and never had Kanna's task tools.

## Decision

claudeTaskListId(chatId) (src/shared/chat-tasks/types.ts) is the one owner of list identity, and withChatTaskList sets CLAUDE_CODE_TASK_LIST_ID=kanna-CHAT_ID on every Claude session a chat starts, main turns and that chat's Claude subagent runs alike, and strips an inherited value from sessions with no chat. The projection observes TaskCreate, TaskUpdate, TaskGet and TaskList results from the main transcript and from Claude subagent run entries, successful results only, as native\_task\_created, \_updated, \_deleted, \_listed and \_fetched events with listId and sourceToolUseId, at v STORE\_VERSION (replay resets the whole history on any other version). The fold dedupes by tool use id, ignores updates for unseen ids, folds only this chat's listId, and on an authoritative TaskList marks absent completed tasks cleared and absent unfinished tasks missing, never completed. All eight Kanna task tools, claim\_id, the seed and tracking-file import paths, the cron clear and the task-doc skeleton are deleted; setup\_loop refuses tracking\_file and turns chunk\_hint into a TaskCreate step in the first loop turn. Loops plan with the native tools: the orchestrator is the only scheduler, a started task's owner is its worker run id, worktree and branch ride description lines, the wake's loop-state block reports owner run liveness read-only, and integrate\_loop\_branches merges completed tasks' branches from the projection. Legacy events stay on disk and replay into projection.legacy read-only; the Tasks card counts unfinished ones and its Recreate as native tasks button (chat.recreateLegacyTasks) queues a visible prompt asking the agent to recreate the ones that still matter with metadata kannaLegacyTaskId, which marks them moved. A Kanna-owned writable store, a dual-write bridge and automatic import were rejected because each keeps a second authority.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-226 | component | The mcp\_\_kanna\_\_ tool surface loses the eight task tools and claim\_id, gains integrate\_loop\_branches, setup\_loop refuses tracking\_file, and the tracking-document tools stop seeding a task skeleton | c3-226#n13828@v1:sha256:e14c7a5eda7625090863922ce33c4ae959723c87669ef63d8039c817df2abf79 "kanna-mcp-host" | ref-tool-hydration: TaskCreate and TaskUpdate normalisation in src/shared/tools.ts now carries description, owner, dependencies and metadata |
| c3-206 | component | The chat-tasks log gains native\_task\_\* observation events, observed from appendMessage and from Claude subagent entries; the claim decide path and the cron clear are removed | c3-206#n12831@v1:sha256:c60cae2a70d879ac0bddff8199c2ab035d8d554518d707ca0965848ab84b5155 "event-store" | ref-event-sourcing: new events use STORE\_VERSION so replay keeps history; legacy events stay replayable and are never written |
| c3-210 | component | Claude spawns set the per-chat task list id; loop prompts, wake prompt, setup\_loop seeding, the cron inline run and the legacy recreate command move to native tasks | c3-210#n13058@v1:sha256:665854e925315d2fa9d4149dd4217fe6acb53b625fd6cc26cd6a06f52f22c20a "agent-coordinator" | ref-provider-adapter: Codex keeps update\_plan; only Claude spawns get the list id |
| c3-112 | component | The Tasks and Progress card renders missing native tasks and the retired-task count with its Recreate action | c3-112#n11788@v1:sha256:f84cfa79034f3b66fe26c12fbbfe994aec1ce09f848447d3741046b376f34467 "chat-page" | kanna-react-style: the action runs through runPendingAction and renders its pending state |
| c3-301 | component | Shared contracts: native and legacy task event types, the read-only projection, LoopProgressSnapshot.legacyUnfinished and the missing row status | c3-301#n15218@v1:sha256:8d8460221bf4eb295f964884b40a9ba6302a9c2af2f9b1997cbed42fda139de8 "types" | ref-strong-typing: every event and projection field is a named type; no unknown |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Native list identity | Kanna /clear, restart and resume started a new session list and stranded tasks; now one list per chat for main and subagent sessions | claude-session-start.test.ts: every session of a chat uses that chat's own native task list |
| Kanna task tools | task\_create, task\_update, task\_list, task\_get, task\_note, task\_claim, task\_settle, task\_integrate deleted | kanna-mcp.test.ts: no task\_ tools for a chat; agent.test.ts: a subagent runs on the parent chat and gets no task\_ tools |
| Projection | mirror fabricated tasks, mis-scoped subagent tasks and deleted completed history on TaskList; now dedup, no fabrication, missing and cleared states, list isolation | event-store-tasks.test.ts (10 tests through EventStore, including restart) |
| System prompt | told the model to use the task\_ tools and to record finished work in a tracking document; now names only the native tools | kanna-system-prompt.test.ts |
| Tracking documents | seeded a Completed/Remaining task skeleton; now a missing file is an error | kanna-mcp.test.ts: a missing document is never seeded |
| Loops | serial and parallel prompts, invariants, wake loop-state, re-arm gate, chunk hint seeding, integrate tool | loop-template.test.ts, loop-progress.test.ts, claude-loop-commands.test.ts |
| Cron | inline runs cleared Kanna's list; native list is left to the agent and the CLI | cron/fire.test.ts |
| Legacy data | 2,462 legacy tasks stay on disk read-only; unfinished ones are counted and can be recreated on request | event-store-tasks.test.ts legacy test; LoopProgressSection.test.tsx |

## Alternatives Considered

| Alternative | Why rejected |
| --- | --- |
| Keep the Kanna store as the loop plan and mirror native tasks into it | Two writable authorities: the model sees both tool sets and the stores drift, which is the defect being fixed |
| Read the CLI task files under ~/.claude/tasks directly | An internal storage format with a lock and high-water-mark file, not a supported API; the SDK documents the message stream as the way to observe tasks |
| Import legacy tasks and tracking-file checklists automatically | Silently turns retired or arbitrary markdown into live tasks; the recreate button keeps it deliberate and the agent checks each task first |
| Keep an atomic claim for parallel loops | Only Kanna could hold the lock, which needs Kanna-written task state; one orchestrator per chat serialises starts, and owner plus run liveness covers dead workers |

## Risks

| Risk | Mitigation |
| --- | --- |
| A forked chat starts with an empty native list | The fork gets its own list id for isolation; the CLI skips its carry-to-fork when CLAUDE\_CODE\_TASK\_LIST\_ID is set. Documented in kanna-loop |
| The CLI resets an all-completed list without any tool result | The projection keeps those tasks completed until a TaskList shows them gone, then marks them cleared |
| A Codex loop worker cannot record its task | The orchestrator prompt settles a still-in-progress task from the run result, or returns it to pending |
| Compaction, resume, fork and cross-process behaviour were not run live here | scripts/verify-native-task-list.ts (bun run verify:native-tasks) runs them against a real session; it was blocked by the local account weekly usage limit |

## Verification

| Check | Result |
| --- | --- |
| bun run test (full suite) | 9900 passed, 1 failed: auth.test.ts, which fails the same way on main because OrbStack holds its fixed port 54329 |
| bun run typecheck, bun run lint, lint:comments, lint:flex-overflow, lint:usestate, lint:limits, check:arch | exit 0; code-clones pin 78 to 74 and deps-bundles 82 to 81 lowered |
| bun run verify:native-tasks | blocked: You have hit your weekly limit, resets 4am Asia/Saigon |
| c3x check | run after this ADR |
