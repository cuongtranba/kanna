import { describe, expect, test } from "vite-plus/test"
import { startSnapshotSweep } from "#server/session-share/sweep.ts"
import type { SessionShareService } from "#server/session-share/index.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"

function sweepCounter() {
  const counter = { calls: 0 }
  const service = { runSweep: async () => { counter.calls++; return 0 } } as unknown as SessionShareService
  return { counter, service }
}

describe("startSnapshotSweep", () => {
  test("runs once immediately on start", () => {
    const { counter, service } = sweepCounter()
    startSnapshotSweep(service, 60_000).stop()
    expect(counter.calls).toBe(1)
  })

  test("re-runs on the interval and stop() halts it", async () => {
    const stopped = sweepCounter()
    const running = sweepCounter()
    const handle = startSnapshotSweep(stopped.service, 10)
    await waitFor(() => stopped.counter.calls >= 3)
    handle.stop()
    const callsAtStop = stopped.counter.calls

    const control = startSnapshotSweep(running.service, 10)
    await waitFor(() => running.counter.calls >= 4)
    control.stop()

    expect(stopped.counter.calls).toBe(callsAtStop)
  })
})
