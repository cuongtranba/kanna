
import { describe, test, expect } from "vite-plus/test"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"
import { AUTO_CONTINUE_EVENT_VERSION } from "#server/auto-continue/events.ts"
import type { ClaudeSessionState } from "#server/claude-session-state.ts"
import type { BackgroundRunOutcome } from "#server/subagent-orchestrator.ts"
import {
  isLoopArmed,
  listLiveSchedules,
  clearClaudeSessionContext,
  deliverSubagentToMain,
  setupLoop,
  stopLoop,
} from "#server/claude-loop-commands.ts"

import { makeDeps, makeStore } from "#server/test-helpers/loop-command-fakes.ts"
import { deriveChatTasks } from "#shared/chat-tasks/read-model.ts"
import { FULL_ACCESS_HARNESS } from "#shared/harness-profile.ts"
import { claudeTaskListId, type NativeTaskEvent, type NativeTaskPatch } from "#shared/chat-tasks/types.ts"

describe("module surface", () => {
  test("exports only the loop + delivery handlers", async () => {
    const mod = await import("#server/claude-loop-commands.ts")
    expect(Object.keys(mod).sort()).toEqual([
      "MAX_CONSECUTIVE_LOOP_FAILURES",
      "clearClaudeSessionContext",
      "deliverSubagentToMain",
      "disarmFailingLoop",
      "disarmLoopIfOverBudget",
      "enqueueSystemWake",
      "isLoopArmed",
      "listLiveSchedules",
      "loopTimeNotice",
      "setupLoop",
      "stopLoop",
      "toArmedLoopInfo",
    ])
  })
})

describe("isLoopArmed", () => {
  test("returns null when no events", () => {
    const deps = makeDeps()
    expect(isLoopArmed(deps, "chat-1")).toBeNull()
  })

  test("returns LoopState when loop_armed event is present", () => {
    const deps = makeDeps()
    const armEvent: ChatAutomationEvent = {
      v: AUTO_CONTINUE_EVENT_VERSION,
      kind: "loop_armed",
      timestamp: Date.now(),
      chatId: "chat-1",
      scheduleId: "sched-1",
      subagentId: "agent-1",
      prompt: "Read PROGRESS.md",
    }
    deps.store.getAutoContinueEvents = () => [armEvent]
    const result = isLoopArmed(deps, "chat-1")
    expect(result).not.toBeNull()
    expect(result?.prompt).toBe("Read PROGRESS.md")
  })

  test("returns null after loop_disarmed event", () => {
    const deps = makeDeps()
    const now = Date.now()
    const events: ChatAutomationEvent[] = [
      {
        v: AUTO_CONTINUE_EVENT_VERSION,
        kind: "loop_armed",
        timestamp: now,
        chatId: "chat-1",
        scheduleId: "sched-1",
        subagentId: "agent-1",
        prompt: "Read PROGRESS.md",
      },
      {
        v: AUTO_CONTINUE_EVENT_VERSION,
        kind: "loop_disarmed",
        timestamp: now + 1,
        chatId: "chat-1",
        scheduleId: "sched-2",
        reason: "goal_met",
      },
    ]
    deps.store.getAutoContinueEvents = () => events
    expect(isLoopArmed(deps, "chat-1")).toBeNull()
  })
})


describe("listLiveSchedules", () => {
  test("returns empty array when no events", () => {
    const deps = makeDeps()
    expect(listLiveSchedules(deps, "chat-1")).toEqual([])
  })

  test("returns scheduleIds for proposed/scheduled events", () => {
    const deps = makeDeps()
    const now = Date.now() + 10_000
    const events: ChatAutomationEvent[] = [
      {
        v: AUTO_CONTINUE_EVENT_VERSION,
        kind: "auto_continue_accepted",
        timestamp: Date.now(),
        chatId: "chat-1",
        scheduleId: "sched-a",
        scheduledAt: now,
        tz: "system",
        source: "auto_setting",
        resetAt: now,
        detectedAt: Date.now(),
      },
    ]
    deps.store.getAutoContinueEvents = () => events
    const schedules = listLiveSchedules(deps, "chat-1")
    expect(schedules).toContain("sched-a")
  })
})


