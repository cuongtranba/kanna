import { describe, expect, test } from "vite-plus/test"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { isJsonObject, safeJsonParse, type JsonValue } from "#shared/json.ts"
import type { QuotaWindow } from "#shared/run-environments/wait-reason.ts"
import type { StdioProcess } from "#server/stdio-process.ts"
import { claudeQuotaWindows } from "#server/run-quotas/claude-quota.ts"
import { codexQuotaReader } from "#server/run-quotas/codex-quota.ts"
import { QUOTA_TTL_MS, RunQuotas, type QuotaReader } from "#server/run-quotas/run-quotas.ts"

const WEEK_END = Date.parse("2027-01-04T21:00:00Z")

function quotas(claude: QuotaReader, localRunsUseOtherAccount = false) {
  const state = { clock: 1_000 }
  const claudeQuota = new RunQuotas({
    readers: { claude },
    localRunsUseOtherAccount: () => localRunsUseOtherAccount,
    now: () => state.clock,
  })
  const nextReading = async () => {
    const changed = Promise.withResolvers<void>()
    const stop = claudeQuota.onChange(() => { changed.resolve() })
    claudeQuota.signedInAccount("claude")
    await changed.promise
    stop()
  }
  return { quotas: claudeQuota, state, nextReading }
}

function codexAnswering(answers: Readonly<Record<string, JsonValue>>): StdioProcess {
  const stdout = new PassThrough()
  const stdin = new PassThrough()
  stdin.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString().split("\n")) {
      const message = safeJsonParse(line)
      if (!isJsonObject(message) || typeof message.method !== "string") continue
      const result = answers[message.method]
      if (result !== undefined) stdout.write(`${JSON.stringify({ id: message.id ?? null, result })}\n`)
    }
  })
  return Object.assign(new EventEmitter(), { stdin, stdout, stderr: new PassThrough(), kill: () => {} })
}

describe("provider quota", () => {
  test("Claude's usage report gives the account windows and leaves out per-model limits", () => {
    const report = {
      type: "assistant",
      usage_report: {
        rate_limits: {
          limits: [
            { kind: "session", percent: 62, resets_at: null },
            { kind: "weekly_all", percent: 3, resets_at: "2027-01-04T21:00:00+00:00" },
            { kind: "weekly_scoped", percent: 97, resets_at: "2027-01-04T21:00:00+00:00" },
          ],
        },
      },
    }
    expect(claudeQuotaWindows(`{"type":"system"}\n${JSON.stringify(report)}\n`)).toEqual([
      { id: "fiveHour", usedPercent: 62, resetsAt: null },
      { id: "weekly", usedPercent: 3, resetsAt: WEEK_END },
    ])
  })

  test("Codex windows are told apart by their length, not by primary and secondary", async () => {
    const read = codexQuotaReader("/tmp", () => codexAnswering({
      initialize: {},
      "account/rateLimits/read": {
        rateLimits: { primary: { usedPercent: 6, windowDurationMins: 10_080, resetsAt: WEEK_END / 1000 }, secondary: null },
      },
    }))
    expect(await read()).toEqual([{ id: "weekly", usedPercent: 6, resetsAt: WEEK_END }])
  })

  test("a failed read keeps the last figure, and a window that has reset is no longer reported", async () => {
    const answers: (readonly QuotaWindow[] | Error)[] = [[{ id: "weekly", usedPercent: 90, resetsAt: WEEK_END }], new Error("signed out")]
    const { quotas: claude, state, nextReading } = quotas(async () => {
      const answer = answers.shift() ?? new Error("no more answers")
      if (answer instanceof Error) throw answer
      return answer
    })
    await nextReading()
    expect(claude.signedInAccount("claude")).toEqual([{ id: "weekly", usedPercent: 90, resetsAt: WEEK_END }])

    state.clock += QUOTA_TTL_MS
    await nextReading()
    expect(claude.signedInAccount("claude")).toHaveLength(1)

    state.clock = WEEK_END
    expect(claude.signedInAccount("claude")).toEqual([])
  })

  test("the signed-in account's figure does not hold local runs that use the token pool", async () => {
    const { quotas: claude, nextReading } = quotas(async () => [{ id: "weekly", usedPercent: 90, resetsAt: null }], true)
    await nextReading()
    expect(claude.covering("claude", "local")).toEqual([])
    expect(claude.covering("claude", "cloud")).toHaveLength(1)
  })
})
