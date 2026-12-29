import { describe, expect, test } from "vite-plus/test"
import {
  planRuns,
  type EnvironmentCapacity,
  type QuotaLookup,
  type RunningRun,
  type RunPlanInput,
  type WaitingRun,
} from "#server/run-scheduler/plan-runs.ts"

const NOW = 1_000_000

const open = { allowed: true, slotLimit: 100 }

function machine(overrides: Partial<EnvironmentCapacity> = {}): EnvironmentCapacity {
  return {
    id: "local",
    kind: "local",
    slots: 3,
    keptSlots: 1,
    providers: { claude: open, codex: open, antigravity: open },
    ...overrides,
  }
}

function waiting(runId: string, overrides: Partial<WaitingRun> = {}): WaitingRun {
  return {
    runId,
    chatId: `chat-${runId}`,
    environmentId: "local",
    provider: "claude",
    folder: `/work/${runId}`,
    origin: "loop",
    resuming: false,
    since: 0,
    ...overrides,
  }
}

function running(runId: string, overrides: Partial<RunningRun> = {}): RunningRun {
  return {
    runId,
    chatId: `chat-${runId}`,
    environmentId: "local",
    provider: "claude",
    folder: `/work/${runId}`,
    slot: "shared",
    ...overrides,
  }
}

function plan(overrides: Partial<RunPlanInput>) {
  return planRuns({ environments: [machine()], running: [], waiting: [], quotaOf: () => null, now: NOW, ...overrides })
}

describe("planRuns", () => {
  test("automatic runs fill the shared slots and leave the kept slot for a typed message", () => {
    const busy = plan({ waiting: [waiting("a"), waiting("b", { origin: "cron" }), waiting("c", { origin: "subagent" })] })
    expect(busy.admitted.map((run) => run.runId)).toEqual(["a", "b"])
    expect(busy.waiting).toEqual([{ runId: "c", reason: { kind: "slots_full", sharedSlots: 2 }, startsAt: null }])

    const typed = plan({ running: [running("a"), running("b")], waiting: [waiting("c"), waiting("mine", { origin: "user", since: 9 })] })
    expect(typed.admitted).toEqual([{ runId: "mine", slot: "kept" }])
  })

  test("a slot count far above the old limit of 16 is honoured", () => {
    const many = Array.from({ length: 250 }, (_, index) => waiting(String(index)))
    const result = plan({ environments: [machine({ slots: 200, keptSlots: 0, providers: { claude: { allowed: true, slotLimit: 200 }, codex: open, antigravity: open } })], waiting: many })
    expect(result.admitted).toHaveLength(200)
  })

  test("a run that got its answer goes ahead of typed and automatic runs", () => {
    const result = plan({
      running: [running("a"), running("k", { slot: "kept" })],
      waiting: [waiting("loop"), waiting("typed", { origin: "user", since: 1 }), waiting("answered", { origin: "cron", resuming: true, since: 5 })],
    })
    expect(result.admitted).toEqual([{ runId: "answered", slot: "shared" }])
  })

  test("a provider at its limit waits while another provider takes the free slot", () => {
    const providers = { claude: { allowed: true, slotLimit: 1 }, codex: open, antigravity: open }
    const result = plan({
      environments: [machine({ providers })],
      running: [running("a")],
      waiting: [waiting("router", { provider: "openrouter" }), waiting("codex", { provider: "codex", since: 1 })],
    })
    expect(result.admitted.map((run) => run.runId)).toEqual(["codex"])
    expect(result.waiting[0]?.reason).toEqual({ kind: "provider_limit", harness: "claude", limit: 1 })
  })

  test("a typed message over the provider limit starts on the kept slot", () => {
    const providers = { claude: { allowed: true, slotLimit: 1 }, codex: open, antigravity: open }
    const result = plan({
      environments: [machine({ providers })],
      running: [running("a")],
      waiting: [waiting("mine", { origin: "user" })],
    })
    expect(result.admitted).toEqual([{ runId: "mine", slot: "kept" }])
  })

  test("two runs never share a working folder even with free slots", () => {
    const result = plan({
      waiting: [waiting("a", { folder: "/repo" }), waiting("b", { folder: "/repo", origin: "user", since: 1 })],
    })
    expect(result.admitted.map((run) => run.runId)).toEqual(["b"])
    expect(result.waiting).toEqual([{ runId: "a", reason: { kind: "folder_busy", heldByChatId: "chat-b" }, startsAt: null }])
  })

  test("a quota over its threshold holds automatic runs until the reset and lets typed chats through", () => {
    const quotaOf: QuotaLookup = (harness) =>
      harness === "claude" ? { pauseAtPercent: 80, windows: [{ id: "fiveHour", usedPercent: 82, resetsAt: NOW + 60_000 }] } : null
    const result = plan({ quotaOf, waiting: [waiting("loop"), waiting("mine", { origin: "user" }), waiting("codex", { provider: "codex" })] })
    expect(result.admitted.map((run) => run.runId)).toEqual(["mine", "codex"])
    expect(result.waiting).toEqual([
      { runId: "loop", reason: { kind: "quota_paused", harness: "claude", window: "fiveHour", usedPercent: 82 }, startsAt: NOW + 60_000 },
    ])
    expect(plan({ quotaOf, now: NOW + 60_000, waiting: [waiting("loop")] }).admitted).toHaveLength(1)
  })

  test("a cloud run waits at a used-up quota even when it was typed", () => {
    const result = plan({
      environments: [machine({ id: "cloud", kind: "cloud" })],
      quotaOf: () => ({ pauseAtPercent: 80, windows: [{ id: "weekly", usedPercent: 100, resetsAt: null }] }),
      waiting: [waiting("mine", { origin: "user", environmentId: "cloud", folder: null })],
    })
    expect(result.waiting[0]?.reason).toEqual({ kind: "quota_reached", harness: "claude", window: "weekly" })
  })

  test("a provider without a cloud capability never starts in the cloud", () => {
    const result = plan({
      environments: [machine({ id: "cloud", kind: "cloud" })],
      waiting: [waiting("codex", { provider: "codex", environmentId: "cloud", folder: null })],
    })
    expect(result.waiting[0]?.reason).toEqual({ kind: "provider_not_allowed", harness: "codex" })
  })

  test("lowering the slots below what is running admits nothing until enough runs end", () => {
    const environments = [machine({ slots: 2, keptSlots: 1 })]
    const three = [running("a"), running("b"), running("c")]
    const mine = waiting("mine", { origin: "user" })
    expect(plan({ environments, running: three, waiting: [mine] }).admitted).toEqual([])
    expect(plan({ environments, running: three.slice(0, 1), waiting: [mine] }).admitted).toEqual([{ runId: "mine", slot: "kept" }])
  })
})
