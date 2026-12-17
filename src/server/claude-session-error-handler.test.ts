
import { describe, test, expect } from "vite-plus/test"
import { AUTO_CONTINUE_EVENT_VERSION } from "#server/auto-continue/events.ts"
import {
  acquireRotationSlot,
  handleLimitDetection,
  handleLimitDetectionWithoutPool,
  handleAuthFailure,
  TOKEN_ROTATION_DEDUPE_WINDOW_MS,
  TOKEN_ROTATION_HERD_STAGGER_MS,
  TOKEN_ROTATION_SCHEDULE_DELAY_MS,
  type SessionErrorHandlerDeps,
  type TokenRotationDedupeEntry,
} from "#server/claude-session-error-handler.ts"
import { ClaudeSessionState } from "#server/claude-session-state.ts"
import type { ActiveTurn } from "#server/claude-session-state.ts"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"
import type { LimitDetection } from "#server/auto-continue/limit-detector.ts"
import type { AuthErrorDetection } from "#server/auto-continue/auth-error-detector.ts"


function makeHandle() {
  return {
    provider: "claude" as const,
    stream: (async function* () {})() as AsyncIterable<never>,
    interrupt: async () => {},
    close: () => {},
    closed: Promise.resolve(),
    sendPrompt: async () => {},
    setModel: async () => {},
    setPermissionMode: async () => {},
    pushChannelPrompt: async () => {},
  }
}

function makeSession(overrides: Partial<ConstructorParameters<typeof ClaudeSessionState>[0]> = {}): ClaudeSessionState {
  return new ClaudeSessionState({
    id: "sess-1",
    chatId: "chat-1",
    session: makeHandle(),
    localPath: "/tmp/project",
    additionalDirectories: [],
    model: "claude-opus-4",
    planMode: false,
    sessionToken: null,
    accountInfoLoaded: false,
    nextPromptSeq: 1,
    pendingPromptSeqs: [],
    activeTokenId: null,
    oauthKeyMasked: null,
    oauthLabel: null,
    endpointKeyMasked: null,
    endpointModel: null,
    lastUsedAt: Date.now(),
    backgroundTasks: new Map(),
    selfWakeActive: false,
    recentToolDescriptions: new Map(),
    backgroundLaunchToolIds: new Set<string>(),
    backgroundTaskDeadlineAt: 0,
    backgroundTaskWakeCount: 0,
    backgroundTasksLevelSourced: false,
    loopArmedAtSpawn: false,
    cancelledResultPending: 0,
    suppressSessionTokenPersist: false,
    backgroundTaskWakeSuppressed: false,
    ...overrides,
  })
}

function makeActiveTurn(chatId = "chat-1"): ActiveTurn {
  return {
    chatId,
    provider: "claude",
    turn: null as never,
    startedAt: Date.now(),
    model: "claude-opus-4",
    planMode: false,
    status: "running",
    postToolFollowUp: null,
    hasFinalResult: false,
    cancelRequested: false,
    cancelRecorded: false,
    waitStartedAt: null,
    userMessageId: null,
  }
}

function makeLimitDetection(resetAt = Date.now() + 60_000): LimitDetection {
  return { chatId: "chat-1", resetAt, tz: "system", raw: {} }
}

function makeLoopArmed(chatId: string, prompt: string): ChatAutomationEvent {
  return {
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "loop_armed",
    timestamp: Date.now(),
    chatId,
    scheduleId: "loop-arm-1",
    subagentId: "sub-1",
    prompt,
  }
}

