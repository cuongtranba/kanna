import { describe, expect, test } from "vite-plus/test"
import { compactAutoContinueEvents } from "#server/auto-continue/compact.ts"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"
import { MAX_RECENT_CRON_RUNS } from "#shared/cron/types.ts"

const VERSION = 3 as const
const CHAT = "chat-1"

function loopArmed(scheduleId: string, timestamp: number): ChatAutomationEvent {
  return {
    v: VERSION,
    kind: "loop_armed",
    timestamp,
    chatId: CHAT,
    scheduleId,
    subagentId: "sub-1",
    prompt: "loop prompt",
    verifyCommand: "bun test",
    workdirAbs: "/tmp",
  }
}

function cronSkipped(index: number): ChatAutomationEvent {
  return {
    v: VERSION,
    kind: "cron_run_skipped",
    timestamp: 100 + index,
    chatId: CHAT,
    scheduleId: "job-1",
    reason: "chat_busy",
  }
}

describe("compactAutoContinueEvents", () => {
  test("keeps only the live loop arm and the newest cron runs", () => {
    const skipped = Array.from({ length: 80 }, (_unused, index) => cronSkipped(index))

    expect(compactAutoContinueEvents([loopArmed("la-1", 1), loopArmed("la-2", 2), ...skipped])).toEqual([
      loopArmed("la-2", 2),
      ...skipped.slice(-MAX_RECENT_CRON_RUNS),
    ])
  })

  test("leaves a short log untouched", () => {
    const log = [loopArmed("la-1", 1)]

    expect(compactAutoContinueEvents([...log])).toEqual(log)
  })
})
