import { afterEach, describe, test, expect, vi } from "vite-plus/test"
import { runTurn, type RunTurnDeps } from "#server/claude-turn-runner.ts"
import type { ActiveTurn } from "#server/claude-session-state.ts"
import type { HarnessTurn, HarnessEvent } from "#server/harness-types.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import type { LiveBlock } from "#shared/live-block.ts"
import { normalizeToolCall } from "#shared/tools.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import { RATE_LIMIT_FAILURE_LABEL } from "#server/claude-turn-failure.ts"
import { TOOL_CALL_DURATION_MS } from "#server/observability.ts"
import { startMetricRecorder, type MetricRecorder } from "#server/test-helpers/metric-recorder.ts"


function makeFakeTurn(events: HarnessEvent[] = []): HarnessTurn {
  return {
    provider: "codex",
    stream: {
      async *[Symbol.asyncIterator]() {
        for (const event of events) {
          yield event
        }
      },
    },
    interrupt: async () => {},
    close: vi.fn(() => {}),
  }
}

function makeErrorTurn(error: Error): HarnessTurn {
  return {
    provider: "codex",
    stream: {
      [Symbol.asyncIterator]() {
        return {
          next(): Promise<IteratorResult<HarnessEvent>> {
            return Promise.reject(error)
          },
        }
      },
    },
    interrupt: async () => {},
    close: vi.fn(() => {}),
  }
}

function makeResultEntry(isError = false): TranscriptEntry {
  return {
    _id: "entry-1",
    createdAt: Date.now(),
    kind: "result",
    subtype: isError ? "error" : "success",
    isError,
    durationMs: 100,
    result: isError ? "Something went wrong" : "Done",
  } as TranscriptEntry
}

function makeActiveTurn(overrides: Partial<ActiveTurn> = {}, turn?: HarnessTurn): ActiveTurn {
  return {
    chatId: "chat-1",
    provider: "codex",
    turn: turn ?? makeFakeTurn(),
    startedAt: Date.now(),
    model: "gpt-4o",
    planMode: false,
    status: "running",
    postToolFollowUp: null,
    hasFinalResult: false,
    cancelRequested: false,
    cancelRecorded: false,
    waitStartedAt: null,
    userMessageId: null,
    ...overrides,
  }
}

function makeDeps(overrides: Partial<RunTurnDeps> = {}): RunTurnDeps {
  const activeTurns = new Map<string, ActiveTurn>()
  const drainingStreams = new Map<string, { turn: HarnessTurn }>()

  return {
    store: {
      setSessionTokenForProvider: vi.fn(async () => {}),
      getChat: vi.fn(() => null),
      setPendingForkSessionToken: vi.fn(async () => {}),
      appendMessage: vi.fn(async () => {}),
      recordTurnFailed: vi.fn(async () => {}),
      recordTurnFinished: vi.fn(async () => {}),
      recordTurnCancelled: vi.fn(async () => {}),
    } as unknown as RunTurnDeps["store"],
    activeTurns,
    drainingStreams,
    oauthPool: { release: vi.fn(() => {}) },
    handleLimitDetection: vi.fn(async () => false),
    emitStateChange: vi.fn(() => {}),
    clearDrainingStream: vi.fn(() => {}),
    startTurnForChat: vi.fn(async () => {}),
    maybeStartNextQueuedMessage: vi.fn(async () => {}),
    stopCodexSession: vi.fn(() => {}),
    ...overrides,
  }
}


