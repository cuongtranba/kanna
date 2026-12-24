---
id: c3-113
c3-version: 4
c3-seal: a88e0c15a34e61b4deeaf2b794b8cdae9eedc216cae4bb7bc90e875346352273
title: transcript
type: component
category: feature
parent: c3-1
goal: Render a hydrated list of transcript entries (text, tool calls, plan dialogs, diffs) with virtualized scrolling and a bottom pin.
uses:
    - ref-provider-adapter
    - ref-tool-hydration
---

# transcript

## Goal

Render a hydrated list of transcript entries (text, tool calls, plan dialogs, diffs) with virtualized scrolling and a bottom pin.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "Render hydrated transcripts including provider-agnostic tool calls" |
| Category | feature |
| Lifecycle | Mounts inside chat-page; remounts on session swap |
| Replaceability | Replaceable provided per-kind dispatch contract preserved |

## Purpose

Renders the virtualized list of hydrated transcript entries inside the chat page, dispatching each entry to the correct per-kind renderer and managing scroll position. Non-goals: per-kind rendering, hydration of raw events, server-side projection.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Chat page provides messages useKannaState hydrated from the chat snapshot | c3-112 |
| Input — renderer map | Per-kind components from messages-renderer | c3-114 |
| Input — primitives | Context menu, loading text | c3-103 |
| Input — tool normalization | Hydrated tool kinds from shared/tools | c3-303 |
| Internal state | Virtualization window indices, last-rendered length | c3-113 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Long transcripts stay performant; live updates keep place | c3-1 |
| Primary path | Subscribe to entries → render visible window → dispatch per-kind | ref-tool-hydration |
| Alternate — provider-agnostic | Same render path for Claude + Codex entries | ref-provider-adapter |
| Alternate — autoscroll | Pin to bottom while user is at bottom; release on manual scroll | c3-112 |
| Failure — unknown kind | Render raw envelope as fallback diagnostic block | c3-114 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-tool-hydration | ref | Dispatch by hydrated kind only | must follow | Never branch on provider |
| ref-provider-adapter | ref | Provider-agnostic render path | must follow | Hydration normalizes upstream |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| <KannaTranscriptRow> | OUT | Renders one resolved row; ChatTranscriptViewport places the rows in the virtualized list | c3-112 | src/client/app/KannaTranscript.tsx |
| Renderer dispatch | IN | Pulls per-kind component from c3-114 map | c3-114 | src/client/app/KannaTranscript.tsx |
| Scroll-anchor callback | OUT | Reports bottom-pin state to parent through onIsAtEndChange | c3-112 | src/client/app/ChatPage/ChatTranscriptViewport.tsx |
| Row rhythm lookup | OUT | Bottom-padding class per row id, derived from each adjacent row pair; the gap belongs to the upper row | c3-112 | src/client/app/transcriptSpacing.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Virtualization breakage | Item-size estimator edit | Items overlap or list jitters | bun run test:e2e (e2e/transcript-continuity.pw.ts) + manual streaming smoke |
| Autoscroll regression | Scroll-anchor heuristic edit | User loses pin to bottom unexpectedly | bun run test:e2e (e2e/mobile-transcript.pw.ts) + manual scroll smoke |
| Row-spacing re-measure jitter | Gap moved from the upper row to the row below it, or gap stored on the reused row object | Older rows put above the first row move it, or a row keeps a stale gap after a neighbour changes kind | bun run test src/client/app/transcriptSpacing.test.ts + manual streaming scrollback |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/app/KannaTranscript.tsx | c3-113 Contract | Row grouping and dispatch detail | src/client/app/KannaTranscript.tsx |
| src/client/app/transcriptSpacing.ts | c3-113 Contract | Tone buckets and gap values may be retuned | src/client/app/transcriptSpacing.test.ts |