describe("clearClaudeSessionContext", () => {
  test("sets session token to null", async () => {
    const store = makeStore()
    const deps = makeDeps({ store })
    await clearClaudeSessionContext(deps, "chat-1")
    expect(store.sessionTokensSet.some((e) => e.chatId === "chat-1" && e.token === null)).toBe(true)
  })

  test("sets suppressSessionTokenPersist on live session when no active turn", async () => {
    const store = makeStore()
    const fakeSession = {
      chatId: "chat-1",
      suppressSessionTokenPersist: false,
      pendingPromptSeqs: [],
      selfWakeActive: false,
      backgroundTasks: new Map(),
      backgroundTasksLevelSourced: false,
      backgroundTaskDeadlineAt: 0,
      isHoldingWork: () => false,
    } as unknown as ClaudeSessionState
    const claudeSessions = new Map<string, ClaudeSessionState>([["chat-1", fakeSession]])
    const activeTurns = new Map<string, unknown>()

    let closed = false
    const deps = makeDeps({
      store,
      claudeSessions,
      activeTurns,
      closeClaudeSession: () => {
        closed = true
      },
    })
    await clearClaudeSessionContext(deps, "chat-1")
    expect(fakeSession.suppressSessionTokenPersist).toBe(true)
    expect(closed).toBe(true)
  })

  test("does not close session when active turn exists", async () => {
    const store = makeStore()
    const fakeSession = {
      chatId: "chat-1",
      suppressSessionTokenPersist: false,
      pendingPromptSeqs: [],
      selfWakeActive: false,
      backgroundTasks: new Map(),
      backgroundTasksLevelSourced: false,
      backgroundTaskDeadlineAt: 0,
      isHoldingWork: () => false,
    } as unknown as ClaudeSessionState
    const claudeSessions = new Map<string, ClaudeSessionState>([["chat-1", fakeSession]])
    const activeTurns = new Map<string, unknown>([["chat-1", {}]])

    let closed = false
    const deps = makeDeps({
      store,
      claudeSessions,
      activeTurns,
      closeClaudeSession: () => {
        closed = true
      },
    })
    await clearClaudeSessionContext(deps, "chat-1")
    expect(fakeSession.suppressSessionTokenPersist).toBe(true)
    expect(closed).toBe(false)
  })
})


describe("setupLoop — arms in the chat's own tree", () => {
  const validInput = {
    goal: "eslint --max-warnings=0 passes",
    verifyCommand: "bun run lint",
    subagentId: "sub-1",
  }

  function depsForChat(chat: { id: string; projectId: string; stackBindings?: unknown }) {
    const store = makeStore()
    store.chats.set(chat.id, chat as never)
    const verifyCalls: { cwd: string }[] = []
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      store,
      getSubagents: () => [{ id: "sub-1", name: "Worker", triggerMode: "auto", provider: "claude" } as never],
      emitAutoContinueEvent: async (event) => {
        emitted.push(event)
        store.events.push(event)
      },
      runVerifyCommand: async (args) => {
        verifyCalls.push({ cwd: args.cwd })
        return { exitCode: 1, output: "not done", timedOut: false, durationMs: 1 }
      },
    })
    return { deps, store, emitted, verifyCalls }
  }

  const worktreeChat = {
    id: "chat-1",
    projectId: "proj-1",
    stackBindings: [
      { projectId: "proj-1", worktreePath: "/repo/.worktrees/feat", role: "primary" },
    ],
  }

  test("a chat bound to a worktree arms there, not in the project checkout", async () => {
    const { deps, emitted, verifyCalls } = depsForChat(worktreeChat)
    const result = await setupLoop(deps, { chatId: "chat-1", input: validInput })

    expect(result.ok).toBe(true)
    const armed = emitted.find((e) => e.kind === "loop_armed")
    expect(armed).toBeDefined()
    expect((armed as { workdirAbs?: string }).workdirAbs).toBe("/repo/.worktrees/feat")
    expect(verifyCalls).toEqual([{ cwd: "/repo/.worktrees/feat" }])
  })

  test("the chunk hint becomes a native TaskCreate step in the first loop turn, not a Kanna-written task", async () => {
    const { deps, emitted } = depsForChat(worktreeChat)
    await setupLoop(deps, {
      chatId: "chat-1",
      input: { ...validInput, chunkHint: "start with src/client" },
    })
    const firstTurn = emitted.find((e) => e.kind === "auto_continue_accepted")
    if (firstTurn?.kind !== "auto_continue_accepted") throw new Error("expected the first loop turn")
    expect(firstTurn.prompt).toContain('shows no task with the subject "start with src/client"')
    expect(firstTurn.prompt).toContain('TaskCreate({ subject: "start with src/client"')
  })

  test("arming over unfinished native tasks from an earlier plan is refused unless forced", async () => {
    const { deps } = depsForChat(worktreeChat)
    deps.getChatTaskProjection = (chatId) => deriveChatTasks(chatId, [nativeCreated(chatId, "1", "Leftover step")])
    const refused = await setupLoop(deps, { chatId: "chat-1", input: validInput })
    const forced = await setupLoop(deps, { chatId: "chat-1", input: { ...validInput, force: true } })

    expect(refused.ok === false && refused.errors[0]).toContain("#1 Leftover step")
    expect(forced.ok).toBe(true)
  })

  test("a solo chat with no bindings is unchanged", async () => {
    const { deps, emitted, verifyCalls } = depsForChat({ id: "chat-1", projectId: "proj-1" })
    const result = await setupLoop(deps, { chatId: "chat-1", input: validInput })

    expect(result.ok).toBe(true)
    const armed = emitted.find((e) => e.kind === "loop_armed")
    expect((armed as { workdirAbs?: string }).workdirAbs).toBe("/repo")
    expect(verifyCalls).toEqual([{ cwd: "/repo" }])
  })

  test("an explicit workdir outside the repo is still refused", async () => {
    const { deps } = depsForChat(worktreeChat)
    deps.isWorktreeOfSameRepo = async () => false
    const result = await setupLoop(deps, {
      chatId: "chat-1",
      input: { ...validInput, workdir: "/somewhere/else" },
    })
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.errors[0]).toContain("not this project's checkout")
  })

  test("the chat's own cwd is trusted without a git round-trip", async () => {
    const { deps } = depsForChat(worktreeChat)
    const asked: { projectCwd: string; workdir: string }[] = []
    deps.isWorktreeOfSameRepo = async (projectCwd, workdir) => {
      asked.push({ projectCwd, workdir })
      return true
    }
    await setupLoop(deps, { chatId: "chat-1", input: validInput })
    expect(asked).toEqual([])
  })

  test("an explicit workdir is checked against the project checkout", async () => {
    const { deps } = depsForChat(worktreeChat)
    const asked: { projectCwd: string; workdir: string }[] = []
    deps.isWorktreeOfSameRepo = async (projectCwd, workdir) => {
      asked.push({ projectCwd, workdir })
      return true
    }
    await setupLoop(deps, {
      chatId: "chat-1",
      input: { ...validInput, workdir: "/repo/.worktrees/other" },
    })
    expect(asked).toEqual([{ projectCwd: "/repo", workdir: "/repo/.worktrees/other" }])
  })
})


