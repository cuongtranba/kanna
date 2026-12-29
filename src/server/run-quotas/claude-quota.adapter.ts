import { homedir } from "node:os"
import { claudeCommand, signedInCliEnv } from "#server/signed-in-claude.adapter.ts"
import { spawnCapture } from "#server/process-utils.adapter.ts"
import { claudeQuotaWindows } from "#server/run-quotas/claude-quota.ts"
import type { QuotaReader } from "#server/run-quotas/run-quotas.ts"

const USAGE_TIMEOUT_MS = 30_000

export const readClaudeQuota: QuotaReader = async () => {
  const run = await spawnCapture(
    claudeCommand(
      "-p", "/usage", "--output-format", "stream-json", "--verbose",
      "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config",
    ),
    { cwd: homedir(), env: signedInCliEnv(), signal: AbortSignal.timeout(USAGE_TIMEOUT_MS) },
  )
  return claudeQuotaWindows(run.stdout)
}
