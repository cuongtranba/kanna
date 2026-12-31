---
name: kanna-subagents
description: Subagent delegation — how the main agent hands work to a subagent and gets it back, covering delegate_subagent, send_subagent_message, close_subagent, the roster injected into the system prompt, the spawn gate that decides whether a run may start, keep-alive multi-turn sessions, and background runs that deliver back into the main chat. Use whenever a task involves delegating to a subagent, an @agent/name mention, a run that failed AUTH_REQUIRED / LOOP_DETECTED / DEPTH_EXCEEDED / CAP_EXCEEDED / MAX_TURNS / NO_LIVE_SESSION, keep_alive or run_in_background, the permit pool and its concurrency limits, KANNA_SUBAGENT_MAX_LIVE or KANNA_SUBAGENT_IDLE_TIMEOUT_MS, or a background subagent whose result never came back to the main chat. Read it before changing SubagentOrchestrator, subagent-provider-run.ts, or the delegation tools in kanna-mcp.ts.
---

# Subagent delegation (Anthropic Task-tool pattern)

The main agent is always in the loop. `@agent/<name>` in chat input is a
**hint**, not server-side routing. The main model decides whether to delegate and
calls `mcp__kanna__delegate_subagent({ subagent_id, prompt })`. The tool blocks
until the run finishes and returns JSON `{status, run_id, duration, reply}`, or a
failure with `error_code` and `error_message`; the main model then synthesizes the
reply into its own response.

- **Roster injection:** `buildKannaSystemPromptAppend(subagents)` in
  `src/shared/kanna-system-prompt.ts` builds a dynamic system-prompt
  suffix listing every configured subagent's `name`, `id`, and
  `description`, auto-trigger and manual ones under separate headings. Computed
  per-spawn in `claude-session-spawner.ts` and passed to the Claude
  session via `systemPrompt.append`. Truncated at 20 entries by `updatedAt`
  descending; remainder surfaced as "(N more subagents omitted ...)".
- **Manual subagents** (`triggerMode: "manual"`) run only when the user's message
  @-mentions them; any other delegation fails `MANUAL_ONLY`.
- **MCP tool:** `kanna-mcp-tools/delegate-subagent.ts`, registered in `kanna-mcp.ts` only when the spawn
  supplies both `subagentOrchestrator` AND `delegationContext`. Main
  spawns supply `depth: 0`, `ancestorSubagentIds: []`, `parentRunId:
  null`. Subagent spawns (sub-spawn-sub) supply the caller's own
  context (`depth + 1`) so cycle / depth checks apply — `LOOP_DETECTED` when the
  target appears in the ancestor chain, `DEPTH_EXCEEDED` when
  `depth > maxChainDepth` (default 1, configurable on the orchestrator). At the
  default a subagent may delegate once, and the run it starts may not.
- **`SubagentOrchestrator.delegateRun(args)`:** public async API that
  awaits a single run and returns `DelegationOutcome` —
  `{status:"completed", text}` or `{status:"failed", errorCode, errorMessage}`.
  Used by the MCP tool; also exposed via
  `AgentCoordinator.getSubagentOrchestrator()` for tests.
- **Time limits shown to the run.** `runTimeoutMs` is a stall watchdog, not a
  total deadline (Settings → Subagents → **Stall timeout**, default 600 s): `StallTimeout` resets on every chunk or entry and pauses
  while a tool waits for the user's answer. While a tool call has no result yet the
  limit grows by `VERIFY_TOOL_TIMEOUT_MS` (15 min), because a quiet tool is not a stall. Claude Code opens parallel
  `AskUserQuestion` calls together, so `buildSubagentProviderRunForChat` puts a run's
  questions to the user one at a time: `run.pendingTool` and the pause each hold
  one. The orchestrator passes the limit to
  `ProviderRunStart.start` as `stallLimitMs` and `composeInitialPrompt` states it
  (`subagentTimeLimitNotice`, `src/shared/run-time.ts`) for every provider. Every
  finished run carries `durationMs` (`BackgroundRunOutcome`), surfaced as "ran 4m
  12s" in `delegate_subagent` results and `<task-notification>` summaries.
- **A run never ends silently.** `drainOneTurn` fails a run whose last word is a
  `policy_refusal`, and adds a `[Kanna: …]` line to a reply that is empty or was cut
  at the turn limit (`ResultEntry.reachedMaxTurns`).
- **Claude subagents keep the `claude_code` preset.** `runClaudeSubagent` passes the
  composed role, instructions and bound projects as `systemPromptAppend`, so the session
  sets `{type:"preset", preset:"claude_code", append}` and the subagent has the
  date, cwd and tool guidance; there is no whole-prompt override option.
- **Cancellation:** `cancelChat` / `cancelRun` cascade through delegated
  runs. Each `delegateRun` registers a `RunState` and obeys the same slot /
  timeout / abort wiring.