function makeDeps(overrides: Partial<SessionErrorHandlerDeps> = {}): SessionErrorHandlerDeps {
  const emittedEvents: ChatAutomationEvent[] = []
  const appendedMessages: Array<{ chatId: string; entry: unknown }> = []
  const closedSessions: string[] = []

  return {
    tokenRotationDedupe: new Map<string, TokenRotationDedupeEntry>(),
    claudeSessions: new Map(),
    activeTurns: new Map(),
    oauthPool: null,
    store: {
      getAutoContinueEvents: () => [],
      appendAutoContinueEvent: async (ev) => { emittedEvents.push(ev) },
      recordTurnFailed: async () => {},
      appendMessage: async (chatId, entry) => { appendedMessages.push({ chatId, entry }) },
    },
    resolveAutoResumeFor: () => false,
    emitAutoContinueEvent: async (ev) => { emittedEvents.push(ev) },
    closeClaudeSession: (chatId) => { closedSessions.push(chatId) },
    ...overrides,
  }
}


describe("acquireRotationSlot", () => {
  test("null tokenId → always returns isFirst:true and 0 delay", () => {
    const deps = makeDeps()
    const result = acquireRotationSlot(deps, null)
    expect(result).toEqual({ extraDelayMs: 0, isFirst: true })
  })

  test("first call for a tokenId → isFirst:true, 0 delay, creates dedupe entry", () => {
    const deps = makeDeps()
    const result = acquireRotationSlot(deps, "tok-1")
    expect(result).toEqual({ extraDelayMs: 0, isFirst: true })
    expect(deps.tokenRotationDedupe.has("tok-1")).toBe(true)
  })

  test("second call within window → isFirst:false, extra delay = 1 × HERD_STAGGER", () => {
    const deps = makeDeps()
    acquireRotationSlot(deps, "tok-1")
    const result = acquireRotationSlot(deps, "tok-1")
    expect(result.isFirst).toBe(false)
    expect(result.extraDelayMs).toBe(TOKEN_ROTATION_HERD_STAGGER_MS)
  })

  test("third call within window → extra delay = 2 × HERD_STAGGER", () => {
    const deps = makeDeps()
    acquireRotationSlot(deps, "tok-1")
    acquireRotationSlot(deps, "tok-1")
    const result = acquireRotationSlot(deps, "tok-1")
    expect(result.extraDelayMs).toBe(2 * TOKEN_ROTATION_HERD_STAGGER_MS)
  })

  test("call after dedupe window expires → treated as first again", () => {
    const deps = makeDeps()
    deps.tokenRotationDedupe.set("tok-1", {
      firstSeenAt: Date.now() - TOKEN_ROTATION_DEDUPE_WINDOW_MS - 100,
      staggerCount: 5,
    })
    const result = acquireRotationSlot(deps, "tok-1")
    expect(result).toEqual({ extraDelayMs: 0, isFirst: true })
  })

  test("different token IDs are tracked independently", () => {
    const deps = makeDeps()
    acquireRotationSlot(deps, "tok-A")
    const result = acquireRotationSlot(deps, "tok-B")
    expect(result).toEqual({ extraDelayMs: 0, isFirst: true })
  })
})


