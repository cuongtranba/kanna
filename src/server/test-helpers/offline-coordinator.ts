import { AgentCoordinator } from "#server/agent-coordinator.ts"
import type { AgentCoordinatorArgs } from "#server/agent-coordinator-types.ts"
import { normalizeLlmProviderSnapshot } from "#server/llm-provider.ts"
import { failingClaudeSession } from "#server/test-helpers/failing-claude-session.ts"

export const OFFLINE_AGENT_DEFAULTS = {
  generateTitle: async () => ({ title: null, usedFallback: true, failureMessage: null }),
  startClaudeSession: failingClaudeSession("this test did not provide a Claude session"),
} satisfies Partial<AgentCoordinatorArgs>

export function createOfflineCoordinator(args: AgentCoordinatorArgs): AgentCoordinator {
  return new AgentCoordinator({
    ...OFFLINE_AGENT_DEFAULTS,
    readLlmProvider: async () => normalizeLlmProviderSnapshot(undefined),
    ...args,
  })
}
