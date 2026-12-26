---
id: c3-210
c3-version: 4
c3-seal: 0434fb861a457653a73036e32355202a8395e0d8e0c7ebd3541c549f8e556692
title: agent-coordinator
type: component
category: feature
parent: c3-2
goal: 'Drive turn lifecycle across providers: start/cancel/resume Claude, Codex and Antigravity sessions, emit normalized transcript events.'
uses:
    - ref-colocated-bun-test
    - ref-event-sourcing
    - ref-provider-adapter
    - ref-tool-hydration
    - rule-colocated-bun-test
---

# agent-coordinator

## Goal

Drive turn lifecycle across providers: start/cancel/resume Claude, Codex and Antigravity sessions, emit normalized transcript events.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Orchestrate provider-agnostic agent turns and persist transcript events" |
| Category | feature |
| Lifecycle | Singleton orchestrator with per-chat session state |
| Replaceability | Replaceable provided turn command + transcript event contract preserved |

## Purpose

Owns the agent turn lifecycle: receives `chat.send` commands, picks the provider via the catalog, drives the Claude, Codex or Antigravity adapter, normalizes streamed events into transcript events, and writes them to the event store. Non-goals: provider transport details, command routing — those live in c3-211, c3-250 and c3-208.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Provider catalog loaded and event store ready | c3-212 |
| Input — Codex adapter | Routes Codex turns over JSON-RPC. runTurn publishes their live blocks through createLiveBlockPublisher to the registry's onLiveBlock sink, only while its ActiveTurn owns the chat, clears on a settling entry, on a live event that carries no block, and in its finally, and publishes none for a codex\_summary compaction turn. See adr-20261226-codex-live-text and adr-20261226-codex-live-tool-progress | c3-211 |
| Input — event store | Appends transcript events | c3-206 |
| Input — tool hydration | Normalizes tool entries before persistence | c3-303 |
| Input — process utils | Spawns/cancels child processes | c3-209 |
| Input — oauth token pool | Picks per-chat Claude OAuth token; rotates on rate-limit/auth-error; supplies refusal classifier | c3-224 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | UI streams a coherent turn from any supported provider | c3-101 |
| Primary path | chat.send → start session → stream events → finalize turn | c3-208 |
| Subagent live progress | onEntry fires onRunProgress directly (not chained on write chain) so UI updates synchronously with in-memory state; onChunk fires a debounced onRunProgress 100 ms after the last chunk for streaming text visibility. See adr-20260519-subagent-live-progress-decouple. | c3-207 |
| Alternate — cancel | chat.cancel propagates to provider; reaches a turn at any lifecycle point (booting / active / self-wake) | c3-211 |
| Alternate — resume | Resume reuses live session if available | c3-211 |
| Alternate — background self-wake | Task-notification wake turns stream with no ActiveTurn; ClaudeSessionState.selfWakeActive overlays status "running" via getActiveStatuses, getBackgroundTasksByChatId feeds ChatRuntime.backgroundTasks, and cancel interrupts the warm session (adr-20260802-background-selfwake-status-ui). A canUseTool request arriving mid-wake parks in PendingToolSlots (no ghost ActiveTurn — adr-20260807-pending-tool-slot); the wake's terminal result disarms the flag, defensively discards the slot, and drains the queued-message queue | c3-207 |
| Alternate — background-task keep-alive | A pending background task holds its Claude session warm against the idle reaper and the budget enforcer, because the task is a child of the CLI process. WHAT bounds that hold depends on the signal available (adr-20260808-background-task-level-signal-authoritative): once the SDK has sent a background_tasks_changed LEVEL snapshot the session is backgroundTasksLevelSourced and SET MEMBERSHIP alone is authoritative — no clock may expire it, because a healthy dev server is silent for hours and every timer and output-growth probe reads that silence as death. Absent the level signal (an old CLI, or before an SDK session's first snapshot) the fixed backgroundTaskMaxMs deadline governs and a lapsed deadline escalates through the visible wake ladder to abandonment (adr-20260801-background-task-wake-escalation) rather than a silent reap. Consequence: session.isHoldingWork is true for any non-empty level-sourced set and session.guardExpired never fires for one, so the clock stops mattering, and a level-sourced hold is bounded only by the SDK's REPLACE semantics plus the runner's finally releasing on transport death | c3-207 |
| Failure — provider error | Emits typed failure event; surfaces to client | c3-205 |
| Alternate — builtin slash command | /clear and /compact [instructions] are parsed by one pure parseBuiltinCommand (src/shared/builtin-commands.ts) and dispatched by one runBuiltinCommand, reachable from BOTH sendCommand and dequeueAndStartQueuedMessage — placed after the isChatBusy branch so a builtin typed mid-turn queues like any other message. /clear starts no turn: it nulls every provider's session token, tears down the warm claude session (a session still in use is marked contextClearPending and replaced at the next spawn) AND the codex and antigravity processes (which are reused on a cwd match regardless of token), and appends context_cleared. /compact is a turn whose shape follows the provider: every provider providerCompactsNatively lists (claude, openrouter, custom, antigravity) gets the command verbatim, while Codex — whose app-server exposes no compaction request — gets a Kanna-driven summarize turn reshaped into compact_boundary then compact_summary, boundary first because the history primer resumes at the last boundary. ActiveTurn.compactionTurn (proactive \| user \| codex_summary) replaced the old boolean: isProactiveCompactTurn gates the compactFailureCount breaker and the dequeue refusal, which bound Kanna's own injection only, and a compact_boundary entry never finalizes a turn — the result entry does. buildHistoryPrimer now starts at the last context_cleared/compact_boundary — without that a cleared chat re-sent up to 60000 chars of the conversation it just dropped, silently defeating the loop /clear path too. See adr-20260811-builtin-clear-compact-commands | c3-208 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-provider-adapter | ref | Provider-agnostic turn shape | must follow | All providers via adapter |
| ref-event-sourcing | ref | Events written before broadcast | must follow | Log is source of truth |
| ref-tool-hydration | ref | Tool calls normalized before persistence | must follow | Single hydration path |
| ref-colocated-bun-test | ref | Tests live next to coordinator | must follow | agent.test.ts |
| rule-colocated-bun-test | rule | Coordinator test suites enforce colocated-bun-test rule | must follow | agent.*.test.ts colocated with agent-coordinator.ts |
| c3-229 | ref | Workflow runs surfaced into ChatSnapshot via the coordinator | wired compliance target beats uncited local prose | workflow status panel wiring |
| c3-231 | ref | Coordinator holds the LocalCatalogService instance but owns no slash-command load path; the catalog is served by the project-commands topic | wired compliance target beats uncited local prose | Local-skill catalog is project-scoped, not chat state |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| send(command) | IN | Handles chat.send: starts one turn, or queues the message while the chat is busy | c3-208 | src/server/agent-coordinator.ts |
| Transcript events | OUT | Append-only typed events | c3-206 | src/server/agent-coordinator.ts |
| Cancel callback | IN | Propagates cancel to provider. FIRST settles any parked PendingToolSlots request turn-independently (takeAny → append discarded tool_result → resolve), so one Stop frees a question parked mid-turn or mid-self-wake. Then falls back through the states that render busy without an ActiveTurn: a startingTurns entry (provider session still booting) is marked cancelRequested + dropped and the interrupted/turn_cancelled pair written immediately, then the booting turn tears itself down silently on resolve; else a selfWakeActive session is interrupted directly. Never starts a queued message — Stop parks the queue. See adr-20260804-cancel-during-turn-boot, adr-20260807-pending-tool-slot | c3-211 | src/server/claude-cancel-handler.ts, src/server/claude-turn-starter.ts |
| startingTurns | OUT | Per-chat marker registered synchronously by startTurnForChat before its first await and removed in an identity-guarded finally, covering the window before an ActiveTurn exists. Read by cancelChat, by sendCommand/maybeStartNextQueuedMessage (busy check — prevents a concurrent turn on a second send mid-boot), and by getActiveStatuses (surfaces as starting) | c3-207 | src/server/claude-session-state.ts, src/server/agent-coordinator.ts |
| delegateRun({keepAlive?}) | IN | subagent_id resolved by exact id, else unambiguous exact name (id wins on collision, ambiguous name → UNKNOWN_SUBAGENT); a target with triggerMode==="manual" whose id is NOT in args.mentionedSubagentIds fails MANUAL_ONLY (the user must @-mention it); runs subagent turn 1; on keepAlive completion registers a live session (no /exit) and returns runId; over KANNA_SUBAGENT_MAX_LIVE per chat fails CAP_EXCEEDED | c3-226 | src/server/subagent-orchestrator.ts |
| delegateRun({background?}) | IN | Launches the run detached and returns {status:"async_launched", runId} immediately; the run still flows through spawnRun (permit, RunState, timeout, abort, events); on terminal fires onBackgroundRunComplete. Mutually exclusive with keepAlive | c3-226 | src/server/subagent-orchestrator.ts |
| getMentionedSubagentIds() | IN | Per-turn getter on KannaMcpDelegationContext supplying the subagent ids the user @-mentioned in the message that started the turn; threaded from AgentCoordinator.mentionedSubagentIdsByChat (sourced from parseMentions) through claude-session-spawner.ts and consumed by delegateRun's MANUAL_ONLY gate; subagent sub-spawn contexts pass an empty set so a subagent cannot drive a manual subagent | c3-226 | src/server/agent-coordinator.ts, src/server/claude-session-spawner.ts, src/server/kanna-mcp.ts, src/server/kanna-mcp-tools/delegate-subagent.ts |
| onBackgroundRunComplete(chatId, runId, outcome) | OUT | Dep fired when a background run reaches terminal; AgentCoordinator delivers the BackgroundRunOutcome back into the main chat as a fresh turn through deliverSubagentToMain, which emits an auto_continue_accepted event with source subagent_background | c3-227 | src/server/subagent-orchestrator.ts, src/server/agent-coordinator.ts |
| sendToLiveRun(runId, prompt) | IN | Drives a follow-up turn into a warm keep-alive session via channel push; acquires a permit for the turn only; NO_LIVE_SESSION if unknown | c3-226 | src/server/subagent-orchestrator.ts |
| closeLiveRun(chatId, runId, reason) | IN | Tears down a live session (close REPL, cleanup RunState, onRunTerminal); also driven by idle timeout + cancel cascade | c3-226 | src/server/subagent-orchestrator.ts |
| LiveTurnSource | OUT | Provider-run handle returned after keep-alive turn 1 — runTurn (push + drain one turn) + close; keeps the persistent HarnessEvent iterator open | N.A - SDK session handle from startClaudeSession | src/server/subagent-provider-run.ts |
| findSubagent(id) | IN | Snapshot lookup (by exact id, else unambiguous exact name) used by the MCP host to reject keep_alive for non-claude subagents, and by the delegate tool to reject an unresolvable subagent_id BEFORE delegateRun so no ghost failed-run record is persisted for a guessed id | c3-226 | src/server/subagent-orchestrator.ts, src/server/kanna-mcp-tools/delegate-subagent.ts |
| Subagent restriction threading | IN | buildSubagentProviderRunForChat resolves Subagent.workingDir + allowedPaths via c3-204 resolveSubagentRoots (with realpathAdapter), overrides spawn cwd, and passes allowedPaths plus a confinedBoundary into BuildSubagentProviderRunArgs → startClaudeSession, which receives the list as restrictedAllowedPaths; the native filesystem tools stay and a PreToolUse boundary guard denies any path outside the list, the SDK sandbox confines Bash to the same roots, and LSP and Monitor are removed because the guard cannot see their paths; the list also reaches the c3-226 kanna-mcp host for its beacon approval gate | c3-226 | src/server/claude-subagent-wiring.ts, src/server/subagent-provider-run.ts, src/server/claude-boundary.ts |
| describeUnknownSubagent(requested) | IN | Builds the UNKNOWN_SUBAGENT error text from the LIVE settings snapshot (each subagent as "name [id=...]", manual-trigger entries annotated, empty roster points at Settings) so the model self-corrects on retry even when the spawn-time system-prompt roster is stale; consumed by delegateRun's UNKNOWN_SUBAGENT failRun and the delegate tool's pre-delegation rejection | c3-226 | src/server/subagent-orchestrator.ts, src/server/kanna-mcp-tools/delegate-subagent.ts |
| emitAutoContinueEvent(event) | IN | Appends the ChatAutomationEvent (the auto-continue, loop and cron kinds; persisted kind strings unchanged), hands an auto_continue schedule event to the ScheduleManager and emits a chat state change (emitAutoContinueEvent in claude-autocontinue-commands.ts). It is the single append path for loop_armed / loop_disarmed, so arm, stop_loop, user takeover, chat delete and the repeated-failure disarm all go through one hook | c3-227 | src/server/agent-coordinator.ts, src/server/claude-autocontinue-commands.ts |
| Inbox handler guard | IN | buildInboxGuardMatcher in claude-inbox-guard.ts is a PreToolUse hook added by buildSessionHooks next to the loop guard. The spawner closure inboxToolPolicy reads the schedule id of the chat's current ActiveTurn and, for a triage or ask turn (inboxHandlerTurnKind in c3-247), returns the names of the custom MCP servers that back a source with a reply target; the hook denies Bash, send_chat_message, wait_for_chat_message and any mcp tool of those servers, matching the raw and the underscore-normalised server name | The deny is per turn, not per session, because a chat's session is reused across turns and spawn-time disallowedTools cannot change; agent-reply turns and non-handler turns are not restricted; Codex has no such hook, which is why Auto is Claude-only | src/server/claude-inbox-guard.ts |
| PendingToolSlots | OUT | Per-chat single home for parked AskUserQuestion / ExitPlanMode canUseTool continuations, independent of ActiveTurn (adr-20260807-pending-tool-slot). Transitions: park (dedup — occupied slot discarded first), take/takeAny (caller settles after its transcript append), discard (settle with discardedToolResult → buildCanUseTool denies). Read by respondTool, getPendingTool, getActiveStatuses (waiting_for_user overlay), getWaitStartedAtByChatId (parkedAt overlay), and the isChatBusy derivation consumed by sendCommand + maybeStartNextQueuedMessage; isClaudeSessionIdle and enforceClaudeSessionBudget never close a session whose chat holds a parked slot. ActiveTurn carries NO pendingTool field and ghost turns must not be reintroduced. An injected PendingToolObserver (AgentCoordinator appends chat_tool_pending on park and chat_tool_resolved on settle) reports every transition with one PendingToolResolution vocabulary from src/shared/types.ts: user (take), replied_in_chat (take when a plain chat reply answers a parked question), interrupted (takeAny, discard), superseded (park over an occupied slot); boot settles any dangling chat_tool_pending as interrupted via EventStore.recoverDanglingChatTools | c3-207 | src/server/pending-tool-slot.ts, src/server/claude-session-state-queries.ts |
| Turn-terminal turn duration | OUT | AgentCoordinator.handleTurnTerminal, registered through EventStore.subscribeTurnTerminal (which returns an unsubscribe that dispose calls), passes the listener's error through and makes one call into turn-metrics.ts recordTurnTerminalMetrics, which records kanna.turn.duration_ms (c3-234) before the cron branch, enriched from activeTurns.get(chatId) under the same invariant the cron attribution relies on — a turn is deleted from the map only after its terminal record persists. A failed turn adds failure_kind from classifyTurnFailure, a closed vocabulary built from the existing owners (the rate_limit and auth_error labels, the auth, prompt-too-long and unresumable-session detectors, the OAuth pool prefix, the stream-ended reason, and the Codex error tag stashed as ActiveTurn.codexErrorInfo beside usage); finished and cancelled turns carry no failure_kind. ActiveTurn.startedAt is REQUIRED and carried over from the StartingTurn at the single construction site, so the measurement includes spawn cost, which is the latency a user actually waits. A terminal with no ActiveTurn — a background-task self-wake — records nothing rather than a fabricated duration. See adr-20260821-perf-alert-github-tickets, adr-20261209-telemetry-tool-calls-failure-kind | c3-234 | src/server/agent-coordinator.ts, src/server/turn-metrics.ts, src/server/claude-turn-starter.ts, src/server/claude-session-state.ts |
| Turn-terminal token spend | OUT | The same handleTurnTerminal listener records the turn's token spend (c3-234 TURN_TOKENS / TURN_COST_USD) beside the duration, reading ActiveTurn.usage. The subscribeTurnTerminal listener signature stays (chatId, outcome, error?) — widening it would ripple through every subscriber to serve one observer — so both runners stash the result entry's usage onto ActiveTurn where they already set hasFinalResult: Claude, OpenRouter and custom endpoints in claude-session-runner.ts, Codex and Antigravity in claude-turn-runner.ts, both through c3-307 billedUsageOfResult so the entry-vs-usage cost precedence is settled in one place. A terminal with no result entry (cancel, spawn failure) stashed nothing and records nothing rather than a zero. Subagent spend never passes through here and is recorded separately at the subagent_run_completed emission, which is where a loop's per-iteration cost actually lands. See adr-20260825-fleet-token-spend-metrics | c3-234 | src/server/agent-coordinator.ts, src/server/claude-session-state.ts, src/server/claude-session-runner.ts, src/server/claude-turn-runner.ts |
| Codex skill roster | OUT | StartTurnDeps.listSkills(chatId) feeds c3-231's skill list into buildCodexDeveloperInstructions on the Codex and Antigravity branches of the spawn, naming each skill's absolute SKILL.md path so reading it IS the invocation. The Claude branch never passes it: the CLI discovers skills itself. Codex applies it at thread/start, thread/resume and thread/fork, Antigravity at session/new and session/fork, and startSession reuses a live session on a cwd match, so a skill authored mid-chat reaches the model at the next session start, a resumed or forked Codex thread included | c3-211 | src/server/claude-turn-starter.ts, src/shared/kanna-system-prompt.ts |
| Local slash-command expansion | IN | For a provider whose harness cannot resolve /name itself — everything providerExpandsSlashCommands does not list, so codex and antigravity today and any provider added later by default — resolveSlashExpansion resolves the line against c3-231 and starts the turn with StartTurnForChatArgs.promptOverride carrying the file's instructions while content stays the line the user typed. Dispatched from the two sites that already dispatch builtins: sendCommand AFTER parseBuiltinCommand (so /clear is never shadowed by a project command of that name) and after the isChatBusy branch (so a /skill typed mid-turn queues), and dequeueAndStartQueuedMessage for messages that are neither steered nor from a peer chat. An MCP skill command is tried first, for every provider. Every failure — unknown name, unreadable file, empty body, no catalog — returns null and the message is sent exactly as typed. See adr-20260905-provider-agnostic-slash-commands | c3-231 | src/server/claude-send-command.ts, src/server/skill-invocation.ts, src/server/claude-turn-starter.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Lost turn on crash | Event written after broadcast | Replay missing turn | bun run test src/server/agent.test.ts |
| Provider drift | Provider event shape change | Tool entries malformed | bun run check against src/server/agent-coordinator.ts |
| A triage or ask turn sends through the reply server or a shell | Dropping the scheduleId from ActiveTurn or not adding the inbox guard to buildSessionHooks | The guard test denies Bash and the raw and normalised reply tool for a triage turn and allows them for an agent-reply turn | bun run test src/server/claude-inbox-guard.test.ts |
| Mermaid correction loop — the model cannot fix its diagram and is asked every turn | The turn-end guards (createCoordinatorTurnEndGuards, passed as RunClaudeSessionDeps.turnEndGuard) are rebuilt per turn instead of per coordinator (the asked-diagram memory in their ModelEscalation is what makes the ask once-only), or the once-per-diagram / queued-user-message / repairable-diagram short-circuits are dropped | mermaid-guard.test.ts asserts one ask per diagram and no ask for a diagram the repair saves; model-escalation.test.ts asserts it stands aside for a queued message; runner tests assert the guard runs on the success branch only and BEFORE maybeStartNextQueuedMessage | bun run test src/server/mermaid-guard.test.ts src/server/model-escalation.test.ts src/server/claude-session-runner.test.ts |
| Session torn down under a booting turn, stranding a turn that never ends | A teardown gate that hand-rolls a busy-subset and omits startingTurns — the ActiveTurn is registered only after the spawn resolves, and a reused warm session still carries the previous turn's lastUsedAt so it sorts first in LRU. Compounded when closeClaudeSession deletes the session-map entry before the runner's finally, which then skips recordTurnFailed, activeTurns.delete and pendingTools.discard | enforceClaudeSessionBudget, isClaudeSessionIdle and clearClaudeSessionContext all consult startingTurns; the runner settles by ownership via ActiveTurn.sessionId rather than residency, falling back to residency when the turn declares no session, and leaves a superseding session strictly alone | bun run test src/server/claude-session-runner.test.ts src/server/claude-session-lifecycle.test.ts src/server/claude-session-state-queries.test.ts src/server/claude-context-commands.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/agent-coordinator.ts | c3-210 Contract | Orchestration detail | src/server/agent-coordinator.ts |
| src/server/agent.test.ts | c3-210 Contract | Test cases per surface | src/server/agent.test.ts |
