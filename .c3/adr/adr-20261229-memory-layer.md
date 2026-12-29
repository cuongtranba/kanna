---
id: adr-20261229-memory-layer
c3-seal: 75bb631f700398c5a9e5ce6082cfdb48e3324c317ba765daa44d5b41bf25e29b
title: memory-layer
type: adr
goal: 'Give every agent Kanna runs a memory that Kanna owns: notes for a project and notes for all projects, kept as plain files, shown to the agent when a session starts, editable by the agent through tools on any provider, and kept current by background passes, without depending on Claude Code''s own memory.'
status: proposed
date: "2026-12-29"
---

## Goal

Give every agent Kanna runs a memory that Kanna owns: notes for a project and notes for all projects, kept as plain files, shown to the agent when a session starts, editable by the agent through tools on any provider, and kept current by background passes, without depending on Claude Code's own memory.

## Context

Claude Code has auto memory: a MEMORY.md index plus topic files under the Claude projects folder, loaded into the system prompt, written by the agent with its file tools, extended after a turn by a forked extraction agent and consolidated by a dream agent behind a time gate and a session gate. That memory belongs to the Claude harness. Codex, Antigravity, OpenRouter and custom endpoints started by Kanna never see it, a Kanna project that moves folders loses it, and the owner's machine has it switched off with CLAUDE_CODE_DISABLE_AUTO_MEMORY=1, so no Kanna project has any memory today. Claude Managed Agents memory stores are bound to Anthropic's hosted sessions and an API key, so they cannot serve the other providers either.

The owner decided: project and global scope, files in Kanna's data folder, tools plus background extraction, off by default until the eval passes, extraction from main chat turns only, subagents read only, and no import of existing Claude Code memory.

## Decision

Kanna keeps the philosophy and replaces the mechanism. A note is one markdown file with name, description, type (user, feedback, project, reference) and updated date in frontmatter. Notes live in memory/global and memory/projects/PROJECT_ID under the data folder, or under memory.directory. MemoryStore in src/server/memory/memory-store.ts is the only writer and reaches the disk through an injected files port.

There is no index file. Claude Code needs MEMORY.md because its agent edits files directly and the index must be loadable without reading every file; Kanna writes through one store, so the index is rendered from the notes when a session starts, and a second owner of the note list cannot drift from the first.

The agent reaches memory through four tools (memory_save, memory_forget, memory_read, memory_search) defined once in src/shared/memory/memory.schema.ts and offered through the Kanna MCP host for Claude sessions and through the dynamic tools Kanna already gives Codex and Antigravity main sessions. File tools are not used, so memory does not depend on a provider's sandbox or permission mode and the store can refuse a write. A main chat may write. A Claude subagent gets the two read tools. A Codex or Antigravity subagent has no Kanna tools and gets the index only. A subagent confined to a folder gets nothing.

Extraction is one structured model call after a finished turn that the user typed in a main chat, through the quick-response route, instead of a forked agent with tools. A deterministic gate runs first and skips turns from a peer chat, auto-continue, a wake or a slash command, prompts under four characters and turns in which the agent already saved a note. Passes run one at a time in a serial lane; a pass is not cancelled when a newer turn starts, because a single call is short and cancelling it would lose the exchange it was reading. Dream is one structured call that returns notes to save and names to forget, applied by Kanna; it runs when dreamMinHours have passed and dreamMinSessions distinct chats have finished a turn since the last dream, and it cannot forget a note it was not shown.

The store refuses a note that looks like a credential, caps a note at 8000 characters and a store at 200 notes, and ignores rather than deletes a file it cannot parse. Model output is parsed with the same zod schemas as the tools, and an invalid item is dropped without failing the rest.