describe("stopLoop", () => {
  test("is a no-op when loop is not armed", async () => {
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      emitAutoContinueEvent: async (event) => {
        emitted.push(event)
      },
    })
    await stopLoop(deps, "chat-1", "goal_met")
    expect(emitted).toHaveLength(0)
  })

  test("emits loop_disarmed when loop is armed", async () => {
    const emitted: ChatAutomationEvent[] = []
    const armEvent: ChatAutomationEvent = {
      v: AUTO_CONTINUE_EVENT_VERSION,
      kind: "loop_armed",
      timestamp: Date.now(),
      chatId: "chat-1",
      scheduleId: "sched-1",
      subagentId: "agent-1",
      prompt: "Read PROGRESS.md",
    }
    const deps = makeDeps({
      emitAutoContinueEvent: async (event) => {
        emitted.push(event)
      },
    })
    deps.store.getAutoContinueEvents = () => [armEvent]
    await stopLoop(deps, "chat-1", "goal_met")
    expect(emitted.some((e) => e.kind === "loop_disarmed")).toBe(true)
  })

  test("appends a visible card naming the plan and worktree", async () => {
    const store = makeStore()
    store.events.push(armedEvent())
    const deps = makeDeps({ store })
    await stopLoop(deps, "chat-1", "user_send")

    const card = store.messages.find((m) => m.entry.kind === "loop_disarmed")?.entry
    if (card?.kind !== "loop_disarmed") throw new Error("expected a loop_disarmed card")
    expect(card.reason).toBe("user_send")
    expect(card.resumable).toBe(true)
    expect(card.workdirAbs).toBe("/repo")
  })

  test("writes no card when there was no armed loop", async () => {
    const store = makeStore()
    const deps = makeDeps({ store })
    await stopLoop(deps, "chat-1", "user_send")
    expect(store.messages).toEqual([])
  })

  test("writes no card when the chat is being deleted", async () => {
    const store = makeStore()
    store.events.push(armedEvent())
    const deps = makeDeps({ store })
    await stopLoop(deps, "chat-1", "chat_deleted")
    expect(store.messages.some((m) => m.entry.kind === "loop_disarmed")).toBe(false)
  })
})

