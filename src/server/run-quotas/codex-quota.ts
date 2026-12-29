import type { QuotaWindow, QuotaWindowId } from "#shared/run-environments/wait-reason.ts"
import type { RateLimitWindow } from "#server/codex-app-server-protocol.ts"
import type { SpawnCodexAppServer } from "#server/codex-app-server.ts"
import { CodexOneShotRpc } from "#server/codex-one-shot-rpc.ts"
import { RATE_LIMITS_READ, rateLimitSnapshotOf } from "#server/codex-rate-limits.ts"
import { defaultSpawnCodexAppServer } from "#server/codex-spawn.adapter.ts"
import type { QuotaReader } from "#server/run-quotas/run-quotas.ts"

const READ_TIMEOUT_MS = 20_000

const WINDOW_BY_MINUTES: ReadonlyMap<number | null | undefined, QuotaWindowId> = new Map([
  [5 * 60, "fiveHour"],
  [7 * 24 * 60, "weekly"],
])

function windowOf(limit: RateLimitWindow | null | undefined): QuotaWindow[] {
  const id = WINDOW_BY_MINUTES.get(limit?.windowDurationMins)
  if (!limit || !id) return []
  return [{ id, usedPercent: limit.usedPercent, resetsAt: typeof limit.resetsAt === "number" ? limit.resetsAt * 1000 : null }]
}

export function codexQuotaReader(cwd: string, spawnProcess: SpawnCodexAppServer = defaultSpawnCodexAppServer): QuotaReader {
  return async () => {
    const rpc = new CodexOneShotRpc(spawnProcess(cwd, {}))
    const timer = setTimeout(() => rpc.close(), READ_TIMEOUT_MS)
    try {
      await rpc.handshake()
      const snapshot = rateLimitSnapshotOf(await rpc.request(RATE_LIMITS_READ, null))
      return [snapshot?.primary, snapshot?.secondary].flatMap(windowOf)
    } finally {
      clearTimeout(timer)
      rpc.close()
    }
  }
}
