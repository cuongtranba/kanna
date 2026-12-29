import { describe, expect, test } from "vite-plus/test"
import { defaultRunEnvironment } from "#shared/run-environments/settings.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import { RunScheduler, type LiveRun } from "#server/run-scheduler/run-scheduler.ts"
import type { QuotaReading } from "#server/run-scheduler/plan-runs.ts"

interface QueuedTurn {
  origin: RunOrigin
  folder?: string
  startError?: string
}

function office({ slots, keptSlots = 0 }: { slots: number; keptSlots?: number }) {
  const queued = new Map<string, QueuedTurn>()
  const working = new Map<string, LiveRun>()
  const failures: string[] = []
  const timers: { due: number; run: () => void }[] = []
  const state: { clock: number; quota: QuotaReading | null } = { clock: 1_000, quota: null }
  const environment = defaultRunEnvironment("local")
  const rule = { allowed: true, slotLimit: slots }

  const run = (chatId: string, origin: RunOrigin, folder = `/work/${chatId}`): LiveRun =>
    ({ runId: chatId, chatId, environmentId: environment.id, provider: "claude", folder, origin })

  const scheduler = new RunScheduler({
    environments: () => [{ ...environment, slots, keptSlots, providers: { claude: rule, codex: rule, antigravity: rule } }],
    quotaOf: () => state.quota,
    liveTurns: () => [...working.values()],
    nextTurn: (chatId) => {
      const turn = queued.get(chatId)
      if (!turn) return null
      const next = run(chatId, turn.origin, turn.folder)
      return {
        run: next,
        start: async () => {
          queued.delete(chatId)
          if (turn.startError) throw new Error(turn.startError)
          working.set(chatId, next)
        },
      }
    },
    onRunsChanged: () => {},
    onStartFailed: (chatId) => { failures.push(chatId) },
    now: () => state.clock,
    after: (delayMs, callback) => {
      const timer = { due: state.clock + delayMs, run: callback }
      timers.push(timer)
      return () => {
        const at = timers.indexOf(timer)
        if (at >= 0) timers.splice(at, 1)
      }
    },
  })

  async function settle(): Promise<void> {
    for (let round = 0; round < 20; round += 1) {
      for (const timer of timers.filter(({ due }) => due <= state.clock)) {
        timers.splice(timers.indexOf(timer), 1)
        timer.run()
      }
      await Promise.resolve()
    }
  }

  return {
    scheduler,
    failures,
    settle,
    run,
    working: () => [...working.keys()].sort(),
    waiting: () => scheduler.waitingRuns().map(({ runId, reason }) => [runId, reason.kind]),
    ask: async (chatId: string, turn: QueuedTurn) => {
      queued.set(chatId, turn)
      await scheduler.startNext(chatId)
      state.clock += 1
    },
    finish: async (chatId: string) => {
      working.delete(chatId)
      scheduler.notify()
      await settle()
    },
    setQuota: (quota: QuotaReading | null) => { state.quota = quota },
    advanceTo: async (time: number) => {
      state.clock = time
      await settle()
    },
  }
}

function gate() {
  const { promise, resolve } = Promise.withResolvers<void>()
  return { opened: promise, open: resolve }
}