describe("handleLimitDetectionWithoutPool", () => {
  const detectedAt = 1_800_000_000_000
  const resetAt = detectedAt + 3_600_000

  function claudePoolWithActiveToken(markedLimited: string[]) {
    return {
      markLimited: (id: string) => { markedLimited.push(id) },
      markError: () => {},
      pickActive: () => ({ id: "tok-claude" } as never),
      earliestUnlimit: () => detectedAt + 1_000,
    }
  }

  test("schedules at the provider's reset and never rotates, even with a Claude pool token active", async () => {
    const markedLimited: string[] = []
    const closedSessions: string[] = []
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      now: () => detectedAt,
      oauthPool: claudePoolWithActiveToken(markedLimited),
      resolveAutoResumeFor: () => true,
      closeClaudeSession: (chatId) => { closedSessions.push(chatId) },
      emitAutoContinueEvent: async (ev) => { emitted.push(ev) },
    })

    const result = await handleLimitDetectionWithoutPool(deps, "chat-1", makeLimitDetection(resetAt))

    expect(result).toBe(true)
    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toMatchObject({ kind: "auto_continue_accepted", source: "auto_setting", scheduledAt: resetAt, resetAt })
    expect(markedLimited).toEqual([])
    expect(closedSessions).toEqual([])
  })

  test("proposes a resume at the provider's reset and shows the prompt when auto-resume is off", async () => {
    const appended: Array<{ chatId: string; entry: unknown }> = []
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      now: () => detectedAt,
      oauthPool: claudePoolWithActiveToken([]),
      emitAutoContinueEvent: async (ev) => { emitted.push(ev) },
      store: {
        getAutoContinueEvents: () => [],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async (chatId, entry) => { appended.push({ chatId, entry }) },
      },
    })

    await handleLimitDetectionWithoutPool(deps, "chat-1", makeLimitDetection(resetAt))

    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toMatchObject({ kind: "auto_continue_proposed", resetAt })
    expect(appended).toEqual([{ chatId: "chat-1", entry: expect.objectContaining({ kind: "auto_continue_prompt", scheduleId: emitted[0]?.scheduleId }) }])
  })

  test("carries an armed loop's prompt into the accepted resume", async () => {
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      now: () => detectedAt,
      emitAutoContinueEvent: async (ev) => { emitted.push(ev) },
      store: {
        getAutoContinueEvents: () => [makeLoopArmed("chat-1", "keep going")],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async () => {},
      },
    })

    await handleLimitDetectionWithoutPool(deps, "chat-1", makeLimitDetection(resetAt))

    expect(emitted[0]).toMatchObject({ kind: "auto_continue_accepted", scheduledAt: resetAt, prompt: "keep going" })
  })

  test("adds nothing when a schedule is already live", async () => {
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      emitAutoContinueEvent: async (ev) => { emitted.push(ev) },
      store: {
        getAutoContinueEvents: () => [{
          v: AUTO_CONTINUE_EVENT_VERSION,
          kind: "auto_continue_accepted",
          chatId: "chat-1",
          scheduleId: "sched-1",
          timestamp: detectedAt,
          scheduledAt: resetAt,
          tz: "system",
          source: "auto_setting",
          resetAt,
          detectedAt,
        }],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async () => {},
      },
    })

    const result = await handleLimitDetectionWithoutPool(deps, "chat-1", makeLimitDetection(resetAt))

    expect(result).toBe(true)
    expect(emitted).toEqual([])
  })
})


