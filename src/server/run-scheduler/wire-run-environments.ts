import type { RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { AgentCoordinatorArgs } from "#server/agent-coordinator-types.ts"
import { claudeCloudCli } from "#server/cloud-runs/cloud-cli.adapter.ts"
import { createCloudRuns } from "#server/cloud-runs/cloud-runs.ts"
import type { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import { readClaudeQuota } from "#server/run-quotas/claude-quota.adapter.ts"
import { codexQuotaReader } from "#server/run-quotas/codex-quota.ts"
import { RunQuotas } from "#server/run-quotas/run-quotas.ts"
import type { EventStore } from "#server/event-store.ts"
import { createChatWorktrees } from "#server/run-scheduler/chat-worktrees.ts"

export function wireRunEnvironments(
  store: EventStore,
  settings: () => { runEnvironments: readonly RunEnvironmentPublic[] },
  oauthPool: OAuthTokenPool,
): Pick<AgentCoordinatorArgs, "chatWorktrees" | "cloudRuns" | "runQuotas"> {
  return {
    chatWorktrees: createChatWorktrees(store, () => settings().runEnvironments),
    cloudRuns: createCloudRuns(store, claudeCloudCli),
    runQuotas: new RunQuotas({
      readers: { claude: readClaudeQuota, codex: codexQuotaReader(store.dataDir) },
      localRunsUseOtherAccount: (harness) => harness === "claude" && oauthPool.hasAnyToken(),
    }),
  }
}