function armedEvent(): ChatAutomationEvent {
  return {
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "loop_armed",
    timestamp: 1,
    chatId: "chat-1",
    scheduleId: "la-1",
    subagentId: "sub-1",
    prompt: "ORCHESTRATOR loop prompt",
    verifyCommand: "sh verify.sh",
    workdirAbs: "/repo",
  }
}


function disarmedEvent(): ChatAutomationEvent {
  return {
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "loop_disarmed",
    timestamp: 2,
    chatId: "chat-1",
    scheduleId: "ld-1",
    reason: "user_send",
  }
}

function nativeCreated(chatId: string, nativeId: string, subject: string): NativeTaskEvent {
  return {
    v: 3, type: "native_task_created", timestamp: 1, chatId, listId: claudeTaskListId(chatId),
    sourceToolUseId: `create-${nativeId}`, runId: null, nativeId, subject,
  }
}

function nativeUpdated(chatId: string, nativeId: string, patch: NativeTaskPatch): NativeTaskEvent {
  return {
    v: 3, type: "native_task_updated", timestamp: 2, chatId, listId: claudeTaskListId(chatId),
    sourceToolUseId: `update-${nativeId}`, runId: null, nativeId, patch,
  }
}

describe("deliverSubagentToMain — naming the plan when no loop is armed", () => {
  async function deliver(events: ChatAutomationEvent[]) {
    const store = makeStore()
    store.events.push(...events)
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      store,
      emitAutoContinueEvent: async (e) => { emitted.push(e) },
    })
    const outcome: BackgroundRunOutcome = { status: "completed", runId: "run-1", text: "done", durationMs: 1_000 }
    await deliverSubagentToMain(deps, "chat-1", "run-1", outcome)
    const accepted = emitted.find((e) => e.kind === "auto_continue_accepted")
    if (accepted?.kind !== "auto_continue_accepted") throw new Error("expected accepted event")
    return accepted.prompt ?? ""
  }

  test("points a disarmed loop's plan at the native task list, not a tracking file", async () => {
    const prompt = await deliver([armedEvent(), disarmedEvent()])
    expect(prompt).toContain("TaskList")
    expect(prompt).not.toContain("mcp__kanna__task_list")
    expect(prompt).not.toContain("PROGRESS.md")
  })

  test("an armed wake shows which in-progress tasks' owner runs are still running, as a read-only view", async () => {
    const store = makeStore()
    store.events.push(armedEvent())
    store.getSubagentRuns = () => ({ "run-live": { status: "running" }, "run-dead": { status: "failed" } })
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      store,
      emitAutoContinueEvent: async (e) => { emitted.push(e) },
      getChatTaskProjection: (chatId) => deriveChatTasks(chatId, [
        nativeCreated(chatId, "1", "Live work"),
        nativeCreated(chatId, "2", "Dead work"),
        nativeUpdated(chatId, "1", { status: "in_progress", owner: "run-live" }),
        nativeUpdated(chatId, "2", { status: "in_progress", owner: "run-dead" }),
      ]),
    })
    await deliverSubagentToMain(deps, "chat-1", "run-dead", { status: "failed", runId: "run-dead", errorCode: "TIMEOUT", errorMessage: "slow", durationMs: 1_000 })
    const wake = emitted.find((e) => e.kind === "auto_continue_accepted")
    if (wake?.kind !== "auto_continue_accepted") throw new Error("expected a wake")
    expect(wake.prompt).toContain("read-only view")
    expect(wake.prompt).toContain("#1 Live work — owner run-live (running)")
    expect(wake.prompt).toContain("#2 Dead work — owner run-dead (finished)")
  })

  test("names no file at all when the chat never ran a loop", async () => {
    const prompt = await deliver([])
    expect(prompt).not.toContain("PROGRESS.md")
    expect(prompt).not.toContain("context has been cleared")
  })
})


describe("deliverSubagentToMain", () => {
  test("no-ops when chat not found", async () => {
    const store = makeStore()
    store.chats.clear()
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      store,
      emitAutoContinueEvent: async (event) => { emitted.push(event) },
    })
    const outcome: BackgroundRunOutcome = { status: "completed", runId: "run-1", text: "done", durationMs: 1_000 }
    await deliverSubagentToMain(deps, "unknown-chat", "run-1", outcome)
    expect(emitted).toHaveLength(0)
  })

  test("emits auto_continue_accepted on completed outcome", async () => {
    const emitted: ChatAutomationEvent[] = []
    const store = makeStore()
    const deps = makeDeps({
      store,
      emitAutoContinueEvent: async (event) => {
        emitted.push(event)
        store.events.push(event)
      },
    })
    const outcome: BackgroundRunOutcome = { status: "completed", runId: "run-1", text: "done", durationMs: 1_000 }
    await deliverSubagentToMain(deps, "chat-1", "run-1", outcome)
    expect(emitted.some((e) => e.kind === "auto_continue_accepted")).toBe(true)
  })
})