- **Mentions:** `parseMentions` runs inside the normal `appendUserPrompt` path so
  `subagentMentions` metadata stays on `user_prompt` entries for UI badges and
  analytics. The main agent's text is not scanned, but a finished SUBAGENT's reply
  is: each `@agent/<name>` in it starts a chained run one level deeper, under the
  same depth and cycle checks.

## Subagent spawn gate — parity with the main chat (adr-20260805-subagent-spawn-gate-parity)

`SubagentOrchestrator` fails a run `AUTH_REQUIRED` when `ProviderRunStart.authReady()`
returns false. For claude that predicate is `claudeAuthReady(pool, chatId)`
(`provider-catalog.ts`), and it is the **single definition of the Claude spawn
gate**:

```ts
if (!pool || !pool.hasAnyToken()) return true  // local claude CLI credentials
return pool.hasUsable(reservedFor)
```

**An OAuth-pool token is required only once the user has configured one.** With
`claudeAuth.tokens: []` the session falls through to the local `claude` CLI
credentials, exactly as `claude-session-spawner.ts` / `quick-response.ts` do
(their refusal, `pickOAuthTokenOrRefuse` or an inline `hasAnyToken() && !picked`, is the same condition, kept in that
form because they also need the picked token — TOCTOU-closed per c3-224). A
subagent must never be refused where a main-chat turn would spawn: that
asymmetry gave a working main chat and `AUTH_REQUIRED` on every delegation,
which presents as "the loop won't set up" because the orchestrator disarms after
the failed `delegate_subagent`.

`reservedFor` is the **parent** chat id, so a token already reserved by the
parent counts as usable — subagent runs are sequential under the parent's paused
turn (see `oauth-token-pool` `isEligible`).

**There is no `claudeAuth.authenticated` setting.** `ClaudeAuthSettings` is
`{tokens, concurrencyDefault}`; the flag never existed and was never written, so
a gate that consulted it read every user as unauthenticated. `AppSettingsSnapshot`
deliberately omits `claudeAuth` so re-reading it is a compile error — do not
re-add it.

## Keep-alive multi-turn subagents

`delegate_subagent({ subagent_id, prompt, keep_alive: true })` keeps the
subagent's claude session open after the first `result` instead of tearing it
down. The main agent then drives further turns into the SAME warm session — no
re-spawn, warm cache. Star topology preserved: the main agent is always the one
calling these tools.

- **Transport (`adr-20260616-adr-20260616-sdk-pty-feature-parity`):** the SDK
  session uses its native streaming-input prompt queue —
  `startClaudeSession({ keepAlive })` leaves the `AsyncMessageQueue` open after
  the initial prompt and exposes the handle's `pushChannelPrompt` field backed
  by a queue push (shared with `sendPrompt` via `enqueueUserPrompt`). The field
  keeps the name of the channel-push transport the removed PTY driver used; no
  channel/dev-channels flag exists any more.
- **Turn drain:** each turn is a `pushChannelPrompt` followed by draining the
  persistent `HarnessEvent` stream until the next `kind:"result"` event, so a
  per-turn drain (`drainOneTurn` in `subagent-provider-run.ts`) returns once per
  turn and leaves the iterator open. A keep-alive run whose handle has no
  `pushChannelPrompt` fails closed.
- **Provider run:** `runClaudeSubagent` drains turn 1, then returns a
  `LiveTurnSource` (`runTurn(prompt, onChunk, onEntry)` + `close()`) via the
  widened `ProviderRunStart.start(onChunk, onEntry, { keepAlive })`. Keep-alive is
  Claude only; the tool rejects `keep_alive` for every other provider.
- **Orchestrator:** a `liveSessions` registry (keyed by `runId`) holds each
  warm session. Turn 1 runs through the normal `spawnRun` plumbing (slot,
  RunState, timeout, abort, events) but on completion registers a
  `LiveSession` instead of cleaning up; the RunState stays registered so
  cancel can reach it. Follow-up turns: `sendToLiveRun(runId, prompt)`.
  Teardown: `closeLiveRun(chatId, runId, reason)`.
- **Slot model:** there is no subagent pool. Each active turn (`spawnRun` turn 1,
  and each `sendToLiveRun`) is an ordinary automatic run: it takes a slot of its
  run environment from `RunScheduler.acquire` and releases it after. A parent
  waiting on a subagent gives up its own slot (`whileRunBlocked`) and
  is first in line when the last one ends, so one slot is enough at any depth. An
  idle live session holds no slot; `KANNA_SUBAGENT_MAX_LIVE` bounds processes.
- **Shared folders:** runs in one folder work at the same time, and
  `runsSnapshot()` names the other chats there in `sharesFolderWith`. Subagents
  that edit files in parallel each need `delegate_subagent({ worktree })`, a
  worktree of the same repository; without it they can overwrite each other.
- **Lifecycle bounds:** idle sessions are auto-closed after
  `KANNA_SUBAGENT_IDLE_TIMEOUT_MS` (default 300000), reset on each turn. Live
  process count is capped per chat by `KANNA_SUBAGENT_MAX_LIVE` (default 5) —
  over cap, `delegate_subagent({keep_alive:true})` fails `CAP_EXCEEDED`
  (no LRU eviction; an LRU session might be in use). `cancelChat` /
  `cancelRun` cascade-close all live sessions for the chat/run.
