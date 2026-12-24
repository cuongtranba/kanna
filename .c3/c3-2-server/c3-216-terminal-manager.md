---
id: c3-216
c3-version: 4
c3-seal: 5ecd7dd8136f9436c3d3cd74f71179c6c04df1369b13a7562c50f15115e7e8ef
title: terminal-manager
type: component
category: feature
parent: c3-2
goal: Spawn and manage PTY sessions for the embedded xterm terminal; stream I/O over WebSocket.
uses:
    - ref-ws-subscription
---

# terminal-manager

## Goal

Spawn and manage PTY sessions for the embedded xterm terminal; stream I/O over WebSocket.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Back the embedded xterm panel with managed PTY sessions" |
| Category | feature |
| Lifecycle | One PTY per terminal id; survives a socket disconnect, ends on terminal.close, project removal or server shutdown |
| Replaceability | Replaceable provided PTY stream contract preserved |

## Purpose

Spawns PTY child processes through `Bun.Terminal`, streams stdin/stdout over the WS socket, accepts resize and close commands, and keeps an in-memory screen so a reconnecting client gets a snapshot. Non-goals: client-side rendering, scrollback persistence on disk.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | OS PTY support available | c3-2 |
| Input — process utils | signalProcessGroup only; the PTY is spawned by terminal-manager-io.adapter.ts | c3-209 |
| Input — ws-router | Routes terminal envelopes | c3-208 |
| Internal state | Map of session id → PTY handle | c3-216 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | User runs a shell next to the agent without leaving Kanna | c3-118 |
| Primary path | Open → spawn PTY → stream bytes | c3-208 |
| Alternate — resize | Resize envelope updates rows/cols | c3-118 |
| Alternate — close | terminal.close, project removal or shutdown kills the process group with SIGKILL | c3-209 |
| Failure — spawn fail | Surface typed error envelope | c3-208 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-ws-subscription | ref | Terminal flows over single WS | must follow | No separate connection |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| createTerminal(args) | OUT | Starts the shell, or resizes the one already running for that terminalId, and returns a TerminalSnapshot; output arrives through onEvent | c3-208 | src/server/terminal-manager.ts |
| Resize handler | IN | Adjusts PTY rows/cols | c3-118 | src/server/terminal-manager.ts |
| Close handler | IN | close, closeByCwd and closeAll kill the PTY process group and drop the session | c3-209 | src/server/terminal-manager.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| PTY leak | A close path is skipped, or the server crashes with shells running | Process count grows | bun run test src/server/terminal-manager.test.ts src/server/terminal-pid-registry.test.ts |
| Resize drift | Wrong rows/cols on update | Wrapping artifacts in client | Manual resize smoke pairing client src/client/components/chat-ui/TerminalPane.tsx and server src/server/terminal-manager.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/terminal-manager.ts | c3-216 Contract | PTY detail | src/server/terminal-manager.ts |
