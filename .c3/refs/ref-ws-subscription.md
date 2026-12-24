---
id: ref-ws-subscription
c3-version: 4
c3-seal: 90bde1a380e79b55e48e5102786115359d62a51bf527040c6432ba0f144dbfdb
title: WebSocket Subscription
type: ref
goal: A single typed WebSocket handles both subscriptions (push) and commands (pull), with a shared envelope defined in src/shared/protocol.ts.
---

# ws-subscription

## Goal

A single typed WebSocket handles both subscriptions (push) and commands (pull), with a shared envelope defined in src/shared/protocol.ts.

## Choice

One WS per client. Server-side ws-router multiplexes subscribe/unsubscribe/command. Client-side socket.ts maintains the connection and dispatches typed envelopes.

## Why

Keeps the wire count flat, reuses the auth cookie, pairs naturally with the reactive read-model broadcast. Avoids REST polling, still supports one-shot commands.

## How

| Guideline | Example |
| --- | --- |
| All message shapes live in src/shared/protocol.ts | ClientEnvelope / ServerEnvelope unions |
| Commands return correlation IDs | request/response still works over the same socket |
| Subscriptions start with a full snapshot; the chat topic then streams chat.ops deltas | a sequence gap falls back to a full snapshot |