describe("handleLimitDetection", () => {
  test("returns true early when a live schedule already exists (deduplication guard)", async () => {
    const deps = makeDeps({
      store: {
        getAutoContinueEvents: () => [{
          v: AUTO_CONTINUE_EVENT_VERSION,
          kind: "auto_continue_accepted",
          chatId: "chat-1",
          scheduleId: "sched-1",
          timestamp: Date.now(),
          scheduledAt: Date.now() + 60_000,
          tz: "system",
          source: "auto_setting",
          resetAt: Date.now() + 60_000,
          detectedAt: Date.now(),
        }],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async () => {},
      },
    })
    const emitted: ChatAutomationEvent[] = []
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    const result = await handleLimitDetection(deps, "chat-1", makeLimitDetection())
    expect(result).toBe(true)
    expect(emitted.length).toBe(0)
  })

  test("emits auto_continue_proposed when no pool and no auto-resume", async () => {
    const deps = makeDeps({ oauthPool: null, resolveAutoResumeFor: () => false })
    const emitted: ChatAutomationEvent[] = []
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    const result = await handleLimitDetection(deps, "chat-1", makeLimitDetection())
    expect(result).toBe(true)
    expect(emitted[0]?.kind).toBe("auto_continue_proposed")
  })

  test("emits auto_continue_accepted with source auto_setting when auto-resume is on", async () => {
    const deps = makeDeps({ oauthPool: null, resolveAutoResumeFor: () => true })
    const emitted: ChatAutomationEvent[] = []
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    const result = await handleLimitDetection(deps, "chat-1", makeLimitDetection())
    expect(result).toBe(true)
    const ev = emitted[0]
    expect(ev?.kind).toBe("auto_continue_accepted")
    if (ev?.kind === "auto_continue_accepted") {
      expect(ev.source).toBe("auto_setting")
    }
  })

  test("emits auto_continue_accepted with source token_rotation and closes session when pool can rotate", async () => {
    const session = makeSession({ chatId: "chat-1", activeTokenId: "tok-old" })
    const closedSessions: string[] = []
    const emitted: ChatAutomationEvent[] = []
    const turnsFailed: string[] = []
    const detectedAt = 1_800_000_000_000

    const deps = makeDeps({
      now: () => detectedAt,
      oauthPool: {
        markLimited: () => {},
        markError: () => {},
        pickActive: () => ({ id: "tok-new" } as never),
        earliestUnlimit: () => null,
      },
      claudeSessions: new Map([["chat-1", session]]),
      activeTurns: new Map(),
      closeClaudeSession: (chatId) => { closedSessions.push(chatId) },
      store: {
        getAutoContinueEvents: () => [],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async (chatId) => { turnsFailed.push(chatId) },
        appendMessage: async () => {},
      },
    })
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    const result = await handleLimitDetection(deps, "chat-1", makeLimitDetection())
    expect(result).toBe(true)
    expect(emitted[0]?.kind).toBe("auto_continue_accepted")
    if (emitted[0]?.kind === "auto_continue_accepted") {
      expect(emitted[0].source).toBe("token_rotation")
      expect(emitted[0].scheduledAt).toBe(detectedAt + TOKEN_ROTATION_SCHEDULE_DELAY_MS)
    }
    expect(closedSessions).toContain("chat-1")
    expect(turnsFailed).toHaveLength(0)
  })

  test("records turn failed and removes active turn when active turn exists", async () => {
    const session = makeSession({ chatId: "chat-1", activeTokenId: "tok-old" })
    const activeTurns = new Map([["chat-1", makeActiveTurn()]])
    const turnsFailed: string[] = []

    const deps = makeDeps({
      oauthPool: {
        markLimited: () => {},
        markError: () => {},
        pickActive: () => ({ id: "tok-new" } as never),
        earliestUnlimit: () => null,
      },
      claudeSessions: new Map([["chat-1", session]]),
      activeTurns,
      closeClaudeSession: () => {},
      store: {
        getAutoContinueEvents: () => [],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async (chatId) => { turnsFailed.push(chatId) },
        appendMessage: async () => {},
      },
    })
    deps.emitAutoContinueEvent = async () => {}

    await handleLimitDetection(deps, "chat-1", makeLimitDetection())
    expect(turnsFailed).toContain("chat-1")
    expect(activeTurns.has("chat-1")).toBe(false)
  })

  test("appends auto_continue_prompt transcript entry when not rotating", async () => {
    const appendedMessages: Array<{ chatId: string; entry: { kind: string } }> = []
    const deps = makeDeps({
      oauthPool: null,
      resolveAutoResumeFor: () => false,
      store: {
        getAutoContinueEvents: () => [],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async (chatId, entry) => {
          appendedMessages.push({ chatId, entry: entry as { kind: string } })
        },
      },
    })
    deps.emitAutoContinueEvent = async () => {}

    await handleLimitDetection(deps, "chat-1", makeLimitDetection())
    expect(appendedMessages.some(m => m.chatId === "chat-1" && m.entry.kind === "auto_continue_prompt")).toBe(true)
  })

  test("armed loop + no rotation + autoResume off → accepted at waitUntil with the loop prompt", async () => {
    const resetAt = Date.now() + 120_000
    const deps = makeDeps({
      oauthPool: null,
      resolveAutoResumeFor: () => false,
      store: {
        getAutoContinueEvents: () => [makeLoopArmed("chat-1", "LOOP DISCIPLINE PROMPT")],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async () => {},
      },
    })
    const emitted: ChatAutomationEvent[] = []
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    const result = await handleLimitDetection(deps, "chat-1", makeLimitDetection(resetAt))
    expect(result).toBe(true)
    const ev = emitted[0]
    expect(ev?.kind).toBe("auto_continue_accepted")
    if (ev?.kind === "auto_continue_accepted") {
      expect(ev.source).toBe("auto_setting")
      expect(ev.scheduledAt).toBe(resetAt)
      expect(ev.prompt).toBe("LOOP DISCIPLINE PROMPT")
    }
  })

  test("unarmed + no rotation + autoResume off → still proposed (regression guard)", async () => {
    const deps = makeDeps({ oauthPool: null, resolveAutoResumeFor: () => false })
    const emitted: ChatAutomationEvent[] = []
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    await handleLimitDetection(deps, "chat-1", makeLimitDetection())
    expect(emitted[0]?.kind).toBe("auto_continue_proposed")
  })

  test("armed loop + rotation available → rotation branch unchanged, no prompt attached", async () => {
    const session = makeSession({ chatId: "chat-1", activeTokenId: "tok-old" })
    const deps = makeDeps({
      oauthPool: {
        markLimited: () => {},
        markError: () => {},
        pickActive: () => ({ id: "tok-new" } as never),
        earliestUnlimit: () => null,
      },
      claudeSessions: new Map([["chat-1", session]]),
      resolveAutoResumeFor: () => false,
      store: {
        getAutoContinueEvents: () => [makeLoopArmed("chat-1", "LOOP DISCIPLINE PROMPT")],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async () => {},
      },
    })
    const emitted: ChatAutomationEvent[] = []
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    await handleLimitDetection(deps, "chat-1", makeLimitDetection())
    const ev = emitted[0]
    expect(ev?.kind).toBe("auto_continue_accepted")
    if (ev?.kind === "auto_continue_accepted") {
      expect(ev.source).toBe("token_rotation")
      expect(ev.prompt).toBeUndefined()
    }
  })

  test("armed loop + autoResume on → accepted carries the loop prompt", async () => {
    const deps = makeDeps({
      oauthPool: null,
      resolveAutoResumeFor: () => true,
      store: {
        getAutoContinueEvents: () => [makeLoopArmed("chat-1", "LOOP DISCIPLINE PROMPT")],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async () => {},
      },
    })
    const emitted: ChatAutomationEvent[] = []
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    await handleLimitDetection(deps, "chat-1", makeLimitDetection())
    const ev = emitted[0]
    expect(ev?.kind).toBe("auto_continue_accepted")
    if (ev?.kind === "auto_continue_accepted") {
      expect(ev.prompt).toBe("LOOP DISCIPLINE PROMPT")
    }
  })
})