describe("a loop armed with a time budget", () => {
  const BUDGET_MINUTES = 30
  const MINUTE_MS = 60_000
  const ARMED_AT = 1_000_000

  async function armBudgetedLoop() {
    const store = makeStore()
    const emitted: ChatAutomationEvent[] = []
    let clock = ARMED_AT
    const deps = makeDeps({
      store,
      now: () => clock,
      getSubagents: () => [{ id: "sub-1", name: "Worker", triggerMode: "auto", provider: "claude" } as never],
      emitAutoContinueEvent: async (event) => {
        emitted.push(event)
        store.events.push(event)
      },
    })
    const armed = await setupLoop(deps, {
      chatId: "chat-1",
      input: { goal: "lint passes", verifyCommand: "bun run lint", subagentId: "sub-1", timeBudgetMinutes: BUDGET_MINUTES },
    })
    if (!armed.ok) throw new Error(armed.errors.join("; "))
    return { deps, emitted, advance: (minutes: number) => { clock += minutes * MINUTE_MS } }
  }

  const finishedWorker: BackgroundRunOutcome = { status: "completed", runId: "run-1", text: "done", durationMs: 1_000 }

  function wakePrompt(emitted: ChatAutomationEvent[]): string {
    const wake = emitted.filter((e) => e.kind === "auto_continue_accepted").at(-1)
    if (wake?.kind !== "auto_continue_accepted") throw new Error("expected a wake")
    return wake.prompt ?? ""
  }

  test("a loop that sets no budget takes the project's unattended budget, and one that sets its own keeps it", async () => {
    const armWith = async (timeBudgetMinutes: number | undefined) => {
      const store = makeStore({ projects: new Map([["proj-1", { id: "proj-1", localPath: "/repo", harness: { ...FULL_ACCESS_HARNESS, unattendedTimeBudgetMinutes: 15 } }]]) })
      const emitted: ChatAutomationEvent[] = []
      const deps = makeDeps({
        store,
        getSubagents: () => [{ id: "sub-1", name: "Worker", triggerMode: "auto", provider: "claude" } as never],
        emitAutoContinueEvent: async (event) => { emitted.push(event); store.events.push(event) },
      })
      await setupLoop(deps, { chatId: "chat-1", input: { goal: "lint passes", verifyCommand: "bun run lint", subagentId: "sub-1", timeBudgetMinutes } })
      return emitted.find((event) => event.kind === "loop_armed")
    }

    expect(await armWith(undefined)).toMatchObject({ timeBudgetMinutes: 15 })
    expect(await armWith(45)).toMatchObject({ timeBudgetMinutes: 45 })
  })

  test("each turn states the budget and the time elapsed since arming", async () => {
    const { deps, emitted, advance } = await armBudgetedLoop()
    advance(12)

    await deliverSubagentToMain(deps, "chat-1", "run-1", finishedWorker)

    expect(wakePrompt(emitted)).toContain("Time budget: 30m; 12m has passed since the loop was armed")
  })

  test("is disarmed by Kanna with a time-budget reason once the budget is spent", async () => {
    const { deps, emitted, advance } = await armBudgetedLoop()
    advance(BUDGET_MINUTES + 1)

    await deliverSubagentToMain(deps, "chat-1", "run-1", finishedWorker)

    expect(isLoopArmed(deps, "chat-1")).toBeNull()
    expect(emitted.find((e) => e.kind === "loop_disarmed")).toMatchObject({ reason: "time_budget" })
    expect(wakePrompt(emitted)).toContain("time budget of 30m is spent")
  })

  test("a loop without a budget is never disarmed for time", async () => {
    const store = makeStore()
    const emitted: ChatAutomationEvent[] = []
    let clock = ARMED_AT
    const deps = makeDeps({
      store,
      now: () => clock,
      emitAutoContinueEvent: async (event) => {
        emitted.push(event)
        store.events.push(event)
      },
    })
    store.events.push({ ...armedEvent(), timestamp: ARMED_AT })
    clock += 1_000 * MINUTE_MS

    await deliverSubagentToMain(deps, "chat-1", "run-1", finishedWorker)

    expect(isLoopArmed(deps, "chat-1")).not.toBeNull()
  })
})
