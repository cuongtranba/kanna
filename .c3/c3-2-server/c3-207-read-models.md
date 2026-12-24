---
id: c3-207
c3-version: 4
c3-seal: a41b5180a2588e8a674b48feef80a2f63078ef2d28890dca60f6c646bae07037
title: read-models
type: component
category: foundation
parent: c3-2
goal: Project events into derived views (sidebar, chat, projects, discovery) that ws-router broadcasts to clients.
uses:
    - ref-cqrs-read-models
    - ref-strong-typing
    - rule-strong-typing
---

# read-models

## Goal

Project events into derived views (sidebar, chat, projects, discovery) that ws-router broadcasts to clients.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Turn raw events into UI-shaped projections pushed via WS" |
| Category | foundation |
| Lifecycle | Pure functions, derived from the event store state on each broadcast |
| Replaceability | Replaceable provided projection shape preserved |

## Purpose

Derives per-feature views (sidebar list, chat snapshot, local-projects list) from the state the event store folds, and hands them to ws-router for snapshot push. Non-goals: persistence, command handling, raw event shape decisions.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | event-store ready with replayed log | c3-206 |
| Input — events schema | Typed events | c3-205 |
| Input — discovery feed | Discovered projects passed into deriveLocalProjectsSnapshot | c3-214 |
| Initialization | None; ws-router calls the derive functions | c3-208 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | UI gets shape-stable snapshots without replay | c3-101 |
| Primary path | Event folded into state → broadcast scheduled → view derived and pushed | c3-208 |
| Alternate — initial sub | New client gets latest snapshot on subscribe | c3-208 |
| Alternate — diff | Git diff snapshots bypass this module; ws-router reads them from diff-store | c3-215 |
| Failure — projection mismatch | Type drift fails bun run typecheck | c3-205 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-cqrs-read-models | ref | Project once, broadcast many | must follow | No cross-feature joins |
| ref-strong-typing | ref | Typed view models | must follow | Discriminated by topic |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| deriveSidebarData, deriveLocalProjectsSnapshot | OUT | Return the latest sidebar and local-projects views; ws-router owns subscriptions and pushes | c3-208 | src/server/read-models.ts |
| StoreState | IN | The state the event store folds events into is the input of every derivation | c3-206 | src/server/events.ts |
| deriveChatSnapshot(state, chatId, sources, runtime) | OUT | Builds one chat's ChatSnapshot: sources (ChatSnapshotSources) carry the reads that touch storage (getMessages, getTunnelEvents, optional catalogSources) and runtime is a Partial<ChatRuntimeView> completed with defaults, so the projection stays pure; null when the chat is gone; the snapshot carries subagent run SUMMARIES (entryCount plus a recent tail for running runs) and full logs are paged on demand with subagentRun.getEntries (a ChatHistoryPage) | c3-208 | src/server/read-models.ts |
| computeChatActivity(chatId, deps) | OUT | Pure function deriving ChatActivity from live state plus injected registries; consumed by deriveSidebarData | c3-208 | src/server/read-models.ts |
| backgroundTasksByChatId | IN | Optional map of chatId to live background tasks injected into ComputeChatActivityDeps; absent callers receive zero background-task count | c3-208 | src/server/read-models.ts |
| workflowRegistry | IN | Optional WorkflowRegistry snapshot accessor injected into ComputeChatActivityDeps; absent callers receive no workflow activity | c3-208 | src/server/read-models.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Stale snapshot on edit | Update path skips the broadcast | UI shows old data | bun run check against src/server/read-models.ts |
| Type drift between projection + client | Shape change without protocol update | bun run typecheck fails or runtime decode error | bun run check plus replay protocol fixtures from src/shared/protocol.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/read-models.ts | c3-207 Contract | Projection detail | src/server/read-models.ts |
