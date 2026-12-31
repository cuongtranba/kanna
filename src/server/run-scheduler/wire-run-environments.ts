import type { AgentCoordinatorArgs } from "#server/agent-coordinator-types.ts"
import type { AppSettingsManager } from "#server/app-settings.ts"
import { isBypassPermissionsAllowed } from "#server/claude-bypass-permissions.adapter.ts"
import { createClaudeCloudCli } from "#server/cloud-runs/cloud-cli.adapter.ts"
import { createCloudRuns } from "#server/cloud-runs/cloud-runs.ts"
import type { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import { readClaudeQuota } from "#server/run-quotas/claude-quota.adapter.ts"
import { codexQuotaReader } from "#server/run-quotas/codex-quota.ts"
import { RunQuotas } from "#server/run-quotas/run-quotas.ts"
import type { EventStore } from "#server/event-store.ts"
import { createChatWorktrees } from "#server/run-scheduler/chat-worktrees.ts"

export function wireRunEnvironments(
  store: EventStore,
  appSettings: Pick<AppSettingsManager, "getSnapshot" | "onChange">,
  oauthPool: OAuthTokenPool,
): Pick<AgentCoordinatorArgs, "onAppSettingsChange" | "chatWorktrees" | "cloudRuns" | "runQuotas"> {
  return {
    onAppSettingsChange: (listener) => { appSettings.onChange(listener) },
    chatWorktrees: createChatWorktrees(store, () => appSettings.getSnapshot().runEnvironments),
    cloudRuns: createCloudRuns(store, createClaudeCloudCli(), isBypassPermissionsAllowed),
    runQuotas: new RunQuotas({
      readers: { claude: readClaudeQuota, codex: codexQuotaReader(store.dataDir) },
      localRunsUseOtherAccount: (harness) => harness === "claude" && oauthPool.hasAnyToken(),
    }),
  }
}
