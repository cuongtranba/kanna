---
id: c3-239
c3-seal: aa8b2f3973c924675875f38f8c6c8f0666434b637edab173f99733970d51d6d4
title: chat-project-bindings
type: component
category: feature
parent: c3-2
goal: Bind several project checkouts into one chat, and resolve those bindings into the roots a turn may reach and the instruction blocks its prompt must carry.
uses:
    - ref-strong-typing
    - rule-colocated-bun-test
---

## Goal

Bind several project checkouts into one chat, and resolve those bindings into the roots a turn may reach and the instruction blocks its prompt must carry.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 Server |
| Runtime | Pure resolution on the spawn path; the bindings live on the chat record in the event log |
| Consumers | c3-226 (prompt composition), c3-210 (spawn), c3-208 (chat snapshot) |
| Boundary | Owns a chat's project bindings and their resolution; the worktrees themselves belong to c3-210, and prompt wording to c3-226 |

## Purpose

Owns the projects a chat is bound to beyond its own: the bindings on the chat record, the per-project instructions, and the resolvers that turn the bindings into a spawn configuration and into prompt blocks. A binding comes from a board card's worktree or from an `@project/<name>` mention (adr-20260920-project-mentions). The persisted field is still named `stackBindings`, because chats recorded by older versions carry it. Non-goals: a named group of projects (removed by adr-20261224-remove-stacks), creating or removing worktrees, deciding prompt wording, and cross-project sequencing — that is a board concern (adr-20260904-cross-project-orchestration).

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-strong-typing | ref | Bindings are typed on the wire and never cast | must follow | A binding outlives the project it names |
| adr-20260904-project-stack-instructions | adr | project\_instructions\_set at replay priority 0; the solo-chat rule. Its stack half is removed by adr-20261224-remove-stacks | must follow | applyStoreEvent has no default, so an older binary treats the event as a no-op |
| adr-20260904-cross-project-orchestration | adr | Cross-project sequencing is a board edge, not a loop over several projects | must follow | Option B was considered and rejected |
| rule-colocated-bun-test | rule | Binding behaviour is pinned by colocated suites | must follow | event-store.chat-bindings.test.ts, agent.bound-projects-spawn.test.ts, ws-router.chat-bindings.test.ts |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| resolveSpawnPaths | OUT | A chat's bindings become one cwd (the primary) plus additionalDirectories; a chat with bindings and no primary throws rather than guessing one | c3-207 | src/server/claude-session-config.ts |
| resolveBoundProjects | OUT | The ONE resolver for named roots — the spawn path and deriveChatSnapshot both call it, so the prompt and the client cannot see different roots; a deleted project keeps its last known title with projectStatus "missing" | c3-208 | src/server/claude-session-config.ts |
| resolveProjectInstructions | OUT | Which projects' instructions apply, synthesizing the solo case from chat.projectId; a project with no record or no instructions contributes no block | c3-226 | src/server/claude-session-config.ts |
| Chat binding event-store methods | IN/OUT | createChat validates its bindings (one primary, no project twice), attachChatProjects appends mentioned projects, setProjectInstructions stores a project's instructions at replay priority 0; a chat recorded with a stackId still loads and is listed under its own project | c3-202 | src/server/event-store.chat-bindings.test.ts |
| chat.create and project.setInstructions WS commands | IN | chat.create carries optional bindings; project.setInstructions edits one project's instructions | c3-208 | src/server/ws-router.chat-bindings.test.ts |
| Peer-root memory | OUT | A multi-root spawn sets CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD so each bound root's own rules load; KANNA_STACK_MEMORY=disabled opts out | c3-210 | src/server/claude-spawn-helpers.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/claude-session-config.ts | c3-239 Contract | Internal helper shape | src/server/claude-session-config.ts |
| src/server/read-models.ts | c3-239 Contract | Snapshot assembly order | src/server/read-models.ts |
| src/shared/kanna-system-prompt.ts | c3-239 Contract | Block wording | src/shared/kanna-system-prompt.ts |

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | A chat carries stackBindings, or none and is solo | c3-202 |
| Input — bindings | ProjectBinding[] on the ChatRecord, one primary and N additional | c3-202 |
| Input — projects | Project titles and instructions, looked up per binding | c3-202 |
| Output — spawn | cwd plus additionalDirectories, passed to both drivers | c3-210 |
| Output — prompt | Per-project instruction blocks, plus the roots listing under Projects in this chat | c3-226 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | One chat edits several repos, obeying each one's rules | c3-226 |
| Primary path | Bindings resolve to roots and blocks at every turn start |  |
| Alternate — solo | No bindings: cwd is the project checkout, and instructions come from chat.projectId |  |
| Alternate — Codex | One working directory, so peer roots are reached by absolute path and the block says so rather than claiming they are unavailable |  |
| Failure — deleted project | The root keeps its last known title and reports projectStatus "missing" |  |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Prompt and UI disagree about the roots | A second inline resolver is reintroduced beside resolveBoundProjects | A root shown in the chat that the prompt never names | bun run test src/server/read-models.test.ts |
| A solo chat silently loses its project instructions | resolveProjectInstructions is sourced from bindings alone | Instructions edited from the project menu take effect only in a chat with bindings | bun run test src/shared/kanna-system-prompt.test.ts |
| Replay breaks on downgrade | An instruction event is given a non-zero replay priority | An older binary crashes rather than ignoring the event | bun run test src/server/event-store.chat-bindings.test.ts |
| A loop arms in the wrong tree | setup_loop resolves the project checkout instead of the chat cwd | PROGRESS.md written beside a tree the agent is not editing | bun run test src/server/claude-loop-commands.test.ts |
