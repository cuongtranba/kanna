---
id: c3-118
c3-version: 4
c3-seal: dc861d7c90e709f852be72388fcaa9e6d07b1dd41ffe3253455c13965f2864b7
title: terminal-workspace
type: component
category: feature
parent: c3-1
goal: Host the embedded xterm terminal panel with resizable split panes + resize + preference persistence.
uses:
    - ref-ws-subscription
    - ref-zustand-store
    - rule-zustand-store
---

# terminal-workspace

## Goal

Host the embedded xterm terminal panel with resizable split panes + resize + preference persistence.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "Accept user input: … terminal keystrokes" |
| Category | feature |
| Lifecycle | Mounts inside chat-page when terminal panel is enabled |
| Replaceability | Replaceable provided PTY stream contract preserved |

## Purpose

Hosts the embedded xterm.js panel inside chat-page: bidirectional PTY streaming, resizable split panes, preference persistence. Non-goals: server-side PTY allocation, agent integration, scrollback persistence.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Chat-page mounted; user toggles terminal on | c3-112 |
| Input — terminal layout store | Sizes, last-open state | c3-102 |
| Input — primitives | Splitter, kbd | c3-103 |
| Input — server terminal manager | PTY stream over WS | c3-216 |
| Internal state | xterm instance, resize observer, per-terminal path and clear version in TerminalWorkspaceStore | c3-118 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | User runs a shell next to the agent without leaving the chat page | c3-1 |
| Primary path | Toggle on → request PTY → stream stdin/stdout via WS | ref-ws-subscription |
| Alternate — resize | User drags splitter → resize PTY rows/cols | c3-216 |
| Alternate — persist layout | Layout sizes persisted via store | ref-zustand-store |
| Failure — PTY drop | An empty snapshot while connected creates the session again; a failed command shows "Terminal error" with its message | c3-216 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-ws-subscription | ref | Stream PTY over single WS | must follow | No separate connection |
| ref-zustand-store | ref | Persist layout via store | must follow | One terminal store |
| rule-zustand-store | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| <TerminalWorkspace> | OUT | Renders one TerminalPane per terminal in a ResizablePanelGroup; ChatPage mounts it directly as the terminal pane tab | c3-112 | src/client/components/chat-ui/TerminalWorkspace.tsx |
| Resize callback | OUT | TerminalPane reports xterm rows/cols to the server as terminal.resize | c3-216 | src/client/components/chat-ui/TerminalPane.tsx |
| Minimum pane width | OUT | getMinimumTerminalWidth and getMinimumTerminalWorkspaceWidth turn the minimum column width setting into pane and workspace minimums | c3-112 | src/client/components/chat-ui/TerminalWorkspaceLayout.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Resize drift | Resize observer + xterm fit mismatch | Wrapping or ghost cursor | bun run check + manual resize smoke of src/client/components/chat-ui/TerminalPane.tsx |
| Pane minimum width drift | Padding or column-width edit | Terminal columns clipped or the splitter locks early | bun run check + manual resize smoke of src/client/components/chat-ui/TerminalWorkspaceLayout.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/components/chat-ui/TerminalWorkspace.tsx | c3-118 Contract | Layout detail | src/client/components/chat-ui/TerminalWorkspace.tsx |
| src/client/components/chat-ui/TerminalPane.tsx | c3-118 Contract | Resize math detail | src/client/components/chat-ui/TerminalPane.tsx |
| src/client/components/chat-ui/TerminalWorkspaceLayout.ts | c3-118 Contract | Minimum width math detail | src/client/components/chat-ui/TerminalWorkspaceLayout.ts |
