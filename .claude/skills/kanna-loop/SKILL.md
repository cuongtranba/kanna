---
name: kanna-loop
description: Autonomous long-horizon loops — the notification-driven orchestration pattern, setup_loop, the verify oracle and its arm-time gates, the chat's native Claude task list (TaskCreate, TaskUpdate, TaskGet, TaskList under one per-chat CLAUDE_CODE_TASK_LIST_ID) that IS the loop's plan and that Kanna only observes, loop-armed tool blocking, the Progress panel, and loop wake recovery. Use whenever a task involves /loop, setup_loop, stop_loop, resume_loop, run_verify, integrate_loop_branches, native task events (native_task_*), the retired Kanna task tools (task_create, task_claim and the rest), an armed loop, a loop that stopped waking or stalled, a loop that declared GOAL MET too early or kept going after the work was done, loop_armed / loop_disarmed / loop_run_outcome events, or the chunk labels and rows in the chat footer's Progress card. Read it before changing the rendered loop prompt, since several of its phrases are asserted structurally and dropping one fails validation.
---

# Notification-driven loop orchestration

Long-horizon autonomous loops (eslint burn-downs, migration sweeps, multi-hour
codemods) run under a notification-driven pattern with per-iteration `/clear`
on the main agent's Claude session. Nothing wakes the orchestrator on a timer:
each iteration starts from a worker's completion notification (this pattern
supersedes `adr-20260603-agent-self-scheduled-wake`).

