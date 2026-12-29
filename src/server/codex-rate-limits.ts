import { isJsonObject, type JsonValue } from "#shared/json.ts"
import { toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { CodexErrorInfo } from "#shared/codex-error-classification.ts"
import type { AsyncQueue } from "#server/async-queue.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import type { RateLimitSnapshot, RateLimitWindow, ServerNotification } from "#server/codex-app-server-protocol.ts"

export const RATE_LIMITS_READ_TIMEOUT_MS = 5_000

export const RATE_LIMITS_READ = "account/rateLimits/read"

const EXHAUSTED_PERCENT = 100

const CREDITS_DEPLETED = /credits_?depleted$/i

export type CodexRequest = (method: string) => Promise<JsonValue>

interface UsageLimitReport {
  queue: AsyncQueue<HarnessEvent>
  done: Promise<void>
}

export class CodexRateLimits {
  private snapshot: RateLimitSnapshot | null = null
  private report: UsageLimitReport | null = null

  constructor(
    private readonly request: CodexRequest,
    private readonly readTimeoutMs: number = RATE_LIMITS_READ_TIMEOUT_MS,
  ) {}

  observe(notification: ServerNotification): boolean {
    if (notification.method !== "account/rateLimits/updated") return false
    this.snapshot = notification.params.rateLimits
    return true
  }

  reportUsageLimit(queue: AsyncQueue<HarnessEvent>, errorInfo: CodexErrorInfo | null | undefined): Promise<void> {
    if (errorInfo !== "usageLimitExceeded") return Promise.resolve()
    if (this.report?.queue !== queue) this.report = { queue, done: this.pushReset(queue) }
    return this.report.done
  }

  private async pushReset(queue: AsyncQueue<HarnessEvent>): Promise<void> {
    const snapshot = this.snapshot ?? await this.read()
    const resetAt = snapshot === null ? null : usageLimitResetAt(snapshot)
    if (resetAt !== null) queue.push({ type: "rate_limit", rateLimit: { resetAt, tz: "system" } })
  }

  private async read(): Promise<RateLimitSnapshot | null> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), this.readTimeoutMs)
    })
    try {
      const response = await Promise.race([this.request(RATE_LIMITS_READ), timeout])
      return rateLimitSnapshotOf(response)
    } catch (error) {
      log.warn("[kanna/codex] account/rateLimits/read failed; the usage limit gets no resume time:", toError(error).message)
      return null
    } finally {
      clearTimeout(timer)
    }
  }
}

export function usageLimitResetAt(snapshot: RateLimitSnapshot): number | null {
  const reachedType = snapshot.rateLimitReachedType
  if (typeof reachedType === "string" && CREDITS_DEPLETED.test(reachedType)) return null
  const resets = [snapshot.primary, snapshot.secondary].flatMap(exhaustedResetSeconds)
  return resets.length === 0 ? null : Math.max(...resets) * 1000
}

function exhaustedResetSeconds(window: RateLimitWindow | null | undefined): number[] {
  if (!window || !(window.usedPercent >= EXHAUSTED_PERCENT)) return []
  return typeof window.resetsAt === "number" && Number.isFinite(window.resetsAt) ? [window.resetsAt] : []
}

export function rateLimitSnapshotOf(response: JsonValue): RateLimitSnapshot | null {
  const value = isJsonObject(response) ? response.rateLimits : null
  if (!isJsonObject(value)) return null
  return {
    primary: rateLimitWindowOf(value.primary),
    secondary: rateLimitWindowOf(value.secondary),
    rateLimitReachedType: typeof value.rateLimitReachedType === "string" ? value.rateLimitReachedType : null,
  }
}

function rateLimitWindowOf(value: JsonValue | undefined): RateLimitWindow | null {
  if (value === undefined || !isJsonObject(value) || typeof value.usedPercent !== "number") return null
  return {
    usedPercent: value.usedPercent,
    resetsAt: typeof value.resetsAt === "number" ? value.resetsAt : null,
    windowDurationMins: typeof value.windowDurationMins === "number" ? value.windowDurationMins : null,
  }
}
