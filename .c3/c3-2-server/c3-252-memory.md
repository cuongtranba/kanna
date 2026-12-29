---
id: c3-252
c3-seal: cbf7522d2bd9b035b56b367562cf8c8cab6c7c08637de93a02264d03257e2a2d
title: memory
type: component
category: feature
parent: c3-2
goal: 'Give every agent Kanna runs, on any provider, notes that survive between chats: a project store and a global store that Kanna owns, reads into the instructions, lets the agent edit through tools, and keeps current with background model calls.'
uses:
    - ref-local-first-data
    - ref-side-effect-adapter
    - ref-strong-typing
---

## Goal

Give every agent Kanna runs, on any provider, notes that survive between chats: a project store and a global store that Kanna owns, reads into the instructions, lets the agent edit through tools, and keeps current with background model calls.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 Server |
| Runtime | In-process. startMemory builds one MemoryStore over the memory files adapter, one MemoryAccess and one MemoryPasses in createApplicationServices; the only IO is the files adapter and the quick-response model call, both injected. |
| Consumers | c3-210 agent-coordinator asks for the prompt section when a session starts and reports each finished turn; c3-226 kanna-mcp-host registers the tools for Claude sessions; c3-249 peer-messaging offers them to Codex and Antigravity main sessions; c3-208 ws-router serves the note commands of the Settings page (c3-116). |
| Boundary | Owns note storage, the note format, the secret refusal, the prompt index, the four tools, the extraction pass and the dream pass. It does not own settings persistence (the memory section lives in app settings), the model transport (c3-213 quick-response) or Claude Code's own memory, which it only switches off for Kanna sessions while Kanna memory is on. |

## Purpose

Owns the memory layer. Notes are markdown files with name, description, type (user, feedback, project, reference) and updated date in frontmatter, one file per note, under the data folder in memory/global and memory/projects/PROJECT_ID, or under memory.directory when that setting holds an absolute path. A store holds at most 200 notes, a note at most 8000 characters, and a note whose text looks like a credential is refused. There is no index file: the index in the instructions is rendered from the notes, capped at 12000 characters, when a session starts. Tools are memory_save, memory_forget, memory_read and memory_search; a main chat gets all four, a Claude subagent the two read tools, a Codex or Antigravity subagent only the index, and a path-confined subagent nothing. After a finished turn that the user typed in a main chat, one structured model call decides which notes to save (extraction); turns from a peer chat, auto-continue, a wake, a slash command or a turn that already called memory_save are skipped without a model call. A dream pass consolidates a store with one structured model call once dreamMinHours have passed and dreamMinSessions distinct chats have finished a turn since the last dream; its gate state is a hidden state file in the store. Everything is off while memory.enabled is false or KANNA_DISABLE_MEMORY is 1. Non-goals: no embeddings or vector search, no import of Claude Code memory files, no per-chat memory, no extraction from subagent, cron or loop turns, no sync between machines.

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-side-effect-adapter | ref | MemoryStore takes the MemoryFiles port and the passes take a model port and a chat port; node:fs appears only in memory-files.adapter.ts | Mandatory | Tests run on the in-memory files helper and a deterministic model function. |
| ref-strong-typing | ref | Note, tool-input and command shapes are zod schemas in src/shared/memory and their types are derived; model output is parsed with the same schemas and invalid items are dropped | Mandatory | The Codex dynamic tool schema is rendered from the zod schema the Claude tool uses. |
| ref-local-first-data | ref | Notes stay on the machine as plain files the user can read, edit and back up | Mandatory | The background passes send the last exchange and the notes to the model the user already configured for quick responses. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Note file | IN/OUT | Frontmatter name, description, type, updated, then the body; the file name is the note name plus .md; a file that does not parse or whose name disagrees is ignored, never deleted | Project folder names must match a safe id pattern; anything else throws | src/shared/memory/document.ts |
| memory_save, memory_forget, memory_read, memory_search | IN | Defined once in memory.schema.ts; scope is project or global; saving an existing name replaces the note; a read-only run is refused on save and forget; every call is refused while memory is off | A chat without a project can use only the global store | src/server/memory/memory-access.ts |
| Prompt section | OUT | renderMemoryPromptSection lists both indexes and the rules: read before relying, verify against the code, instructions and the user outrank a note, what to save and what not | Built when a session starts, so a note saved mid-session shows in the next session, and through memory_read and memory_search at once | src/shared/memory/prompt.ts |
| noteTurnFinished | IN | Serial lane; extraction, then the dream gates for the project store and the global store; a failure is logged and never reaches the turn | Only the last user turn of the chat's transcript tail is read | src/server/memory/memory-passes.ts |
| memory.list, memory.save, memory.forget, memory.dream | IN | WebSocket commands for the Settings page; available whether memory is on or off so notes can be cleaned up | A project command without projectId is rejected | src/server/ws-router-memory.ts |
| Claude spawn env | OUT | CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 is added to a Claude session's environment while Kanna memory is on | Left untouched while Kanna memory is off | src/server/claude-spawn-helpers.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| wiki/src/content/docs/features/memory.md | c3-252 Contract | Wording is free; the off-by-default switch, the storage location, the caps, who can write, what triggers extraction and dream, and the kill switch must survive | wiki/src/content/docs/features/memory.md |
| src/server/memory/memory-eval.live.test.ts | c3-252 Purpose | Scenarios may be added; none may be weakened to make a prompt change pass | src/server/memory/memory-eval.live.test.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| A credential is written to disk in a note | Weakening secretIn or saving around MemoryStore.save | Store and command tests refuse a credential-shaped note | bun run test src/server/memory/memory-store.test.ts src/server/ws-router-memory.test.ts |
| A subagent or a read-only run changes memory | Passing writable true for a delegated session | Tool-list and dispatch tests for depth above zero | bun run test src/server/kanna-mcp.test.ts src/server/memory/memory-access.test.ts |
| Extraction or dream quality regresses after a prompt edit | Editing the prompts in memory-passes.ts | The live eval scores each scenario with the real model | KANNA_RUN_LIVE_MEMORY_EVAL=1 bun run test src/server/memory/memory-eval.live.test.ts |
| One project reads another project's notes | Changing how the project id reaches the store reference | Access tests list and search across two projects | bun run test src/server/memory/memory-access.test.ts |
