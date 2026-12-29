import { isJsonObject, safeJsonParse, type JsonValue } from "#shared/json.ts"
import type { QuotaWindow, QuotaWindowId } from "#shared/run-environments/wait-reason.ts"

const WINDOW_BY_LIMIT_KIND: ReadonlyMap<JsonValue | undefined, QuotaWindowId> = new Map([
  ["session", "fiveHour"],
  ["weekly_all", "weekly"],
])

function windowOf(limit: JsonValue): QuotaWindow[] {
  if (!isJsonObject(limit) || typeof limit.percent !== "number") return []
  const id = WINDOW_BY_LIMIT_KIND.get(limit.kind)
  if (!id) return []
  const resetsAt = typeof limit.resets_at === "string" ? Date.parse(limit.resets_at) : Number.NaN
  return [{ id, usedPercent: limit.percent, resetsAt: Number.isFinite(resetsAt) ? resetsAt : null }]
}

export function claudeQuotaWindows(streamJson: string): QuotaWindow[] {
  for (const line of streamJson.split("\n")) {
    const message = safeJsonParse(line)
    if (!isJsonObject(message) || !isJsonObject(message.usage_report)) continue
    const rateLimits = message.usage_report.rate_limits
    return isJsonObject(rateLimits) && Array.isArray(rateLimits.limits) ? rateLimits.limits.flatMap(windowOf) : []
  }
  throw new Error("/usage printed no usage report")
}
