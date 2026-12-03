---
id: adr-20261203-remote-mcp-operation-lifecycle-and-events
c3-seal: eae1d15170aa4ac0df53e01b6da9dbe14d8a50e435c1ad2110fe2830b4609687
title: remote-mcp-operation-lifecycle-and-events
type: adr
goal: 'Let an external MCP client learn when one piece of work it handed to Kanna completes, fails, is cancelled or needs human input, without resending or polling a chat, in a way that adapts to what each client supports: every client (ChatGPT chat, Claude Desktop, claude.ai, Claude Code, Codex) follows an operation by id through get\_operation, wait\_for\_operation and cancel\_operation, and a client that speaks MCP Events by webhook (ChatGPT Work chats and dots) subscribes to kanna.operation.updated or kanna.chat.updated and receives a signed POST.'
status: done
date: "2026-12-03"
---

## Goal

Let an external MCP client learn when one piece of work it handed to Kanna completes, fails, is cancelled or needs human input, without resending or polling a chat, in a way that adapts to what each client supports: every client (ChatGPT chat, Claude Desktop, claude.ai, Claude Code, Codex) follows an operation by id through get\_operation, wait\_for\_operation and cancel\_operation, and a client that speaks MCP Events by webhook (ChatGPT Work chats and dots) subscribes to kanna.operation.updated or kanna.chat.updated and receives a signed POST.

## Context

Before this change turn events and the follow tools carried only a chatId: two operations in one chat were indistinguishable, cancel\_chat stopped whatever turn was running, and after a cancel wait\_for\_chat reported the chat idle and done, so a client could not tell a cancelled turn from a finished one. The event feed is in memory and resets on restart. ChatGPT documents MCP Events only for Work chats and dots and only by webhook (developers.openai.com/plugins/build/mcp-events); Claude clients support neither Events nor Tasks per the official extension matrix. A phase 0 probe against a real in-process Kanna validated the webhook wire contract and showed the MCP Tasks extension is not usable by any listed client today. The topology involved is the remote MCP component c3-242, which reads the service bus (c3-246) and the EventStore transcript (c3-206).

## Decision

Derive the operation from facts Kanna already persists instead of adding a domain event: the registrar's server-stamped origin (tool callId) already flows from QueuedChatMessage into the durable UserPromptEntry, so an operation is named op.chatId.callId, send\_message and enqueue\_message return it (the dedupe guard returns the original id on a retry), and readOperation projects its status from the queue, the transcript entries after that prompt (result and interrupted entries) and the chat runtime status. On that one projection sit the client-agnostic tools and an MCP Events adapter: capabilities.events plus the io.modelcontextprotocol/events extension key, events/list, events/subscribe and events/unsubscribe, verified callbacks, Standard Webhooks HMAC signatures, bounded retries, subscriptions persisted 0600 in the data dir for at most 24 hours, and an SSRF-hardened egress adapter that resolves on every attempt, admits only globally routable addresses, pins the address with the original TLS server name and never follows redirects. Wire details that differ between OpenAI's page and the Beta spec follow OpenAI (webhook-id equals eventId, CallbackEndpointError -32015, idempotent unsubscribe). MCP Tasks is not implemented.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-242 | component | Gains the operation tools, the MCP Events methods and webhook delivery beside the event feed it already owns | c3-242#n16419@v1:sha256:2ec8b836939b4c5a0634ab8da6a87a81f1dfaacaf2ef7cb962d313a5e6a5864e | ref-side-effect-adapter for the two new adapters, ref-ws-subscription for the transcript read exception, rule-strong-typing and rule-colocated-bun-test for the new modules |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Add an operationId field to turn\_started and a new store read model | The transcript already carries the server-stamped origin, so a new event field duplicates a fact and touches the event schema and snapshot for no gain |
| Implement the MCP Tasks extension | No client in the official matrix supports it, and SDK 2.4.0 strips inputResponses, drops taskIds from subscriptions/listen and types tools/call without CreateTaskResult, which would need casts this repo forbids |
| Project operation status from wait\_for\_chat | The probe showed it reports idle and done after a cancel, so it mislabels cancelled work as completed |
| Replay webhook deliveries from the in-memory event feed | The feed resets on restart; operation subscriptions instead re-read the projection at boot and deliver any status change |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/remote-mcp/remote-mcp-operations.test.ts src/server/remote-mcp/remote-mcp-events.test.ts src/server/remote-mcp/webhook-egress.test.ts | operation lifecycle, signed delivery, race, filter, refusal, retry, restart and unsubscribe pass |
| bun run typecheck, bun run lint, bun run lint:comments, bun run check:arch | clean |
| bun run test | full suite passes |
