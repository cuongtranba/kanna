import { describe, expect, test } from "vite-plus/test"
import { PausableTimeout } from "#server/subagent-pausable-timeout.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"

const noop = () => {}

describe("PausableTimeout", () => {
  test("reset() while PAUSED is a no-op — the residual survives", () => {
    const t = new PausableTimeout(900, noop)
    t.start(1_000)
    t.pause(1_500)
    expect(t.remainingMs).toBe(400)

    t.reset(1_600)
    expect(t.remainingMs).toBe(400)
    t.clear()
  })

  test("reset() while RUNNING re-arms the full window", () => {
    const t = new PausableTimeout(900, noop)
    t.start(1_000)
    t.reset(1_400)
    t.pause(1_500)
    expect(t.remainingMs).toBe(800)
    t.clear()
  })

  test("resume re-arms the residual, not the full window", () => {
    const t = new PausableTimeout(900, noop)
    t.start(1_000)
    t.pause(1_700)
    expect(t.remainingMs).toBe(200)
    t.resume(5_000)
    t.pause(5_050)
    expect(t.remainingMs).toBe(150)
    t.clear()
  })

  test("a pause past the deadline clamps the residual at zero", () => {
    const t = new PausableTimeout(900, noop)
    t.start(1_000)
    t.pause(9_999)
    expect(t.remainingMs).toBe(0)
    t.clear()
  })

  test("pause is a no-op when the timer was never started", () => {
    const t = new PausableTimeout(900, noop)
    t.pause(5_000)
    expect(t.remainingMs).toBe(900)
  })

  test("resume while already running does not re-arm", () => {
    const t = new PausableTimeout(900, noop)
    t.start(1_000)
    t.resume(1_800)
    t.pause(1_850)
    expect(t.remainingMs).toBe(50)
    t.clear()
  })

  test("fires once the window elapses", async () => {
    let fired = 0
    const t = new PausableTimeout(20, () => { fired += 1 })
    t.start()
    await waitFor(() => fired > 0, 10_000, "the window to elapse")
    expect(fired).toBe(1)
  })
})