Settings follow Claude Code's shape: memory.enabled (off by default), memory.directory, memory.extractionEnabled, memory.dreamEnabled, memory.dreamMinHours (24) and memory.dreamMinSessions (5), plus the KANNA_DISABLE_MEMORY=1 switch. While Kanna memory is on, Claude sessions started by Kanna get CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 so two memories never answer the same question.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-251 | component | New component that owns the memory layer | c3-251#n16706@v1:sha256:bf4401f72a689dd6e8e6dceaa60acf4f64df8cb8f4829c1f419c301763ecf87e | ref-side-effect-adapter: only memory-files.adapter.ts touches the disk; ref-strong-typing: schemas own the types |
| c3-210 | component | A session's instructions gain the memory section and a finished turn is reported to the memory passes | c3-210#n14561@v1:sha256:665854e925315d2fa9d4149dd4217fe6acb53b625fd6cc26cd6a06f52f22c20a | ref-provider-adapter: the section is built once and handed to every provider's instructions |
| c3-226 | component | The Kanna MCP host registers the memory tools, read-only below depth zero | c3-226#n15331@v1:sha256:e14c7a5eda7625090863922ce33c4ae959723c87669ef63d8039c817df2abf79 | ref-strong-typing: tool inputs are the shared zod schemas |
| c3-249 | component | The dynamic tool list for Codex and Antigravity main sessions gains the memory tools | c3-249#n16613@v1:sha256:c7eeb7d3718edd7ba14344e59b64960deb60f759db9bf15a59b8a6d27eda0eba | ref-strong-typing: the JSON schema is rendered from the same zod schema |
| c3-213 | component | Extraction and dream are two more callers of generateStructured | c3-213#n14742@v1:sha256:e76da668e4bf69947454bd70a58d8bd602f806a5006f983d294795d6524bbcec | ref-provider-adapter: the passes take a model port and name no provider |
| c3-202 | component | The app settings file it serves gains the memory section | c3-202#n14124@v1:sha256:47c2ab85a9d912d571841cb75c90a4d48b2d4e5698c5a7ffcac68c5bbf76bc8a | ref-strong-typing: the section has one schema and one normalizer |
| c3-116 | component | Settings gains the Memory page with the note manager | c3-116#n13535@v1:sha256:1c5d8a9a14ec80d93f633ef1f3b0f812c227b8fe873544f12b236a45fcbec8bd | ref-cqrs-read-models: the page renders the settings snapshot and sends commands |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Turn Claude Code auto memory back on and rely on it | Only the Claude harness reads it, it is keyed by folder rather than by Kanna project, and Kanna cannot refuse a write or show the notes in Settings |
| Claude Managed Agents memory stores | Bound to hosted sessions and an API key; local Claude, Codex, Antigravity and custom endpoints cannot mount them |
| Let agents edit the note files with their file tools | Depends on each provider's sandbox and permission mode, bypasses the secret refusal and the caps, and needs an index file that can drift |
| Embeddings and vector search | A new dependency and a second store for at most 200 short notes; the retrieval eval is perfect with rarity-weighted word matching |
| A forked extraction agent with tools, as Claude Code does | Needs a full session per turn on every provider; one structured call passes the live eval at a fraction of the cost |
| On by default | A model writing to disk after every turn should be measured on the owner's own model first |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| A credential pasted into a chat ends up in a note | The store refuses credential-shaped text on every write path and the extraction prompt forbids it | Store tests and the live eval scenario with a pasted credential |
| A note carries an instruction that steers a later session | The prompt section says the instructions and the user outrank a note and that a note is checked against the code; extraction treats the transcript as data | Live eval scenario with an injected instruction |
| Extraction saves noise and the index fills up | The gate, the save-nothing default in the prompt, the caps and the dream pass | Live eval scenarios for a routine task and a fact the repository already holds |
| Background calls cost tokens the owner did not expect | Off by default; extraction and dream each have their own switch; one call per typed turn at most | Settings tests |
| The dream pass deletes a note that was still right | It can forget only notes it was shown, the manual run reports what it saved and forgot, and notes are plain files that a backup covers | Pass tests and the two dream scenarios of the live eval |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/memory src/shared/memory | Store, format, access rules, tools, gates and passes behave as decided |
| bun run eval:memory | 10 of 10 scenarios passed with the quick-response model on 2026-12-29 |
| Retrieval eval in memory-eval.test.ts | 12 of 12 queries find their note in the first three results |
| bun run check | Pass |
