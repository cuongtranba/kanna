---
id: adr-20261219-remote-mcp-events-extension
c3-seal: e1f8e2e98da162999545bf98bc80b6ce410fd8ceb4f12431b463fe2a3bf62ce8
title: remote-mcp-events-extension
type: adr
goal: 'Serve kanna.operation.updated and kanna.chat.updated through the EventsExtension of @modelcontextprotocol/server 2.6.0, so poll, push and webhook clients subscribe to the same two event types on /mcp, and delete the hand-written events/* handlers, signing, verification and retry code the SDK now owns. Issue #1710.'
status: done
date: "2026-12-19"
---

## Goal

Serve kanna.operation.updated and kanna.chat.updated through the EventsExtension of @modelcontextprotocol/server 2.6.0, so poll, push and webhook clients subscribe to the same two event types on /mcp, and delete the hand-written events/* handlers, signing, verification and retry code the SDK now owns. Issue #1710.

## Context

adr-20261203-remote-mcp-operation-lifecycle-and-events hand-implemented MCP Events (SEP-3415) by webhook only, because Claude clients then supported no Events and ChatGPT Work chats and dots subscribe only by webhook. Claude Code 2.1.349 (2026-12-16) now subscribes to MCP events on protocol 2026-07-28, and a local terminal session has no public https callback, so it needs poll or push: Kanna listed delivery webhook only, refused any other mode with -32602 and answered events/poll and events/stream with -32601. @modelcontextprotocol/server 2.6.0 (2026-12-17) ships EventsExtension, whose one registerEvent serves events/list, events/poll, events/stream, events/subscribe and events/unsubscribe in all three modes with Standard Webhooks signing, verification, retries and secret rotation. Its Events API is marked experimental and may change in a minor release.

## Decision

remote-mcp-events.ts builds one EventsExtension per runtime and buildRemoteMcpServer passes it in the extensions option of every per-request McpServer. getPrincipal returns the bearer's authInfo.clientId, so webhook subscriptions and poll leases are scoped per client. kanna.operation.updated is a check type: check reads readOperation and keeps the last status it saw as the cursor, a subscription that starts from now begins at the cursor unseen, so an operation that already needs attention is delivered once, and an event fires only for input\_required, completed, failed or cancelled (dequeued when a queued operation disappears), with an eventId of operationId, status and updatedAt that a replay repeats. onSubscribe refuses an operationId whose chat Kanna does not know. kanna.chat.updated is emitOnly with replay false, fed from the service-bus envelopes the runtime already receives and filtered by chatId and projectId through match, which keeps its at-most-once in-memory behaviour and avoids a gap report after a restart. Kanna's egress adapter stays the IO leaf, wrapped as the WebhookSender: it refuses when remoteMcp is disabled or the runtime stopped, and a refused destination maps to connection\_refused because the sender vocabulary has no other refusal. Webhook subscriptions live in a WebhookSubscriptionStore over the same 0600 remote-mcp-event-subscriptions.json, now version 2; a version 1 file is ignored and its clients subscribe again with one new verification. The SDK watches a check type only in the process that created or refreshed it, so at boot the runtime refreshes each stored, unexpired operation subscription through its own handler as that principal, with the remaining lifetime as ttlMs: the restart replay of an operation status survives without a client refresh. The SDK is pinned exactly at 2.6.0. Wire details now follow the SDK and the SEP: a legacy initialize no longer advertises Events, a callback endpoint failure is -32027, webhook-id is the SDK's per-delivery id that a retry repeats, and a second unsubscribe answers notFound.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-242 | component | Its MCP Events contract row moves onto EventsExtension and its adapter governance row names the webhook store adapter | c3-242#n15515@v1:sha256:20b3b2980ec7415f25762e790995bd5b9be1fd8b53381340907c6fd324b1aaed "MCP Events" | ref-side-effect-adapter: the file store and the egress stay the only IO; rule-strong-typing: SDK record arguments are parsed with zod into JsonObject |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Events | one EventsExtension, both event types, the WebhookSender over the egress, the boot resume | src/server/remote-mcp/remote-mcp-events.ts |
| Protocol | names, schemas, TTL, check interval and retry waits | src/server/remote-mcp/remote-mcp-event-protocol.ts |
| Store | WebhookSubscriptionStore over the 0600 file, version 2 | src/server/remote-mcp/remote-mcp-event-subscriptions.adapter.ts, src/server/remote-mcp/remote-mcp-event-subscription-record.ts |
| Server and boot | extensions option, envelope feed, resume at start | src/server/remote-mcp/remote-mcp-server.ts, src/server/remote-mcp/remote-mcp-boot.ts |
| Deleted | events/* handlers, signing and the delivery engine | remote-mcp-events-methods.ts, remote-mcp-event-delivery.ts, remote-mcp-webhook-post.ts |
| Dependencies | @modelcontextprotocol/server and @modelcontextprotocol/client pinned at 2.6.0 | package.json, bun.lock |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| remote-mcp-events.test.ts | webhook cases (signed delivery, snapshot once, chat filter, refused destination, challenge refusal, retry, chat and operation restart, unsubscribe) plus a poll operation subscription, a push chat subscription and two principals polling the same arguments | bun run test src/server/remote-mcp/remote-mcp-events.test.ts |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Add events/poll and events/stream by hand beside the webhook code | A second implementation of an experimental SEP the SDK now tracks, and two code paths for one event vocabulary |
| nodeWebhookSender from ext/events/node | Loses the injected egress policy the tests swap and the IO seal |
| emitOnly for kanna.operation.updated | Loses the snapshot on subscribe and the restart replay, since the emit buffer is in memory |
| Leave stored operation subscriptions dormant until the client refreshes | A status change during a restart would wait for the next refresh, up to the 24 hour grant |
| Keep the caret range | An experimental API may change in a minor release |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/remote-mcp/remote-mcp-events.test.ts | 13 pass |
| bun run test | pass |
| bun run check, bun run check:arch, bun run lint:limits, bun run lint:usestate | exit 0 |
| c3x check | exits 0 |