describe("RunScheduler", () => {
  test("starts a waiting typed chat before an automatic run that asked earlier", async () => {
    const { ask, finish, working, waiting } = office({ slots: 1 })
    await ask("busy", { origin: "user" })
    await ask("loop", { origin: "loop" })
    await ask("typed", { origin: "user" })
    expect(waiting()).toEqual([["typed", "slots_full"], ["loop", "slots_full"]])

    await finish("busy")
    expect(working()).toEqual(["typed"])

    await finish("typed")
    expect(working()).toEqual(["loop"])
  })

  test("gives a run's slot away while it waits for an answer, and puts it first in line once answered", async () => {
    const { scheduler, ask, finish, settle, working, waiting } = office({ slots: 1 })
    const answer = gate()
    await ask("asking", { origin: "loop" })
    await ask("next", { origin: "user" })
    const resumed = scheduler.whileBlocked("asking", "needs_answer", () => answer.opened)
    await settle()
    expect(working()).toEqual(["asking", "next"])
    expect(scheduler.blockedRuns().map(({ runId, reason }) => [runId, reason.kind])).toEqual([["asking", "needs_answer"]])

    await ask("later", { origin: "user" })
    answer.open()
    await settle()
    expect(waiting()).toEqual([["asking", "slots_full"], ["later", "slots_full"]])

    await finish("next")
    await resumed
    expect(scheduler.runningRuns().map(({ runId }) => runId)).toEqual(["asking"])
    expect(waiting()).toEqual([["later", "slots_full"]])
  })

  test("a parent waiting on its subagent lends it the only slot instead of deadlocking", async () => {
    const { scheduler, ask, run, settle } = office({ slots: 1 })
    await ask("parent", { origin: "user", folder: "/work/shared" })

    const child = async () => {
      const release = await scheduler.acquire({ ...run("parent", "subagent", "/work/shared"), runId: "child" })
      const whileWorking = scheduler.runningRuns().map(({ runId }) => runId)
      release?.()
      return whileWorking
    }
    const seen = scheduler.whileBlocked("parent", "needs_run", child)
    await settle()

    expect(await seen).toEqual(["child"])
    expect(scheduler.runningRuns().map(({ runId }) => runId)).toEqual(["parent"])
  })

  test("frees the slot of a run whose start fails, and reports the failure", async () => {
    const { ask, finish, working, failures } = office({ slots: 1 })
    await ask("busy", { origin: "user" })
    await ask("broken", { origin: "user", startError: "spawn failed" })
    await ask("healthy", { origin: "loop" })

    await finish("busy")

    expect(failures).toEqual(["broken"])
    expect(working()).toEqual(["healthy"])
  })

  test("frees the slot of a run that ended while it waited for an answer", async () => {
    const { scheduler, ask, finish, settle, working } = office({ slots: 1 })
    const answer = gate()
    await ask("cancelled", { origin: "user" })
    const blocked = scheduler.whileBlocked("cancelled", "needs_answer", () => answer.opened)
    await finish("cancelled")
    answer.open()
    await settle()
    await blocked

    await ask("next", { origin: "loop" })
    expect(working()).toEqual(["next"])
    expect(scheduler.runningRuns()).toHaveLength(1)
  })

  test("a subagent cancelled while it waits never takes a slot", async () => {
    const { scheduler, ask, finish, run, settle } = office({ slots: 1 })
    await ask("busy", { origin: "user" })
    const slot = scheduler.acquire({ ...run("parent", "subagent"), runId: "child" })
    scheduler.abandon("child")
    await settle()

    expect(await slot).toBeNull()
    await finish("busy")
    expect(scheduler.runningRuns()).toEqual([])
  })

  test("a typed chat that leaves the line does not start when a slot frees up", async () => {
    const { scheduler, ask, finish, working } = office({ slots: 1 })
    await ask("busy", { origin: "user" })
    await ask("stopped", { origin: "user" })
    scheduler.leaveLine("stopped")

    await finish("busy")
    expect(working()).toEqual([])
  })

  test("starts a run paused by quota by itself when the window resets", async () => {
    const { ask, setQuota, advanceTo, working, waiting } = office({ slots: 2 })
    setQuota({ pauseAtPercent: 80, windows: [{ id: "fiveHour", usedPercent: 85, resetsAt: 5_000 }] })
    await ask("typed", { origin: "user" })
    await ask("loop", { origin: "loop" })
    expect(working()).toEqual(["typed"])
    expect(waiting()).toEqual([["loop", "quota_paused"]])

    await advanceTo(5_000)
    expect(working()).toEqual(["loop", "typed"])
  })

  test("looks at the quota again when the provider gives no reset time", async () => {
    const { ask, setQuota, advanceTo, working } = office({ slots: 2 })
    setQuota({ pauseAtPercent: 80, windows: [{ id: "weekly", usedPercent: 85, resetsAt: null }] })
    await ask("loop", { origin: "loop" })

    setQuota({ pauseAtPercent: 80, windows: [{ id: "weekly", usedPercent: 2, resetsAt: null }] })
    await advanceTo(24 * 60 * 60_000)
    expect(working()).toEqual(["loop"])
  })
})