**The plan is the chat's native Claude task list, not a markdown file and not a
Kanna store.** Every Claude session Kanna starts for a chat — main turns and that
chat's Claude subagent workers — runs with `CLAUDE_CODE_TASK_LIST_ID=kanna-<chatId>`
(`withChatTaskList`, `claude-spawn-helpers.ts`; the id comes from
`claudeTaskListId` in `src/shared/chat-tasks/types.ts`). The CLI keeps that list
under `~/.claude/tasks/kanna-<chatId>/`, so it survives Kanna's `/clear` (a new
session id), compaction and a server restart, and every writer shares it. Only the
model mutates it, through the native `TaskCreate` / `TaskUpdate` / `TaskGet` /
`TaskList` tools. Kanna OBSERVES the successful results (see "Native task
projection" below) and never writes task state. The markdown tracking tools
(`query_tracking_file` / `append_tracking_row` / `replace_tracking_section`)
are documents only (see kanna-sessions); the loop does not use them.

**Roles:**
- **Main agent = orchestrator; stateless-in-context, stateful-in-tasks.**
  Every subagent completion delivery to an ARMED loop /clears the main-agent
  Claude session (wipes `session_token`, appends `context_cleared` transcript
  entry). The next main turn is a FRESH Claude spawn on the SAME native list,
  and re-reads the plan with `TaskList`. An un-armed delivery does not clear
  anything.
- **Subagent = worker per iteration.** Fresh Claude spawn per delegation
  (`sessionToken: null, forkSession: false` — enforced in `runClaudeSubagent`,
  `subagent-provider-run.ts`), started with the PARENT chat's id, so it writes
  the parent's native list. It does one task and records the outcome by SETTING
  the task's status with `TaskUpdate`, not by appending to a log. A worker
  without the native tools (Codex) cannot record it; the orchestrator then reads
  the run's result and settles the task itself (step 5 of the prompt).
- **The native task list** is the ONLY durability contract. Main context is
  intentionally ephemeral. Because a task's status is set rather than appended,
  a completed task cannot pile up and be redone.

**Wake path:** the model calls
`mcp__kanna__delegate_subagent({run_in_background: true, prompt: ...})` and
ends the main turn. `SubagentOrchestrator` runs the subagent through the
existing permit pool + timeout + event-source plumbing; on terminal, its
`onBackgroundRunComplete` hook fires `AgentCoordinator.deliverSubagentToMain`,
which /clears the main session (armed loops only) and emits an
`auto_continue_accepted` event with `source: "subagent_background"`. The wake prompt is the validated static
loop template PLUS a freshly-rendered `<loop-state>` block
(`loop-wake-prompt.ts`, `composeLoopWakePrompt`): Kanna's READ-ONLY view of the
native list as last observed — counts, tasks missing from the last native read,
and each in-progress task's owner run with its liveness from
`store.getSubagentRuns`. It says `TaskList` is the authority; it exists so a
parallel orchestrator can tell a dead worker from a live one.
`fireAutoContinue` → `enqueueMessage` delivers it through the normal queue.

**Loop termination:** absence of delegation. When the model calls `TaskList`,
runs the TERMINAL CHECK, and sees every task completed with the oracle green,
it does not delegate. The main goes idle. No timer to disarm, no wake cap to
worry about.

**Waiting on a workflow:** its status shows in the disk-watch panel; to be
woken when it finishes, `delegate_subagent` a status-check subagent.

**Native `ScheduleWakeup`** is not in `CLAUDE_TOOLSET`, so the model cannot call
it — the CLI cron is a dead-letter under Kanna's spawn model and there is no
Kanna replacement. The native `/loop` slash command therefore has no way to
schedule; use `delegate_subagent({run_in_background: true})` instead.

**Example native task list (what `TaskList` returns, structured):**
```json
{
  "tasks": [
    { "id": "4", "subject": "no-empty-function chunk 4/8", "status": "completed", "blockedBy": [] },
    { "id": "5", "subject": "no-empty-function chunk 5/8", "status": "in_progress", "owner": "run-9", "blockedBy": [] },
    { "id": "6", "subject": "no-empty-function chunk 6/8", "status": "pending", "blockedBy": ["5"] }
  ]
}
```
A failed approach is a `Failed approach: …` line the worker (or orchestrator)
appends to the task's description with `TaskUpdate`, read back with `TaskGet`
(`LOOP_FAILED_APPROACH_LABEL`, `loop-progress.ts`). There is no separate note
store.

**Example `/loop` recurring prompt:**
```
TaskList. If every task is completed and the oracle is green → STOP (do not
delegate). Else: TaskUpdate the next pending task to in_progress, then
delegate_subagent({run_in_background: true, prompt: "<that task>; verify oracle;
TaskUpdate status completed then terminate"}). End this turn.
```

## setup_loop MCP tool (validated template)

Instead of writing the recurring prompt by hand, the user can say "set up a
/loop with goal X, verify command Y" and the model calls
`mcp__kanna__setup_loop({ goal, verify_command, chunk_hint?, subagent_id?, workdir?, parallelism?, force? })`.
The server owns the template so the prompt is deterministic.

- **Pure validator** (`src/server/loop-template.ts`): rejects blank goal /
  unparseable verify command (unbalanced quotes), an unknown or manual-trigger
  subagent, a relative workdir and an out-of-range parallelism. Returns a flat
  error list (does not fail-fast); the tool surfaces the list as `isError`.
  (There is intentionally NO length cap on `goal` / `chunkHint`.)
- **Writes no task and no file.** Kanna cannot call the native tools, so arming
  never creates tasks. `chunk_hint` becomes a seeding step prepended to the FIRST
  loop turn only (`seedPlanPrompt`, `claude-loop-commands.ts`): "if `TaskList`
  shows no task with this subject, create it with `TaskCreate`" — idempotent
  if that turn is re-fired. Without a hint the orchestrator writes the first
  step itself (case (d)).
- **`tracking_file` is refused.** It used to import a markdown checklist into
  Kanna's own task store; that silently turned a document into tasks, so the
  parameter now fails with "tracking_file is retired" rather than being ignored.
- **Re-arm safety.** Arming refuses (unless `force: true`) when the chat's native list, as last observed, still has unfinished tasks from an earlier plan (`currentNativeTasks`), listing them as `#<id> <subject>`.
- **Time budget.** Optional `time_budget_minutes`; see [references/time-budget.md](references/time-budget.md).
- **Coordinator entry** (`AgentCoordinator.setupLoop`): after validation,
  seeding, wipes the chat's Claude `session_token`, appends `context_cleared`,
  and emits `auto_continue_accepted` with the templated prompt (source
  `subagent_background`). Codex untouched.
- **Registration guard**: only registered on MAIN chats (`delegationContext.depth === 0`)
  — subagent spawns lose the no-op tool.
- **Rendered prompt invariants:** `validateLoopSetup` asserts that the rendered
  prompt contains every phrase in `LOOP_STEP_INVARIANTS` (serial) or
  `LOOP_PARALLEL_STEP_INVARIANTS` (parallel), both in
  `src/shared/loop-progress.ts` — read them there before editing the template.
  Dropping any phrase fails validation, so the invariant lists and the rendered
  template are edited together.

## Loop oracle + arm-time gates (adr-20260805-loop-oracle-hardening)

**The oracle is a proxy; the plan is the authority.** A loop once declared
GOAL MET at stage 4 of a 12-stage plan because its verify command — two greps
plus the standing gate — flipped green early. Step 3 of the rendered prompt is
therefore four cases over TWO signals, not one:

| verify | task list | orchestrator does |
| --- | --- | --- |
| exit 0 | no pending / in_progress task | TERMINAL CHECK (below) → `GOAL MET` → `stop_loop` |
| exit 0 | still has an unfinished task | `ORACLE TOO WEAK` → `stop_loop`, hand to a human |
| non-zero | a task is pending | delegate (normal case) |
| non-zero | no pending task | write the next task itself (`TaskCreate`), then delegate |

The oracle-green-but-plan-full case deliberately STOPS rather than continuing:
the loop cannot tell a stale plan from a weak oracle, and only a human can
retighten the definition of done.

**TERMINAL CHECK.** The oracle alone is not enough to declare victory — a
grep-shaped oracle can flip green while real work remains. Before GOAL MET the
orchestrator must call `TaskList` (it always returns the whole list) and confirm
EVERY task is completed; any pending or in_progress task is case (b). The worker
brief carries the mirror rule: before it marks the LAST task completed it runs
the same check, and if any task remains it leaves that task for the orchestrator
to delegate rather than declaring the plan done.

**`setup_loop` refuses at arm time**, before the context wipe — every one of
these used to surface an iteration later, or not at all:

- worker is manual-trigger (`triggerMode` is carried in
  `LoopSetupContext.roster`; dropping it at the call site is the original bug —
  `MANUAL_ONLY` then fired only at the first delegation);
- the verify command **already exits 0** (the loop would declare GOAL MET
  having done nothing — either the goal is met or the oracle is too weak);
- the chat's native task list still has **unfinished tasks from an earlier
  plan**, as last observed (arming over them would mix two plans) — listed in
  the error; `force: true` overrides;
- `workdir` is not the project checkout or a worktree of the same repo;
- `parallelism` outside 1..`MAX_PARALLELISM` (3).

`force: true` overrides the already-passing-oracle and incomplete-tasks
refusals.

**`workdir`.** The loop's working directory — where the verify command runs and,
for a parallel loop, the integration tree branches merge into. Defaults to the
project cwd; point it at a sibling git worktree so the work sits beside the
branch it describes. Bounded by `isWorktreeOfSameRepo` (compares `git rev-parse
--git-common-dir`, which makes worktrees of one repo compare equal while an
unrelated repo does not). `integrate_loop_branches` resolves the integration
workdir from the armed loop **per call**, not per spawn — tools are built at spawn
and `setup_loop` arms mid-turn.

**`parallelism`** (default 1, max `MAX_PARALLELISM` = 3) switches the loop to the
orchestrator-assigned protocol below. The cap is 3, not 4, because `DEFAULT_MAX_PARALLEL` is the
whole server's subagent permit pool — a loop allowed to take all 4 starves every
other chat, and exhaustion does not fail, it queues silently.

## Parallel loops — the orchestrator assigns, the native list records
(adr-20261130-native-claude-task-authority)

For `parallelism > 1` the plan is the same native task list. Kanna's old claim
protocol (`task_claim` / `task_settle` / `claim_id`, an atomic lease in Kanna's
own store) is gone: it was a second writable task authority. The native fields do
the job instead:

- **Dependencies** are `blockedBy` (`TaskUpdate({ addBlockedBy })`).
- **Ownership** is `owner`. The orchestrator starts each task in this order:
  `TaskUpdate({ status: "in_progress", owner: "kanna-loop" })`, then
  `delegate_subagent`, then `TaskUpdate({ owner: <run_id> })`. Setting the run
  id only after the delegation returns cannot undo a worker that already
  finished, because that last call changes the owner, not the status.
- **Worktree and branch** are `worktree:` and `branch:` lines in the task's
  description (`LOOP_TASK_WORKTREE_LABEL` / `LOOP_TASK_BRANCH_LABEL`, read by
  `readLoopTaskWorkspace`), because `TaskGet` returns the description but not
  `metadata`.

**There is no lock because there is one scheduler.** Only the orchestrator starts
work, and its turns are serialised per chat. A task is READY when it is pending,
every `blockedBy` task is completed, its description names a worktree, and no
in-progress task with a RUNNING owner holds that worktree.

**Reclaim is keyed on run liveness, NEVER on a wall clock.** A worker that fails
cannot be trusted to release its task, and only a run completion produces a wake.
So the wake's `<loop-state>` block lists every in-progress task's owner run with
its liveness (`running` / `finished` / `unknown`), and the prompt tells the
orchestrator to return an in-progress task whose owner is not running to pending
with `TaskUpdate({ status: "pending", owner: "" })` before it picks work. A TTL
cannot do this: TTL expiry generates no wake.

**Integration** is the server tool `integrate_loop_branches`
(`kanna-mcp-tools/loop-integrate.ts`). It reads the native projection, merges
the branch of every completed task into the integration workdir
(`mergeLoopBranch`, `loop-integrate-io.adapter.ts`) and records nothing:
merging an already-integrated branch is a no-op, so no `integrated` flag is
needed. It stays a SERVER tool, not prompt-level git, because a multi-step
stateful git operation driven by prompt discipline is the least reliable place
to put it.

**Decision table gains two rows.** `WAIT` (nothing READY, a running worker holds
work the rest depend on) ends the turn without delegating or stopping — the
finishing worker wakes it. `QUEUE BLOCKED` (nothing READY, no running worker,
unfinished tasks) stops for a human: a cycle, a `blockedBy` naming a missing
task, or a task with no worktree.

The integration branch defaults to the branch checked out in `workdir` at arm
time.

**The failure budget scales** — `loopFailureBudget(parallelism)` is
`MAX_CONSECUTIVE_LOOP_FAILURES + parallelism - 1`. At a flat 3 with three
workers, one correlated failure (expired token, bad worktree set) burns the whole
budget in a single round, where in serial it covers three independent attempts.
Both consumers — `deliverSubagentToMain` and `handleFailedLoopTurn` — share it,
because they increment one counter.

**`/clear` during a parallel loop had to be fixed to work at all.**
`clearClaudeSessionContext` only closed the session when `!isSessionInUse`, so a
worker completing during another worker's wake-turn silently no-opped the clear
and the next orchestrator turn ran inside the previous turn's context — breaking
"fresh context, the task list is the only state" exactly where the parallel design needs
it. It now sets `session.contextClearPending`, which `spawnClaudeTurn` reads as a
respawn trigger beside `loopArmedAtSpawn`.

**Workers never call `run_verify`** — it resolves its cwd from the armed loop, so
a worker would verify the INTEGRATION tree rather than its own worktree, and
could be served a sibling's cached result. The worker prompt tells it to run the
verify command with Bash inside its own worktree instead.

**`LOOP_PARALLEL_STEP_INVARIANTS` is a SEPARATE, complete list** from
`LOOP_STEP_INVARIANTS`. Adding the parallel phrases (`integrate_loop_branches`,
`READY`, `owner`, `run_id`, `WAIT`, `QUEUE BLOCKED`, `git -C`) to the
serial list would require them in the serial prompt too; the two lists move
independently so serial and parallel prompts can each change alone.

**Host-owned failure backstop.** A `loop_run_outcome` auto-continue event
records each iteration; `deriveLoopState` folds it into `consecutiveFailures`
(reset by `loop_armed` and by any success). At
`MAX_CONSECUTIVE_LOOP_FAILURES` (3) the host emits `loop_disarmed` with reason
`repeated_failures`. This is what lets the prompt safely tell the model to
RETRY infra failures (`AUTH_REQUIRED`, `CAP_EXCEEDED`, timeouts) instead of
calling `stop_loop`, so one transient auth error does not park the run until a
human notices.

**`run_verify` (oracle memoization).** The gate ran twice per productive
iteration (orchestrator, then worker) at ~65s each, and again on iterations
where nothing could have changed. `mcp__kanna__run_verify` runs the armed
loop's command and caches the result on a workspace digest (`git rev-parse
HEAD` + `status --porcelain` + size/mtime of every dirty path, sha256'd,
`loop-verify-io.adapter.ts`). Unchanged tree → the previous result instantly.

**A null digest is NEVER cached** (`loop-verify-cache.ts`): a non-git or
unfingerprintable tree must re-run, because serving a remembered pass for an
unknown tree is the same stale-green failure this whole section exists to
prevent. Timed-out runs are not cached either — a timeout says nothing about
the tree. Cache is in-memory, process-scoped, bounded at 64 entries; a restart
re-runs the oracle, which is the safe direction to be wrong in.

Loops armed before this landed replay with `verifyCommand`/`workdirAbs` null on
`LoopState`; `run_verify` then refuses and asks for a re-arm rather than
guessing a command to execute.

**Oracle guidance.** Prefer a test in the repo over a grep in a shell script:
a `renderToStaticMarkup` assertion cannot be satisfied by an import line,
whereas `grep -q SplitContainer` can. Scope the oracle to the TERMINAL state
of the plan, not the current stage.

**Arm-time oracle audit (adr-20260806-loop-oracle-audit).** `setup_loop` now
says the above at the moment it matters: pure `auditOracle` +
`extractOracleScriptPath` (`loop-template.ts`) statically inspect the verify
command and the `.sh`/`.bash` it references (read via `readOracleScript` in
`loop-template-io.adapter.ts`, confined to the loop workdir). Weak markers
(`test -f`, `[ -f`, `grep -q|-c|-L`, `ls … /dev/null`) with no test-runner
invocation, three-plus markers gating a real test run, or an unreadable
referenced script each produce one warning on the required
`SetupLoopHandlerResult.oracleWarnings`, rendered as an `Oracle audit:` block
appended to the setup_loop reply. NON-FATAL by design — heuristics misfire and
the operator owns the oracle; the audit never blocks arming. Pattern tables
live beside `auditOracle`; extend them with a unit fixture in the same PR.

**`getArmedLoop` must be SUPPLIED at every spawn site.** `ArmedLoopInfo`
(`{verifyCommand, workdirAbs, trackingFileRel, parallelism}`) backs `run_verify`
and the task tools' integration workdir + `requireWorktree` gate. It once shipped
declared-but-never-passed, which silently hid `run_verify` entirely. It is wired
from `toArmedLoopInfo(isLoopArmed(chatId))` (the single `LoopState` →
`ArmedLoopInfo` adapter, `claude-loop-commands.ts`) on BOTH
the main-turn path (`claude-session-spawner.ts`) and the subagent path
(`claude-subagent-wiring.ts` → `subagent-provider-run.ts`). The same sites also
thread `chatTaskStore`, so a WORKER's `task_*` calls land on the PARENT chat.
**Do NOT copy `isLoopArmed`'s `delegationContext.depth === 0` gate onto them** —
that gate is right for tool-blocking (only the orchestrator is blocked) and wrong
here: the task tools are registered for subagents too, which is the whole point.

## Loop Progress row labels (adr-20260805-loop-chunk-label)

A run's Progress row reads `SubagentRunSnapshot.label`, which
`deriveChunkLabel(prompt)` derives from the spawn prompt's first line. That is
right for an ad-hoc delegation (model-authored prompt) and useless for a loop:
`renderLoopPrompt` joins the worker brief into ONE line and asks for it verbatim,
so every row would render the same boilerplate. The `[chunk: …]` marker carries
chunk identity instead: the worker prompt opens with
`[chunk: <the subject of the task you are delegating>]`, the ONE substitution
step 4 asks the orchestrator to make. `parseChunkMarker` (shared, pure) returns
null for an unsubstituted `<…>` body so template noise never reaches the UI;
pinned by `"[chunk:"` in the template's `requiredSubstrings`. The delegated task's
own subject is the label; an unsubstituted marker yields no label (the run falls back to the
subagent name). The label rides `delegateRun({label})` → `spawnRun`.

(The Progress card ROWS themselves are task-sourced — see the next section — so
`deriveChunkLabel` now matters only for the per-run label on an errored run that
owns no task.)

## Native task projection — Kanna observes, never writes

`src/shared/chat-tasks/` is a READ-ONLY projection of each chat's native list,
for the UI, history and reconnect. It is not a second task state:

- **Observation, successful results only.** `observeNativeTaskEntry`
  (`event-store-tasks.ts`) pairs a `TaskCreate` / `TaskUpdate` / `TaskGet` /
  `TaskList` `tool_call` with its `tool_result` by `tool_use_id`; an error result,
  a `TaskUpdate` whose structured result is not `success: true`, or a call with
  no result changes nothing. It runs for the main transcript (`appendMessage`)
  AND for every Claude subagent run's entries (`appendSubagentEvent`), because
  workers write the parent chat's list. Code Mode is no exception: the CLI emits
  the nested `toolu_cc_*` frames as ordinary tool calls.
- **Events** (`native_task_created` / `_updated` / `_deleted` / `_listed` /
  `_fetched`, `types.ts`) carry `listId` and `sourceToolUseId`, and use
  `v: STORE_VERSION` like every store event — replay resets the WHOLE local
  history on any other version. The fold applies one tool call once (dedup by
  `sourceToolUseId`), ignores an update for a task it never saw created (no
  fabrication), and only folds events whose `listId` is this chat's
  (`claudeTaskListId`), so chats and old session-scoped lists never mix.
- **Reconciliation.** A `TaskList` result is authoritative for the whole list: a
  listed task is upserted; an absent completed task becomes `cleared` (the
  interactive CLI resets an all-completed list, a headless session never does,
  and an inline cron fire resets it through `native_task_list_reset`, which
  clears every task); an absent unfinished task becomes
  `missing` and is never marked completed by Kanna. `TaskGet` reconciles one
  task the same way. In-process subagents share the session's list in SDK
  0.3.332 (verified live: a subagent's `TaskCreate` took the next id of the
  parent's list), and their results carry no structured `tool_use_result`, so a
  create's id is read from the text `Task #<id> created successfully`.
- **Legacy.** Events from Kanna's retired store (`k:` tasks, claims, notes) and
  the old session-scoped mirror (`n:` ids) stay on disk and replay into
  `projection.legacy`, read-only. `unmigratedLegacyTasks` counts only
  Kanna-owned (`k:`) tasks that are unfinished, not moved and not dismissed: an
  old `n:` row was only Kanna's copy of a native task, whose truth lived in a
  session list, so it is history and never "unfinished work" (the old mirror's
  subagent mis-scoping left such rows stuck as pending). The Tasks card shows the
  count with **Recreate as native tasks** (`chat.recreateLegacyTasks`), which
  queues a visible prompt asking the agent to recreate the ones that still matter
  with `TaskCreate` and `metadata: { kannaLegacyTaskId }` (a native task
  carrying that key marks the legacy task as moved), and **Dismiss**
  (`chat.dismissLegacyTasks`), which appends one `legacy_tasks_dismissed`
  event so tasks the agent skipped stop counting. That event is the only one
  Kanna writes about legacy tasks; it hides, it never deletes.

## Loop Progress panel — task-sourced steps

The chat footer's Progress card lists the loop's WHOLE plan, derived from the
chat's native projection (`buildLoopProgress` in `src/shared/loop-progress.ts`,
fed by `currentNativeTasks` in `read-models.ts`). The unified card
(`src/client/app/LoopProgressSection.tsx`) is titled "Progress" when a loop is
armed and "Tasks" otherwise, showing a `completed/total` tally in the latter.

- **One row per task**, in creation order: completed → `done`, in_progress →
  `running`, pending → `pending`, a pending task blocked by an unfinished task →
  `blocked` (`isBlockedNativeTask`), and a task the last native read no longer
  returned → `missing`. `cleared` tasks are history and not shown. When armed,
  an errored subagent run that owns no task is appended as a `failed` row; a run
  that owns one (`owner`) is not duplicated.
- **Transport:** no new WS topic and no file watcher. `loopProgress` rides the
  existing `ChatSnapshot`, re-pushed when the transcript or a subagent run
  changes.

## Structured tracking-file access — documents only

The loop does not use a tracking file, and no tracking file is a task list. The
structured tracking-document tools serve the durable-document use kanna-sessions
documents (a repo-resident file the user reads, commits and diffs):

- **Pure engine** (`src/shared/structured-doc/`): a format-agnostic port
  (`StructuredDoc`: `sections` / `query` / `listItems` / `append` / `replace`) +
  an extension registry (`resolveStructuredDoc(ext)`). NO IO — allowed in
  `src/shared/**` under the side-effect seal.
- **IO leaf** (`src/server/structured-doc-io.adapter.ts`): `readDoc` /
  `writeDoc` byte IO only. `kanna-mcp.ts` serializes each read-modify-write on
  the confined absolute path with `createKeyedLanes()` from `serial-lane.ts`.
- **MCP tools** (`kanna-mcp.ts`, `buildTrackingDocToolList`): `query_tracking_file`,
  `append_tracking_row`, `replace_tracking_section`, registered whenever a
  `chatId` is present. A missing file is always an error; the old task-state
  skeleton (Completed / Remaining sections) was a competing task file and is gone.

## Loop-armed state + hard tool-block (adr-20260712-loop-orchestration-hardening)

`setup_loop` durably arms the loop (`loop_armed` auto-continue event carrying
the resolved `subagentId` + rendered prompt; replayed by `deriveLoopState`).
`mcp__kanna__stop_loop` (model, on GOAL MET) and a real user `chat.send`
(takeover — awaited before the turn starts) emit `loop_disarmed`. While armed:

- **Filter-at-spawn (Claude Code's `filterToolsForAgent` pattern).**
  `LOOP_BLOCKED_NATIVE_TOOLS` (Edit/Write/NotebookEdit/Task/Agent) are removed
  at spawn via `options.disallowedTools`, so the model never sees them.
- **Mid-turn guard is a PreToolUse hook, not `canUseTool`.** The SDK never
  consults `canUseTool` for a call the permission mode already approved, and
  under `acceptEdits` or `bypassPermissions` that is every Edit/Write inside the working
  directories. The SDK session registers a PreToolUse hook
  (`buildLoopGuardHooks`, `claude-session-start.ts`) that reads
  `isLoopArmed()` per call and denies the blocked tools, which also covers
  the turn in which `setup_loop` armed the loop, before the respawn.
- **Respawn on armed flip.** Spawn args are immutable per process, so
  `ClaudeSessionState.loopArmedAtSpawn` is compared against the live
  `isLoopArmed()` in `startClaudeTurn`'s reuse condition — any flip (arm or
  disarm) forces a fresh session at the next turn boundary.
- **Armed wakes re-inject the full loop prompt** (see the re-entry rules in
  `.claude/skills/kanna-subagents/SKILL.md`), never the generic "decide next
  action" string.

## Per-subagent maxTurns (Claude Code frontmatter analog)

`Subagent.maxTurns` (Settings → Subagents editor; optional, unset = unbounded,
positive int) caps agentic turns per run — the analog of Claude Code's
per-agent-definition frontmatter `maxTurns` (NOT a global setting there
either; CC hardcodes 200 only for its fork agent). Enforcement:

- **Claude SDK runs:** threaded natively into `query()` `options.maxTurns` —
  the SDK stops gracefully at the limit and the accumulated output is kept
  (CC's `max_turns_reached` semantics).
- **Codex and OpenRouter runs:** no native bound — `SubagentOrchestrator`
  applies a host-side backstop (`ProviderRunStart.maxTurns` +
  `nativeMaxTurns: false`): the run is aborted with error code `MAX_TURNS`
  once its `tool_call` entry count exceeds the bound. Harder semantics than
  native (abort, not graceful); the `nativeMaxTurns` flag prevents the
  backstop from clobbering the SDK's graceful stop.

## Loop wake recovery — three windows where a wake is lost

An ARMED loop always holds exactly one pending wake: a running subagent, a
queued message, or an active turn. Three ways that invariant broke, each fixed
by a different pass. The general queued-message durability rules live in
kanna-sessions ("Queued messages are released on commit, not on dequeue"); what
follows is the loop-specific half.

**`recoverArmedLoopWakes` — the wake that died WITH the server.** The loop's
background subagent (or its delivery in `deliverSubagentToMain`, whose four
writes are not atomic) died before reaching the queue. Observed twice: chat
c87ab0ad (OOM killed run fc17bee6 seven minutes in) and chat 5cea83a7 (OOM
landed 118 ms after `loop_run_outcome`, before `auto_continue_accepted`). At
boot no subagent survives the dead process, so armed + idle + empty queue
proves the wake is lost, and the recovery re-emits it from the durable
`LoopState.prompt`. Runs AFTER `recoverQueuedMessages` on purpose: a chat whose
wake survived to the queue is busy (or still queued) by then, so the armed-loop
pass cannot double-fire it. The busy check goes through the injected
`isChatBusy` (the single predicate), never ad-hoc maps.

**`handleFailedLoopTurn` — the wake lost while the server kept running.** Both
passes live in `src/server/loop-wake-recovery.ts` and share ONE re-arm
(`rearmLoopWakeIfLost`), so what counts as a lost wake cannot drift between
them. An orchestrator turn that dies BEFORE it calls `delegate_subagent` leaves
no subagent to deliver, no queued message, and no active turn — and
`deliverSubagentToMain` is unreachable by construction, so nothing re-armed.
Observed twice in chat 108b8a13: an `api_error: ENOTFOUND` ended the wake turn
on 2026-08-28 (stalled 16 h, released only by a server restart) and again on
2026-08-29 (stalled 55 min, until the user typed "resume", which disarms). A
transport error matches neither `detectFromResultText` nor the auth detector, so
`handleLimitDetection` — the only other path that re-arms a failed main turn —
never fires.

It hangs off `AgentCoordinator.handleTurnTerminal` (a `subscribeTurnTerminal`
listener) on `outcome === "failed"`, the choke point every provider terminal path already funnels through. Four things
about it are load-bearing:

- **The re-arm is DEFERRED** (injectable `RearmScheduler`, default `setTimeout`).
  `recordTurnFailed` fires the observer BEFORE `activeTurns.delete` and before
  the queued-message drain, so an immediate re-arm reads a chat that is still
  busy. Every guard is re-evaluated at fire time, which is what makes the exact
  delay uncritical.
- **It records `loop_run_outcome {ok: false}`** so a repeatedly-crashing
  orchestrator feeds `MAX_CONSECUTIVE_LOOP_FAILURES` and gets disarmed with a
  visible reason. Without it this fix trades a silent stall for a silent hot loop.
- **The `running`-subagent guard is RUNTIME-ONLY.** A turn that failed after
  delegating still has its wake held by that run. The boot pass must NOT consult
  it: a run killed with the server never wrote a terminal event and replays as
  `running` forever, so honouring it there re-breaks the c87ab0ad incident.
- **It never throws.** It runs from the observer all turns pass through, so an
  escape would break the terminal path of turns that have no loop at all.

`cancelled` is deliberately excluded — a cancel is a human stop, and re-arming
would fight the user.

See `adr-20260814-armed-loop-wake-recovery` and
`adr-20260830-loop-runtime-wake-rearm`.

## A disarm is visible and undoable

Any user `chat.send` disarms an armed loop as a takeover
(`claude-send-command.ts`), since an armed loop blocks Edit/Write/Task at spawn.

- **`compactLoopWakeEvents` retains the last `loop_armed` + `loop_disarmed`
  PAIR** as a tombstone. `loop_armed` is the sole carrier of `subagentId`, the
  rendered prompt, `verifyCommand`, `workdirAbs` and `parallelism`; dropping
  it left nothing to re-arm from. (Old tombstones may still carry a
  `trackingFileRel`; it is read by nothing and no longer written.)
  **Both halves or neither** — keeping the arm alone replays through
  `deriveLoopState` as a still-ARMED loop, silently re-arming a loop the user
  stopped (pinned by "deriveLoopState returns null after disarmed-loop
  compaction").
- **`deriveLastLoopSpec` is a SECOND projection, deliberately.**
  `deriveLoopState` answers "is a loop running right now" and must keep
  returning null after a disarm; `deriveLastLoopSpec` answers "what loop did
  this chat last run" and survives it. Do not merge them.
- **`loop_disarmed` is a transcript entry**, rendered by `LoopDisarmedMessage`
  with the worktree it recorded (and, for loops armed before the native task
  list, the old tracking file's name). Written for `goal_met`, `user_send` and
  `repeated_failures`; skipped for `chat_deleted` (no transcript left to read
  it in). The append is wrapped — the durable disarm already landed, so losing
  the card costs visibility while throwing would fail the user's send.
- **`resume_loop`** re-arms from the tombstone WITHOUT re-validating: the spec
  already passed `setup_loop`'s gates, and re-running them would refuse a loop
  whose oracle now passes — the very state a resume is for. Depth-0 only, like
  `setup_loop`. `consecutiveFailures` resets, matching `deriveLoopState`.
- **`rateLimit` is NOT gated on `loopState`.** A loop parked on a usage limit is
  exactly when a user types "resume" — and that send nulled `loopState`, which
  nulled `rateLimit`, which un-rendered the "Resume now" button. The attempt to
  resume destroyed the resume affordance.

See `adr-20260830-loop-disarm-visible-resumable`.

## The un-armed delivery prompt

When no loop is armed, `deliverSubagentToMain` does NOT clear main
(`adr-20261008-unarmed-delivery-keeps-context`): the session token and warm
session survive, so a chat that is not running a loop keeps its conversation
across a background run. It builds main a short prompt — the notification, a
blank line, then the plan sentence (if any) and "Then decide the next action." — that never says the context was cleared
and names what the last loop left behind, for the case where the next turn is
a fresh spawn anyway (restart, idle reap). A delivery after `stop_loop` resumes
the last orchestrator session, because `stopLoop` never clears; a user message
after a disarm already behaves that way. The chat's native task list survives a
disarm, so `describeLastPlan(deriveLastLoopSpec(...))` points at `TaskList` for
every disarmed loop, and a post-loop review reads exactly what was completed and
what was left. The run's
`<result>` rides the notification regardless.
