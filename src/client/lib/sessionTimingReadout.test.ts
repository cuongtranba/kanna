import { describe, expect, test } from "vite-plus/test"
import type { ChatStateTimings } from "#shared/types.ts"
import { sessionTimingReadout, sessionTotalAddsTime } from "#client/lib/sessionTimingReadout.ts"

const MINUTE = 60_000

function timings(overrides: Partial<ChatStateTimings> = {}): ChatStateTimings {
  return {
    activeSessionStartedAt: 0,
    chatCreatedAt: 0,
    stateEnteredAt: 0,
    lastTurnDurationMs: null,
    derivedAtMs: 0,
    cumulativeMs: { idle: 0, starting: 0, running: 0, waiting_for_user: 0, failed: 0 },
    ...overrides,
  }
}

describe("sessionTimingReadout", () => {
  test("names each number the header shows, in the order it shows them", () => {
    const lines = sessionTimingReadout("running", timings({ stateEnteredAt: 10 * MINUTE, derivedAtMs: 12 * MINUTE, lastTurnDurationMs: 45_000 }))
    expect(lines).toEqual([
      "Running for 2:00",
      "12m since this stretch of work began",
      "Last turn took 45s",
    ])
  })

  test("leaves out a number the header does not show", () => {
    expect(sessionTimingReadout("idle", timings({ derivedAtMs: 5_000 }))).toEqual(["Idle for 0:05"])
  })

  test("the stretch of work is shown only once it is at least a second older than the current state", () => {
    expect(sessionTotalAddsTime(timings({ stateEnteredAt: 999 }))).toBe(false)
    expect(sessionTotalAddsTime(timings({ stateEnteredAt: 1_000 }))).toBe(true)
  })
})
