---
id: c3-101
c3-version: 4
c3-seal: e049d429ccad1b6c28431da68acb79048d7829ba1e941e3cbcff0a6f99507048
title: socket-client
type: component
category: foundation
parent: c3-1
goal: Maintain the single WebSocket to the backend, decode typed envelopes, and dispatch commands + subscription push messages.
uses:
    - ref-strong-typing
    - ref-ws-subscription
    - rule-strong-typing
---

# socket-client

## Goal

Maintain the single WebSocket to the backend, decode typed envelopes, and dispatch commands + subscription push messages.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "stay synchronized with server state via WebSocket subscriptions" |
| Category | foundation |
| Lifecycle | Singleton — one socket lives for the lifetime of the page session |
| Replaceability | Replaceable provided new transport satisfies Contract; consumers depend only on the typed envelope shape |

## Purpose

Owns the browser-side WebSocket: opens it, reconnects with backoff, decodes inbound `ServerEnvelope` payloads, and exposes a typed dispatch surface to the rest of the client. Non-goals: rendering, persistence, cross-tab coordination, or business decisions about when to re-subscribe.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Tab loaded with auth cookie present (or socket open will be rejected) | c3-203 |
| Input — protocol envelopes | Typed ClientEnvelope / ServerEnvelope discriminated unions | c3-302 |
| Input — page address | wsUrl builds ws:// or wss:// from the page host and HTTP_ROUTES.websocket.path | c3-302 |
| Internal state | Subscription map, pending commands by id, outbound queue, reconnect and heartbeat timers | c3-101 |
| Initialization | Called once from app-shell during mount | c3-110 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Client always sees fresh server snapshots and can issue commands without per-feature transport code | c3-110 |
| Primary path | Open WS → send subscribe → receive snapshot push → forward to listener | ref-ws-subscription |
| Alternate — command | A command envelope carries an id; the reply is an ack or error envelope with the same id | c3-302 |
| Failure — drop | Reconnect with exponential backoff; commands awaiting a reply are rejected with CommandOutcomeUnknownError, unsent ones stay queued until the socket opens | c3-101 |
| Failure — auth | No auth signal on the socket: app-shell checks auth status over HTTP and mounts the socket provider only when it is ready | c3-110 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-ws-subscription | ref | Single-WS, typed envelope, snapshot-push pattern | must follow | Pattern is the contract for this component |
| ref-strong-typing | ref | No any on decoded envelopes | must follow | The JSON.parse result is assigned to a ServerEnvelope variable; a frame is not validated at runtime |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| new KannaSocket(url, ports) + start() | IN | Caller provides WS URL; start() opens the transport and it retries | c3-110 | src/client/app/socket.ts |
| subscribe(topic, listener) | OUT | Listener receives typed snapshot pushes until unsubscribed | c3-110 | src/client/app/socket.ts |
| command(command) | OUT | Returns the result type its registry entry declares, keyed by correlation id; no overload takes a type argument | c3-110 | src/client/app/socket.ts |
| onStatus(listener) | OUT | Calls the listener at once with the current status, then on each change: connecting, connected, disconnected | c3-110 | src/client/app/socket.ts |
| KannaSocketProvider | IN | Owns the one KannaSocket for the page: builds it from wsUrl(dom), start() on mount and dispose() on unmount, and hands it to the tree through context (useKannaSocketInstance, useOptionalKannaSocket); feeds each inbound frame to sendToStartingProfiler.observeFrame | c3-110 | src/client/app/KannaSocketProvider.tsx |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Snapshot loss on reconnect | Backoff logic regression | Stale UI after intermittent disconnect | Manual reconnect test + bun run test src/client/app/socket.test.ts |
| Type drift between envelope and server | c3-302 protocol bump without client update | bun run typecheck fails; frames are not checked at runtime | bun run check + bun run test src/client/app/socket.test.ts |
| Memory leak from listeners | Subscription map not pruned | Heap snapshot growth over session | Long-session smoke with heap snapshots, watching the subscriptions held by src/client/app/socket.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/app/socket.ts | c3-101 Contract | Implementation detail (timer values, decode helpers) | src/client/app/socket.ts |
| src/client/app/socket.test.ts | c3-101 Contract | Test cases per Contract surface | src/client/app/socket.test.ts |
