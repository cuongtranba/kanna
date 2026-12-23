import { afterEach, describe, expect, test } from "vite-plus/test"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"
import { TURN_DURATION_MS } from "#server/observability.ts"
import { startMetricRecorder, type MetricRecorder } from "#server/test-helpers/metric-recorder.ts"
import type { ActiveTurn } from "#server/claude-session-state.ts"
import type { HarnessTurn } from "#server/harness-types.ts"


interface TerminalStore {
  onTurnTerminal:
    | ((chatId: string, outcome: "finished" | "failed" | "cancelled", error?: string) => void)
    | null
  subscribeTurnTerminal?: (listener: NonNullable<TerminalStore["onTurnTerminal"]>) => () => void
  runningSubagentRuns?: () => never[]
  getAutoContinueEvents?: () => never[]
}

function buildCoordinator(store: TerminalStore) {
  store.subscribeTurnTerminal = (listener) => {
    store.onTurnTerminal = listener
    return () => { store.onTurnTerminal = null }
  }
  store.runningSubagentRuns = () => []
  store.getAutoContinueEvents = () => []
  return createOfflineCoordinator({
    store: store as never,
    onStateChange: () => {},
    startClaudeSession: async () => {
      throw new Error("no session should be spawned in these tests")
    },
  } as never)
}

function activeTurn(over: Partial<ActiveTurn> & { startedAt: number }): ActiveTurn {
  return {
    chatId: "chat-1",
    provider: "claude",
    turn: {} as HarnessTurn,
    model: "claude-opus-5",
    planMode: false,
    status: "running",
    postToolFollowUp: null,
    hasFinalResult: false,
    cancelRequested: false,
    cancelRecorded: false,
    waitStartedAt: null,
    userMessageId: null,
    ...over,
  }
}

describe("kanna.turn.duration_ms", () => {
  let recorder: MetricRecorder | null = null

  afterEach(async () => {
    await recorder?.dispose()
    recorder = null
  })

  test("records the turn's wall clock with provider, model and outcome", async () => {
    recorder = startMetricRecorder()
    const store: TerminalStore = { onTurnTerminal: null }
    const coordinator = buildCoordinator(store)
    coordinator.getActiveTurnMap().set("chat-1", activeTurn({ startedAt: Date.now() - 5_000 }))

    store.onTurnTerminal?.("chat-1", "finished")

    const [point] = await recorder.histogram(TURN_DURATION_MS)
    expect(point?.count).toBe(1)
    expect(point?.sum).toBeGreaterThanOrEqual(5_000)
    expect(point?.sum).toBeLessThan(15_000)
    expect(point?.attributes).toEqual({
      provider: "claude",
      model: "claude-opus-5",
      outcome: "finished",
    })
  })

  test("separates outcomes so a failure rate can be derived from the same metric", async () => {
    recorder = startMetricRecorder()
    const store: TerminalStore = { onTurnTerminal: null }
    const coordinator = buildCoordinator(store)

    coordinator.getActiveTurnMap().set("chat-1", activeTurn({ startedAt: Date.now() - 1_000 }))
    store.onTurnTerminal?.("chat-1", "finished")
    coordinator.getActiveTurnMap().set("chat-2", activeTurn({ chatId: "chat-2", startedAt: Date.now() - 1_000 }))
    store.onTurnTerminal?.("chat-2", "failed")

    const outcomes = (await recorder.histogram(TURN_DURATION_MS))
      .map((p) => p.attributes.outcome)
      .sort()
    expect(outcomes).toEqual(["failed", "finished"])
  })

  test("tags a failed turn with why it failed so a rate limit is not lost in the failed count", async () => {
    recorder = startMetricRecorder()
    const store: TerminalStore = { onTurnTerminal: null }
    const coordinator = buildCoordinator(store)
    coordinator.getActiveTurnMap().set("chat-1", activeTurn({ startedAt: Date.now() - 1_000 }))

    store.onTurnTerminal?.("chat-1", "failed", "rate_limit")

    const [point] = await recorder.histogram(TURN_DURATION_MS)
    expect(point?.attributes.failure_kind).toBe("rate_limit")
  })

  test("tags a failed turn whose result text was empty as empty_result", async () => {
    recorder = startMetricRecorder()
    const store: TerminalStore = { onTurnTerminal: null }
    const coordinator = buildCoordinator(store)
    coordinator.getActiveTurnMap().set("chat-1", activeTurn({ startedAt: Date.now() - 1_000 }))

    store.onTurnTerminal?.("chat-1", "failed", "Turn failed")

    const [point] = await recorder.histogram(TURN_DURATION_MS)
    expect(point?.attributes.failure_kind).toBe("empty_result")
  })

  test("classifies a Codex failure from its error tag even when the message says nothing", async () => {
    recorder = startMetricRecorder()
    const store: TerminalStore = { onTurnTerminal: null }
    const coordinator = buildCoordinator(store)
    coordinator.getActiveTurnMap().set(
      "chat-1",
      activeTurn({ provider: "codex", codexErrorInfo: "serverOverloaded", startedAt: Date.now() - 1_000 }),
    )

    store.onTurnTerminal?.("chat-1", "failed", "")

    const [point] = await recorder.histogram(TURN_DURATION_MS)
    expect(point?.attributes.failure_kind).toBe("provider_unavailable")
  })

  test("records nothing when no turn is active", async () => {
    recorder = startMetricRecorder()
    const store: TerminalStore = { onTurnTerminal: null }
    buildCoordinator(store)

    store.onTurnTerminal?.("chat-unknown", "finished")

    expect(await recorder.histogram(TURN_DURATION_MS)).toEqual([])
  })
})
