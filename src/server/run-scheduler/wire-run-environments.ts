import type { RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { AgentCoordinatorArgs } from "#server/agent-coordinator-types.ts"
import { claudeCloudCli } from "#server/cloud-runs/cloud-cli.adapter.ts"
import { createCloudRuns } from "#server/cloud-runs/cloud-runs.ts"
import type { EventStore } from "#server/event-store.ts"
import { createChatWorktrees } from "#server/run-scheduler/chat-worktrees.ts"

export function wireRunEnvironments(
  store: EventStore,
  settings: () => { runEnvironments: readonly RunEnvironmentPublic[] },
): Pick<AgentCoordinatorArgs, "chatWorktrees" | "cloudRuns"> {
  return {
    chatWorktrees: createChatWorktrees(store, () => settings().runEnvironments),
    cloudRuns: createCloudRuns(store, claudeCloudCli),
  }
}
