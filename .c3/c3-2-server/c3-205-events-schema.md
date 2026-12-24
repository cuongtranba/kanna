---
id: c3-205
c3-version: 4
c3-seal: 089efef7f57755efca995634c0ccdf04c8e5f1f06ebc47267478cdbe6eb76077
title: events-schema
type: component
category: foundation
parent: c3-2
goal: Define the typed event union (project/chat/message/turn) appended to JSONL logs.
uses:
    - ref-event-sourcing
    - ref-strong-typing
    - rule-strong-typing
---

# events-schema

## Goal

Define the typed event union (project/chat/message/turn) appended to JSONL logs.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Define the canonical event vocabulary for the event log" |
| Category | foundation |
| Lifecycle | Type module, no runtime instances |
| Replaceability | Replaceable provided discriminated union shape preserved |

## Purpose

Owns StoreEvent, the discriminated union of every event replayed from the JSONL logs: project, chat, message, queued message, turn, subagent, tool request, chat tool, chat task and auto-continue events, among others. Tunnel, share and push events are declared by their own features. Non-goals: I/O, replay, persistence — those live in c3-206.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Bun + TypeScript strict mode | c3-2 |
| Input — shared types | Domain types reused for payloads | c3-301 |
| Internal state | Pure type module | c3-205 |
| Initialization | Imported by writers and read-models | c3-206 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Writers and read-models share one source of truth | c3-2 |
| Primary path | Writer constructs typed event → store appends | c3-206 |
| Alternate — projection | Read-models switch on event kind | c3-207 |
| Alternate — coordinator | Coordinator emits turn events | c3-210 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-event-sourcing | ref | Defines event vocabulary | must follow | One union per log line |
| ref-strong-typing | ref | Discriminated unions per kind | must follow | No any in event payloads |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Event union | OUT | Discriminated union of every replayed kind; tunnel, share and push events have their own types | c3-206 | src/server/events.ts |
| Event constructors | OUT | build\*Event helpers check the state and return a typed event with a timestamp | c3-206 | src/server/event-store-write-ops.ts |
| share.token_minted event | OUT | { tokenId, chatId, expiresAt, createdAt, createdBy } — appended to shares.jsonl (owned by c3-206) when a share link is created | c3-228 | src/server/session-share/share-projection.ts |
| share.token_revoked event | OUT | { tokenId, revokedAt } — appended to shares.jsonl when a link is revoked; expiry appends nothing, the sweep only deletes the snapshot | c3-228 | src/server/session-share/share-projection.ts |
| turn_started.runConfig | OUT | Optional { provider, model, effort?, serviceTier?, planMode, driver? } capturing the model + run config active when a turn starts; appended to turns.jsonl (owned by c3-206). Optional so historical events replay unchanged | c3-206 | src/server/events.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Schema drift | New kind added without read-model handler | Replay errors or missing data on UI | bun run check against src/server/events.ts |
| Untyped payload | Writer escapes to any | bun run typecheck fails or runtime decode error | bun run check plus grep src/server/ for as any regressions |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/events.ts | c3-205 Contract | Type detail | src/server/events.ts |
