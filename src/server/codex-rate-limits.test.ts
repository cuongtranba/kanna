import { describe, expect, test } from "vite-plus/test"
import type { JsonValue } from "#shared/json.ts"
import { AsyncQueue } from "#server/async-queue.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import { CodexRateLimits, usageLimitResetAt, type CodexRequest } from "#server/codex-rate-limits.ts"

const RESETS_AT = 1_797_200_000

function drained(queue: AsyncQueue<HarnessEvent>): Promise<HarnessEvent[]> {
  queue.finish()
  return Array.fromAsync(queue)
}

function recordingRequest(answer: () => Promise<JsonValue>): { request: CodexRequest; methods: string[] } {
  const methods: string[] = []
  return {
    methods,
    request: (method) => {
      methods.push(method)
      return answer()
    },
  }
}

describe("CodexRateLimits", () => {
  test("gives up on account/rateLimits/read after the timeout and reports no reset", async () => {
    const { request, methods } = recordingRequest(() => new Promise<JsonValue>(() => {}))
    const limits = new CodexRateLimits(request, 10)
    const queue = new AsyncQueue<HarnessEvent>()

    await limits.reportUsageLimit(queue, "usageLimitExceeded")

    expect(methods).toEqual(["account/rateLimits/read"])
    expect(await drained(queue)).toEqual([])
  })

  test("reads the limits once for a turn however many failures report the usage limit", async () => {
    const { request, methods } = recordingRequest(async () => ({
      rateLimits: { primary: { usedPercent: 100, resetsAt: RESETS_AT } },
    }))
    const limits = new CodexRateLimits(request)
    const queue = new AsyncQueue<HarnessEvent>()

    await Promise.all([
      limits.reportUsageLimit(queue, "usageLimitExceeded"),
      limits.reportUsageLimit(queue, "usageLimitExceeded"),
    ])

    expect(methods).toHaveLength(1)
    expect(await drained(queue)).toEqual([{ type: "rate_limit", rateLimit: { resetAt: RESETS_AT * 1000, tz: "system" } }])
  })

  test("reports again for the next turn", async () => {
    const limits = new CodexRateLimits(async () => null)
    limits.observe({
      method: "account/rateLimits/updated",
      params: { rateLimits: { primary: { usedPercent: 100, resetsAt: RESETS_AT } } },
    })
    const first = new AsyncQueue<HarnessEvent>()
    const second = new AsyncQueue<HarnessEvent>()

    await limits.reportUsageLimit(first, "usageLimitExceeded")
    await limits.reportUsageLimit(second, "usageLimitExceeded")

    expect(await drained(first)).toHaveLength(1)
    expect(await drained(second)).toHaveLength(1)
  })

  test("leaves other notifications to the manager", () => {
    const limits = new CodexRateLimits(async () => null)

    expect(limits.observe({ method: "thread/compacted", params: { threadId: "t", turnId: "u" } })).toBe(false)
  })
})

describe("usageLimitResetAt", () => {
  test.each([
    ["workspace_owner_credits_depleted"],
    ["workspaceMemberCreditsDepleted"],
  ])("has no reset when %s", (rateLimitReachedType) => {
    expect(usageLimitResetAt({ primary: { usedPercent: 100, resetsAt: RESETS_AT }, rateLimitReachedType })).toBeNull()
  })

  test("uses an exhausted window when the reached type names a time window", () => {
    expect(usageLimitResetAt({ primary: { usedPercent: 100, resetsAt: RESETS_AT }, rateLimitReachedType: "rate_limit_reached" }))
      .toBe(RESETS_AT * 1000)
  })

  test("has no reset when no window is exhausted", () => {
    expect(usageLimitResetAt({ primary: { usedPercent: 99, resetsAt: RESETS_AT }, secondary: null })).toBeNull()
  })
})