describe("runTurn", () => {
  test("publishes a live block to the sink, clears it when an assistant_text entry lands, and clears it again when the stream ends early", async () => {
    const published: Array<LiveBlock | null> = []
    const turn = makeFakeTurn([
      { type: "live", block: { kind: "text", text: "Hel" } },
      { type: "transcript", entry: timestamped({ kind: "assistant_text", text: "Hello" }) },
      { type: "live", block: { kind: "text", text: "Bye" } },
    ])
    const active = makeActiveTurn({}, turn)
    const deps = makeDeps({ onLiveBlock: (_chatId, block) => { published.push(block) } })
    deps.activeTurns.set(active.chatId, active)

    await runTurn(deps, active)

    expect(published).toEqual([{ kind: "text", text: "Hel" }, null, { kind: "text", text: "Bye" }, null])
  })

  test("a live event carrying no block clears the published block", async () => {
    const published: Array<LiveBlock | null> = []
    const turn = makeFakeTurn([
      { type: "live", block: { kind: "tool_use", toolName: "Bash", inputChars: 0, subject: "PASS a" } },
      { type: "live", block: null },
    ])
    const active = makeActiveTurn({}, turn)
    const deps = makeDeps({ onLiveBlock: (_chatId, block) => { published.push(block) } })
    deps.activeTurns.set(active.chatId, active)

    await runTurn(deps, active)

    expect(published).toEqual([{ kind: "tool_use", toolName: "Bash", inputChars: 0, subject: "PASS a" }, null])
  })

  test("publishes no live block for a Codex compaction summary turn, whose text never lands as an entry", async () => {
    const published: Array<LiveBlock | null> = []
    const turn = makeFakeTurn([
      { type: "live", block: { kind: "text", text: "Summary" } },
      { type: "transcript", entry: timestamped({ kind: "assistant_text", text: "Summary" }) },
    ])
    const active = makeActiveTurn({ compactionTurn: "codex_summary" }, turn)
    const deps = makeDeps({ onLiveBlock: (_chatId, block) => { published.push(block) } })
    deps.activeTurns.set(active.chatId, active)

    await runTurn(deps, active)

    expect(published).toEqual([])
  })

  test("publishes no live block once another turn owns the chat", async () => {
    const published: Array<LiveBlock | null> = []
    const turn = makeFakeTurn([{ type: "live", block: { kind: "text", text: "stale" } }])
    const active = makeActiveTurn({}, turn)
    const deps = makeDeps({ onLiveBlock: (_chatId, block) => { published.push(block) } })
    deps.activeTurns.set(active.chatId, makeActiveTurn())

    await runTurn(deps, active)

    expect(published).toEqual([])
  })

  test("hands a finished Codex turn's text to the turn-end guard, so a broken generated view is caught", async () => {
    const text: TranscriptEntry = { _id: "t", createdAt: 0, kind: "assistant_text", text: "```kanna-ui\n{}\n```" }
    const turn = makeFakeTurn([{ type: "transcript", entry: text }, { type: "transcript", entry: makeResultEntry(false) }])
    const checked: Array<{ chatId: string; text: readonly string[] }> = []
    const deps = makeDeps({ turnEndGuard: { check: async (chatId, assistantText) => { checked.push({ chatId, text: assistantText }) } } })

    await runTurn(deps, makeActiveTurn({}, turn))

    expect(checked).toEqual([{ chatId: "chat-1", text: ["```kanna-ui\n{}\n```"] }])
  })

  test("calls recordTurnFinished on successful result entry", async () => {
    const turn = makeFakeTurn([{ type: "transcript", entry: makeResultEntry(false) }])
    const active = makeActiveTurn({}, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.store.recordTurnFinished).toHaveBeenCalledWith("chat-1")
    expect(deps.store.recordTurnFailed).not.toHaveBeenCalled()
  })

  test("calls recordTurnFailed on error result entry", async () => {
    const turn = makeFakeTurn([{ type: "transcript", entry: makeResultEntry(true) }])
    const active = makeActiveTurn({}, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.store.recordTurnFailed).toHaveBeenCalledWith("chat-1", "Something went wrong")
    expect(deps.store.recordTurnFinished).not.toHaveBeenCalled()
  })

  test("keeps the Codex error tag of a failed result on the active turn for the failure metric", async () => {
    const failed: TranscriptEntry = timestamped({
      kind: "result",
      subtype: "error",
      isError: true,
      durationMs: 0,
      result: "",
      codexErrorInfo: "serverOverloaded",
    })
    const active = makeActiveTurn({}, makeFakeTurn([{ type: "transcript", entry: failed }]))

    await runTurn(makeDeps(), active)

    expect(active.codexErrorInfo).toBe("serverOverloaded")
  })

  test("sets hasFinalResult=true and moves to drainingStreams on result", async () => {
    const turn = makeFakeTurn([{ type: "transcript", entry: makeResultEntry(false) }])
    const active = makeActiveTurn({}, turn)
    const deps = makeDeps()
    deps.activeTurns.set("chat-1", active)

    await runTurn(deps, active)

    expect(active.hasFinalResult).toBe(true)
    expect(deps.activeTurns.has("chat-1")).toBe(false)
    expect(deps.drainingStreams.has("chat-1")).toBe(true)
  })

  test("records turn cancelled when cancelRequested=true and cancelRecorded=false", async () => {
    const turn = makeFakeTurn([])
    const active = makeActiveTurn({ cancelRequested: true, cancelRecorded: false }, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.store.recordTurnCancelled).toHaveBeenCalledWith("chat-1")
  })

  test("does not record cancelled when cancelRecorded=true", async () => {
    const turn = makeFakeTurn([])
    const active = makeActiveTurn({ cancelRequested: true, cancelRecorded: true }, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.store.recordTurnCancelled).not.toHaveBeenCalled()
  })

  test("releases oauthPool token and emits state change in finally", async () => {
    const turn = makeFakeTurn([])
    const active = makeActiveTurn({}, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.oauthPool?.release).toHaveBeenCalledWith("chat-1")
    expect(deps.emitStateChange).toHaveBeenCalledWith("chat-1")
  })

  test("calls maybeStartNextQueuedMessage after successful turn", async () => {
    const turn = makeFakeTurn([{ type: "transcript", entry: makeResultEntry(false) }])
    const active = makeActiveTurn({ postToolFollowUp: null }, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.maybeStartNextQueuedMessage).toHaveBeenCalledWith("chat-1")
    expect(deps.startTurnForChat).not.toHaveBeenCalled()
  })

  test("calls startTurnForChat when postToolFollowUp is set", async () => {
    const turn = makeFakeTurn([])
    const active = makeActiveTurn({
      postToolFollowUp: { content: "follow-up content", planMode: false },
    }, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.startTurnForChat).toHaveBeenCalledWith(
      expect.objectContaining({
        chatId: "chat-1",
        content: "follow-up content",
        appendUserPrompt: false,
      })
    )
    expect(deps.maybeStartNextQueuedMessage).not.toHaveBeenCalled()
  })

  test("does not call maybeStartNextQueuedMessage when cancelRequested=true", async () => {
    const turn = makeFakeTurn([])
    const active = makeActiveTurn({ cancelRequested: true, cancelRecorded: true }, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.maybeStartNextQueuedMessage).not.toHaveBeenCalled()
    expect(deps.startTurnForChat).not.toHaveBeenCalled()
  })

  test("records a thrown stream error as the turn's failure without scheduling a resume", async () => {
    const errorTurn = makeErrorTurn(new Error("rate limit hit"))
    const active = makeActiveTurn({}, errorTurn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.store.appendMessage).toHaveBeenCalledWith(
      "chat-1",
      expect.objectContaining({ kind: "result", isError: true })
    )
    expect(deps.store.recordTurnFailed).toHaveBeenCalledWith("chat-1", "rate limit hit")
    expect(deps.handleLimitDetection).not.toHaveBeenCalled()
  })

  test("schedules a resume at the reset a Codex usage limit reports and records the rate-limit failure", async () => {
    const resetAt = 1_797_200_000_000
    const usageLimit: TranscriptEntry = timestamped({
      kind: "result",
      subtype: "error",
      isError: true,
      durationMs: 0,
      result: "You've hit your usage limit.",
      codexErrorInfo: "usageLimitExceeded",
    })
    const turn = makeFakeTurn([
      { type: "rate_limit", rateLimit: { resetAt, tz: "system" } },
      { type: "transcript", entry: usageLimit },
    ])
    const deps = makeDeps({ handleLimitDetection: vi.fn(async () => true) })

    await runTurn(deps, makeActiveTurn({}, turn))

    expect(deps.handleLimitDetection).toHaveBeenCalledWith("chat-1", expect.objectContaining({ chatId: "chat-1", resetAt, tz: "system" }))
    expect(deps.store.recordTurnFailed).toHaveBeenCalledWith("chat-1", RATE_LIMIT_FAILURE_LABEL)
    expect(deps.store.appendMessage).toHaveBeenCalledWith("chat-1", usageLimit)
  })

  test("records the Codex error text when the usage limit could not be scheduled", async () => {
    const turn = makeFakeTurn([
      { type: "rate_limit", rateLimit: { resetAt: 1_797_200_000_000, tz: "system" } },
      { type: "transcript", entry: makeResultEntry(true) },
    ])
    const deps = makeDeps({ handleLimitDetection: vi.fn(async () => false) })

    await runTurn(deps, makeActiveTurn({}, turn))

    expect(deps.store.recordTurnFailed).toHaveBeenCalledWith("chat-1", "Something went wrong")
  })

  test("skips error handling when cancelRequested=true during stream error", async () => {
    const errorTurn = makeErrorTurn(new Error("cancelled mid-stream"))
    const active = makeActiveTurn({ cancelRequested: true, cancelRecorded: true }, errorTurn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(deps.store.recordTurnFailed).not.toHaveBeenCalled()
    expect(deps.handleLimitDetection).not.toHaveBeenCalled()
  })

  test("processes session_token event and updates store", async () => {
    const chatRecord = {
      pendingForkSessionToken: { provider: "claude" as const, token: "old-token" },
    }
    const turn = makeFakeTurn([
      { type: "session_token" as const, sessionToken: "new-token" },
    ])
    const active = makeActiveTurn({}, turn)
    const deps = makeDeps({
      store: {
        setSessionTokenForProvider: vi.fn(async () => {}),
        getChat: vi.fn(() => chatRecord),
        setPendingForkSessionToken: vi.fn(async () => {}),
        appendMessage: vi.fn(async () => {}),
        recordTurnFailed: vi.fn(async () => {}),
        recordTurnFinished: vi.fn(async () => {}),
        recordTurnCancelled: vi.fn(async () => {}),
      } as unknown as RunTurnDeps["store"],
    })

    await runTurn(deps, active)

    expect(deps.store.setSessionTokenForProvider).toHaveBeenCalledWith(
      "chat-1", "codex", "new-token"
    )
    expect(deps.store.setPendingForkSessionToken).toHaveBeenCalledWith("chat-1", null)
  })

  test("closes the turn in finally regardless of outcome", async () => {
    const turn = makeFakeTurn([])
    const active = makeActiveTurn({}, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(turn.close).toHaveBeenCalled()
  })

  test("sets active.status to running on system_init entry", async () => {
    const systemInitEntry: TranscriptEntry = {
      _id: "entry-sys",
      createdAt: Date.now(),
      kind: "system_init",
    } as TranscriptEntry
    const turn = makeFakeTurn([{ type: "transcript" as const, entry: systemInitEntry }])
    const active = makeActiveTurn({ status: "starting" as never }, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(active.status).toBe("running")
  })

  test("a system_init that lands after a tool request parked keeps the turn waiting for the user", async () => {
    const systemInitEntry: TranscriptEntry = {
      _id: "entry-sys",
      createdAt: Date.now(),
      kind: "system_init",
    } as TranscriptEntry
    const turn = makeFakeTurn([{ type: "transcript" as const, entry: systemInitEntry }])
    const active = makeActiveTurn({ status: "waiting_for_user" as never }, turn)
    const deps = makeDeps()

    await runTurn(deps, active)

    expect(active.status).toBe("waiting_for_user")
  })
})


describe("runTurn — codex summarize turn", () => {
  function makeAssistantEntry(id: string, text: string): TranscriptEntry {
    return {
      _id: id,
      createdAt: Date.now(),
      kind: "assistant_text",
      text,
    } as TranscriptEntry
  }

  function summarizeHarness(options: {
    events: HarnessEvent[]
    compactionTurn?: ActiveTurn["compactionTurn"]
    cancelRequested?: boolean
  }) {
    const appended: TranscriptEntry[] = []
    const tokenWrites: Array<{ provider: string; token: string | null }> = []
    const stoppedCodexChatIds: string[] = []

    const turn = makeFakeTurn(options.events)
    const active = makeActiveTurn(
      {
        compactionTurn: "compactionTurn" in options ? options.compactionTurn : "codex_summary",
        cancelRequested: options.cancelRequested ?? false,
      },
      turn,
    )
    const deps = makeDeps({
      store: {
        ...makeDeps().store,
        appendMessage: vi.fn(async (_chatId: string, entry: TranscriptEntry) => { appended.push(entry) }),
        setSessionTokenForProvider: vi.fn(async (_chatId: string, provider: string, token: string | null) => {
          tokenWrites.push({ provider, token })
        }),
      } as unknown as RunTurnDeps["store"],
      stopCodexSession: (chatId: string) => { stoppedCodexChatIds.push(chatId) },
    })

    return { active, deps, appended, tokenWrites, stoppedCodexChatIds }
  }

  test("suppresses assistant_text and emits one joined compact_summary", async () => {
    const h = summarizeHarness({
      events: [
        { type: "transcript", entry: makeAssistantEntry("a1", "first half.") },
        { type: "transcript", entry: makeAssistantEntry("a2", "second half.") },
        { type: "transcript", entry: makeResultEntry(false) },
      ],
    })

    await runTurn(h.deps, h.active)

    expect(h.appended.filter((e) => e.kind === "assistant_text")).toEqual([])
    const summaries = h.appended.filter((e) => e.kind === "compact_summary")
    expect(summaries).toHaveLength(1)
    expect((summaries[0] as { summary: string }).summary).toBe("first half.\n\nsecond half.")
  })

  test("appends compact_boundary BEFORE compact_summary so the primer keeps the summary", async () => {
    const h = summarizeHarness({
      events: [
        { type: "transcript", entry: makeAssistantEntry("a1", "the summary") },
        { type: "transcript", entry: makeResultEntry(false) },
      ],
    })

    await runTurn(h.deps, h.active)

    const kinds = h.appended.map((e) => e.kind)
    expect(kinds.indexOf("compact_boundary")).toBeGreaterThanOrEqual(0)
    expect(kinds.indexOf("compact_boundary")).toBeLessThan(kinds.indexOf("compact_summary"))
  })

  test("clears the codex token and stops the codex session on success", async () => {
    const h = summarizeHarness({
      events: [
        { type: "transcript", entry: makeAssistantEntry("a1", "the summary") },
        { type: "transcript", entry: makeResultEntry(false) },
      ],
    })

    await runTurn(h.deps, h.active)

    expect(h.tokenWrites).toContainEqual({ provider: "codex", token: null })
    expect(h.stoppedCodexChatIds).toEqual(["chat-1"])
  })

  test("a failed summarize turn compacts nothing", async () => {
    const h = summarizeHarness({
      events: [
        { type: "transcript", entry: makeAssistantEntry("a1", "partial") },
        { type: "transcript", entry: makeResultEntry(true) },
      ],
    })

    await runTurn(h.deps, h.active)

    expect(h.appended.map((e) => e.kind)).not.toContain("compact_boundary")
    expect(h.appended.map((e) => e.kind)).not.toContain("compact_summary")
    expect(h.tokenWrites).toEqual([])
    expect(h.stoppedCodexChatIds).toEqual([])
  })

  test("a turn that produced no summary compacts nothing", async () => {
    const h = summarizeHarness({
      events: [{ type: "transcript", entry: makeResultEntry(false) }],
    })

    await runTurn(h.deps, h.active)

    expect(h.appended.map((e) => e.kind)).not.toContain("compact_boundary")
    expect(h.tokenWrites).toEqual([])
    expect(h.stoppedCodexChatIds).toEqual([])
  })

  test("keeps a summary turn's reasoning out of the chat", async () => {
    const h = summarizeHarness({
      events: [
        { type: "transcript", entry: timestamped({ kind: "assistant_thinking", text: "weighing what to keep" }) },
        { type: "transcript", entry: makeAssistantEntry("a1", "the summary") },
        { type: "transcript", entry: makeResultEntry(false) },
      ],
    })

    await runTurn(h.deps, h.active)

    expect(h.appended.map((e) => e.kind)).not.toContain("assistant_thinking")
    expect(h.appended.filter((e) => e.kind === "compact_summary")).toHaveLength(1)
  })

  test("a normal turn still appends assistant_text unchanged", async () => {
    const h = summarizeHarness({
      compactionTurn: undefined,
      events: [
        { type: "transcript", entry: makeAssistantEntry("a1", "hello") },
        { type: "transcript", entry: makeResultEntry(false) },
      ],
    })

    await runTurn(h.deps, h.active)

    expect(h.appended.filter((e) => e.kind === "assistant_text")).toHaveLength(1)
    expect(h.appended.map((e) => e.kind)).not.toContain("compact_summary")
  })
})

describe("runTurn tool-call metric", () => {
  let recorder: MetricRecorder | null = null

  afterEach(async () => {
    await recorder?.dispose()
    recorder = null
  })

  function toolCall(toolName: string, toolId: string, createdAt: number): TranscriptEntry {
    return timestamped({ kind: "tool_call", tool: normalizeToolCall({ toolName, toolId, input: {} }) }, createdAt)
  }

  function toolResult(toolId: string, createdAt: number): TranscriptEntry {
    return timestamped({ kind: "tool_result", toolId, content: "done" }, createdAt)
  }

  function turnResult(createdAt: number): TranscriptEntry {
    return timestamped({ kind: "result", subtype: "success", isError: false, durationMs: 0, result: "Done" }, createdAt)
  }

  test("times a finished tool call and reports a call the turn ended without a result as unfinished", async () => {
    recorder = startMetricRecorder()
    const turn = makeFakeTurn([
      { type: "transcript", entry: toolCall("Bash", "t1", 1_000) },
      { type: "transcript", entry: toolResult("t1", 1_500) },
      { type: "transcript", entry: toolCall("Read", "t2", 2_000) },
      { type: "transcript", entry: turnResult(2_600) },
    ])

    await runTurn(makeDeps(), makeActiveTurn({}, turn))

    const points = (await recorder.histogram(TOOL_CALL_DURATION_MS))
      .map((point) => ({ attributes: point.attributes, sum: point.sum }))
      .sort((a, b) => a.sum - b.sum)
    expect(points).toEqual([
      { attributes: { provider: "codex", scope: "chat", tool: "bash", outcome: "ok" }, sum: 500 },
      { attributes: { provider: "codex", scope: "chat", tool: "read_file", outcome: "unfinished" }, sum: 600 },
    ])
  })

  test("labels another MCP server's tool 'mcp' so a user's server and tool names never leave the machine, and Kanna's own tool by name", async () => {
    recorder = startMetricRecorder()
    const turn = makeFakeTurn([
      { type: "transcript", entry: toolCall("mcp__acme-crm__lookup_customer", "t1", 1_000) },
      { type: "transcript", entry: toolResult("t1", 1_100) },
      { type: "transcript", entry: toolCall("mcp__kanna__arm_cron", "t2", 2_000) },
      { type: "transcript", entry: toolResult("t2", 2_200) },
    ])

    await runTurn(makeDeps(), makeActiveTurn({}, turn))

    const tools = (await recorder.histogram(TOOL_CALL_DURATION_MS)).map((point) => point.attributes.tool).sort()
    expect(tools).toEqual(["mcp", "mcp__kanna__arm_cron"])
  })
})
