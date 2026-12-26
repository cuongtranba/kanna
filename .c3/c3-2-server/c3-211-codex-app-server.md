---
id: c3-211
c3-version: 4
c3-seal: 1a260ae75e68d15bc199f31d1e1228981da36a5e3ab6fb4f33232f776ccd572a
title: codex-app-server
type: component
category: feature
parent: c3-2
goal: 'Drive the Codex App Server over JSON-RPC: boot, run turns, translate Codex events into coordinator-friendly shapes.'
uses:
    - ref-provider-adapter
    - ref-strong-typing
    - rule-strong-typing
---

# codex-app-server

## Goal

Drive the Codex App Server over JSON-RPC: boot, run turns, translate Codex events into coordinator-friendly shapes.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Provide a Codex provider implementation behind the adapter" |
| Category | feature |
| Lifecycle | Child process spawned on first Codex turn, reused per chat |
| Replaceability | Replaceable provided JSON-RPC + adapter contract preserved |

## Purpose

Spawns the Codex App Server child process, speaks JSON-RPC, maps its event stream onto the provider-adapter shape consumed by the coordinator. Non-goals: turn orchestration, transcript persistence — those live in c3-210.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Codex CLI installed and resolvable | c3-2 |
| Input — spawn | codex app-server started by its own adapter, StdioProcess handle type from process-utils | c3-209 |
| Input — protocol | Typed JSON-RPC envelopes | c3-301 |
| Initialization | Lazy spawn on first Codex turn | c3-211 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Codex turns flow through the same coordinator path as Claude | c3-210 |
| Primary path | startTurn sends turn/start → stream notifications → translate to HarnessEvents. CodexLiveBlocks (codex-live-block.ts) owns the turn's one live block: item/agentMessage/delta is folded per item into a bounded live text block pushed before that item's assistant\_text entry; item/reasoning/summaryTextDelta is folded per item into a bounded live thinking block, a blank line between summary parts, settled by the assistant\_thinking entry translateItemToToolResults makes from the completed reasoning item's non-empty summary parts; item/commandExecution/outputDelta keeps a bounded, ANSI-stripped output tail per running command and shows its last non-empty line, and item/mcpToolCall/progress its latest message, as a tool\_use block named for the started item; item/completed clears the block only when the completed item is the tool shown, so a parallel item or the reply text survives. Raw reasoning content is not shown. See adr-20261226-codex-live-text, adr-20261226-codex-live-tool-progress and adr-20261226-codex-reasoning-summary | c3-210 |
| Alternate — fallback | Quick-response uses Codex when Claude Haiku fails | c3-213 |
| Alternate — cancel | HarnessTurn.interrupt ends the turn locally, then sends turn/interrupt | c3-210 |
| Failure — child crash | Pending turn ends with an error result and the session is marked closed; the next startSession spawns a new child | c3-210 |
| Alternate — compaction | Kanna sends initialize, initialized, thread/{fork,resume,start}, turn/{start,steer,interrupt} and account/rateLimits/read — it has no compaction request, so Kanna can observe thread/compacted but never ask for it. A user /compact is therefore a Kanna-driven summarize turn plus a session-token wipe plus stopSession; the stop is required because startSession reuses a live session when cwd, boundary and MCP token validity match and never consults the token | c3-210 |
| Alternate — tool declaration | ThreadStartParams carries no mcpServers field and TurnStartParams no tools, and an unrecognised item/tool/call is answered Unsupported dynamic tool call. Three channels exist. ThreadStartParams.dynamicTools declares Kanna's own tools, the peer-messaging tools among them, on thread/start of the main session only. developerInstructions carries per-session text, and it is how c3-210 delivers the local skill roster, naming each absolute SKILL.md path, which the thread can read because a session without a workspace boundary runs approvalPolicy: "never" with sandbox: "danger-full-access", and one with a boundary runs "on-request" with "workspace-write" (see adr-20260905-provider-agnostic-slash-commands). ThreadStartParams.config is a free-form override map on thread/start, thread/resume and thread/fork: it carries tools.update\_plan, and one dotted mcp\_servers.NAME key per enabled custom MCP server from the injected ResolveCustomMcpServers port, stdio and http only, so the keys merge with the user's own Codex servers (see adr-20261119-custom-mcp-for-codex-and-antigravity) | c3-210 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-provider-adapter | ref | Adapter sits behind coordinator | must follow | No direct UI imports |
| ref-strong-typing | ref | Typed JSON-RPC envelopes | must follow | No any in protocol |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| startTurn(args) | OUT | Returns a HarnessTurn whose stream yields HarnessEvents | c3-210 | src/server/codex-app-server.ts |
| HarnessTurn.interrupt() | OUT | Aborts the running turn; stopSession kills the child | c3-210 | src/server/codex-app-server.ts |
| update_plan tool | IN | Every thread starts with tools.update_plan enabled; an item/tool/call for update_plan and each turn/plan/updated notification with steps become one TodoWrite plan entry; the explanation is kept as the plan summary | The plan is display only; Kanna answers the tool call itself and never forwards it to another tool | src/server/codex-app-server.ts |
| Usage-limit reset | OUT | Each session keeps the latest account/rateLimits/updated snapshot, observed before the thread and pending-turn filters because it is account-scoped. A turn ending in usageLimitExceeded yields rate\_limit at the later exhausted window's resetsAt (Unix seconds, times 1000) before its result, asking account/rateLimits/read once with a timeout when no snapshot arrived. sessionBudgetExceeded, depleted credits and a null resetsAt yield none. See adr-20261213-codex-usage-limit-auto-continue | c3-210 | src/server/codex-rate-limits.ts, src/server/codex-app-server.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| RPC envelope drift | Codex CLI upgrade | Decode errors at runtime | bun run check against src/server/codex-app-server.ts |
| Child leak | stopSession skips the kill | Codex children accumulate | Long-session smoke + bun run test src/server/codex-app-server.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/codex-app-server.ts | c3-211 Contract | RPC detail | src/server/codex-app-server.ts |
| src/server/codex-transcript-translator.ts | c3-211 Contract | Pure translation functions; no IO | src/server/codex-transcript-translator.ts |
| src/server/codex-rate-limits.ts | c3-211 Contract (usage-limit reset) | Snapshot decoding detail | src/server/codex-rate-limits.ts |