- **MCP tools** (registered under the same `subagentOrchestrator &&
  delegationContext` guard as `delegate_subagent`):
  - `delegate_subagent({ ..., keep_alive })` — turn 1; on completion appends
    `[run_id: ...]` to the reply so the model learns the handle.
  - `send_subagent_message({ run_id, prompt })` — drives a follow-up turn;
    blocks until that turn finishes; `NO_LIVE_SESSION` if unknown.
  - `close_subagent({ run_id })` — tears down + frees the process.
- **Env wiring:** both variables are read in `agent-runtime-config.ts` and wired into the
  orchestrator deps at `AgentCoordinator` construction; the
  orchestrator itself reads only its deps (side-effect seal).

## Background subagents (`delegate_subagent run_in_background`)

`delegate_subagent({ subagent_id, prompt, run_in_background: true })` launches a
subagent WITHOUT blocking the main turn. The MCP tool returns immediately with
`{status:"async_launched", run_id}`; the subagent's final reply is delivered
back into the main chat as a fresh turn when it finishes. Mutually exclusive
with `keep_alive` (the MCP host rejects both set). Works for any provider —
delivery is provider-agnostic. See
`adr-20260616-subagent-run-in-background`.

- **Orchestrator:** `delegateRun({background:true})` runs the subagent through
  the normal `spawnRun` plumbing (slot, RunState, timeout, abort,
  event-sourcing) but does NOT await it — it generates the runId up front,
  returns `{status:"async_launched", runId}`, and on terminal fires the
  `onBackgroundRunComplete(chatId, runId, BackgroundRunOutcome)` dep. The active
  background run holds a slot while in flight and, in the parent's folder, starts
  once the parent's turn has ended. No live-session registry
  (background runs are one-shot, not keep-alive).
- **Re-entry (provider-agnostic; /clears main only for an ARMED loop).** `AgentCoordinator.deliverSubagentToMain`
  is wired as `onBackgroundRunComplete`. Every delivery emits
  `auto_continue_accepted { source: "subagent_background", scheduledAt: now }` whose
  prompt is the structured `<task-notification>` XML (`buildTaskNotification`
  in `claude-session-config.ts` — same format Claude Code's LocalAgentTask uses, so the model
  parses task identity/status natively). An ARMED loop delivery first (1) wipes
  the chat's Claude `session_token` and closes or defers the warm session
  (`clearClaudeSessionContext`, the machinery builtin /clear uses) and (2) appends a
  `context_cleared` transcript entry, omits `<result>` (the task list stays the
  loop's only durability contract) and appends the full loop discipline prompt
  after the notification; the next main turn is a FRESH Claude spawn. An
  un-armed ad-hoc delivery clears NOTHING: main keeps its session token and warm
  session, so a conversation that launched a background researcher is still
  there when it reports back. It includes the subagent's `<result>` body
  (over 4k chars, the first 1k and the last 3k are kept, and the cut names the file
  `writeSubagentReply` saved the whole reply to) and a short "decide the next action" sentence, and
  never claims the context was cleared. Main's context grows with each
  un-armed delivery; the CLI's auto-compaction bounds it. See
  `adr-20261008-unarmed-delivery-keeps-context`. `fireAutoContinue` →
  `enqueueMessage` delivers it through the normal queue.
- **No wake cap.** Every delivery is a real event, never a self-poll — no runaway
  budget is meaningful here.

The un-armed delivery prompt's wording, and what an ARMED delivery
does differently, are in `.claude/skills/kanna-loop/SKILL.md`.

## Path-confined subagents (`allowedPaths`)

A subagent with `allowedPaths` is a boundary of its own, whatever the project's harness boundary is.
`buildSubagentProviderRunForChat` (`claude-subagent-wiring.ts`) gives it `confinedBoundary(harness, allowedPaths)`
(`harness-boundary.ts`): the SDK sandbox writes only those paths and denies reading the home directory outside them (`denyRead: [homedir()]` plus `allowRead`; a live
run showed Bash can still read system paths outside home, so Bash reads are NOT confined machine-wide), and `buildBoundaryGuardMatcher`
(`claude-boundary.ts`, a PreToolUse hook) refuses `Edit`/`Write`/`MultiEdit`/`NotebookEdit`, and `Read`/`Glob`/`Grep`,
outside them, resolving `..` and symlinks. It keeps the `claude_code` preset minus `LSP` and `Monitor` (the guard cannot see
what they touch), has no `additionalDirectories`, and gets no `subagentOrchestrator`, so it cannot delegate to
a run that would not inherit its paths. The old closed `PATH_CONFINED_TOOLSET` is gone: confinement is the sandbox plus the guard,
not the removal of Read/Edit/Bash. Codex runs get `workspace-write` limited to the same paths; Antigravity is refused.