describe("handleAuthFailure", () => {
  const fakeDetection: AuthErrorDetection = { chatId: "chat-1", reason: "401 Unauthorized", raw: {} }

  test("returns true early when a live schedule already exists", async () => {
    const session = makeSession({ chatId: "chat-1" })
    const deps = makeDeps({
      store: {
        getAutoContinueEvents: () => [{
          v: AUTO_CONTINUE_EVENT_VERSION,
          kind: "auto_continue_accepted",
          chatId: "chat-1",
          scheduleId: "sched-1",
          timestamp: Date.now(),
          scheduledAt: Date.now() + 60_000,
          tz: "system",
          source: "auto_setting",
          resetAt: Date.now() + 60_000,
          detectedAt: Date.now(),
        }],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async () => {},
      },
    })
    const emitted: ChatAutomationEvent[] = []
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    const result = await handleAuthFailure(deps, session, fakeDetection)
    expect(result).toBe(true)
    expect(emitted.length).toBe(0)
  })

  test("emits auto_continue_proposed when pool cannot rotate", async () => {
    const session = makeSession({ chatId: "chat-1", activeTokenId: "tok-dead" })
    const emitted: ChatAutomationEvent[] = []
    const deps = makeDeps({
      oauthPool: {
        markLimited: () => {},
        markError: () => {},
        pickActive: () => ({ id: "tok-dead" } as never),
        earliestUnlimit: () => null,
      },
    })
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    const result = await handleAuthFailure(deps, session, fakeDetection)
    expect(result).toBe(true)
    expect(emitted[0]?.kind).toBe("auto_continue_proposed")
  })

  test("emits auto_continue_accepted with token_rotation and closes session when pool can rotate", async () => {
    const session = makeSession({ chatId: "chat-1", activeTokenId: "tok-dead" })
    const closedSessions: string[] = []
    const emitted: ChatAutomationEvent[] = []

    const deps = makeDeps({
      oauthPool: {
        markLimited: () => {},
        markError: () => {},
        pickActive: () => ({ id: "tok-new" } as never),
        earliestUnlimit: () => null,
      },
      closeClaudeSession: (chatId) => { closedSessions.push(chatId) },
      activeTurns: new Map(),
    })
    deps.emitAutoContinueEvent = async (ev) => { emitted.push(ev) }

    const result = await handleAuthFailure(deps, session, fakeDetection)
    expect(result).toBe(true)
    const ev = emitted[0]
    expect(ev?.kind).toBe("auto_continue_accepted")
    if (ev?.kind === "auto_continue_accepted") {
      expect(ev.source).toBe("token_rotation")
      expect(ev.tz).toBe("system")
    }
    expect(closedSessions).toContain("chat-1")
  })

  test("records turn failed when active turn exists at time of auth failure", async () => {
    const session = makeSession({ chatId: "chat-1", activeTokenId: "tok-dead" })
    const activeTurns = new Map([["chat-1", makeActiveTurn()]])
    const turnsFailed: string[] = []

    const deps = makeDeps({
      oauthPool: {
        markLimited: () => {},
        markError: () => {},
        pickActive: () => ({ id: "tok-new" } as never),
        earliestUnlimit: () => null,
      },
      activeTurns,
      closeClaudeSession: () => {},
      store: {
        getAutoContinueEvents: () => [],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async (chatId) => { turnsFailed.push(chatId) },
        appendMessage: async () => {},
      },
    })
    deps.emitAutoContinueEvent = async () => {}

    await handleAuthFailure(deps, session, fakeDetection)
    expect(turnsFailed).toContain("chat-1")
    expect(activeTurns.has("chat-1")).toBe(false)
  })

  test("appends auto_continue_prompt transcript entry when not rotating", async () => {
    const session = makeSession({ chatId: "chat-1", activeTokenId: "tok-dead" })
    const appendedMessages: Array<{ chatId: string; entry: { kind: string } }> = []

    const deps = makeDeps({
      oauthPool: {
        markLimited: () => {},
        markError: () => {},
        pickActive: () => ({ id: "tok-dead" } as never),
        earliestUnlimit: () => null,
      },
      store: {
        getAutoContinueEvents: () => [],
        appendAutoContinueEvent: async () => {},
        recordTurnFailed: async () => {},
        appendMessage: async (chatId, entry) => {
          appendedMessages.push({ chatId, entry: entry as { kind: string } })
        },
      },
    })
    deps.emitAutoContinueEvent = async () => {}

    await handleAuthFailure(deps, session, fakeDetection)
    expect(appendedMessages.some(m => m.entry.kind === "auto_continue_prompt")).toBe(true)
  })

  test("markError is called only for the first detector in the herd window", async () => {
    const session = makeSession({ chatId: "chat-1", activeTokenId: "tok-dead" })
    const markErrorCalls: string[] = []
    const deps = makeDeps({
      oauthPool: {
        markLimited: () => {},
        markError: (id) => { markErrorCalls.push(id) },
        pickActive: () => null,
        earliestUnlimit: () => null,
      },
    })
    deps.emitAutoContinueEvent = async () => {}

    await handleAuthFailure(deps, session, fakeDetection)
    await handleAuthFailure(deps, session, fakeDetection)
    expect(markErrorCalls).toHaveLength(1)
  })
})
