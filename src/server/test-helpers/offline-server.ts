import path from "node:path"
import { NoopAnalyticsReporter } from "#server/analytics.ts"
import { startKannaServer, type StartKannaServerOptions } from "#server/server.ts"
import { OFFLINE_AGENT_DEFAULTS } from "#server/test-helpers/offline-coordinator.ts"

export function startOfflineServer(options: StartKannaServerOptions & { dataDir: string }) {
  return startKannaServer({
    homeDir: path.join(options.dataDir, "home"),
    discoverProjects: () => [],
    analytics: NoopAnalyticsReporter,
    readPackageInventory: async () => ({ packages: [], errors: [], readAt: Date.now() }),
    ...options,
    agentOverrides: { ...OFFLINE_AGENT_DEFAULTS, ...options.agentOverrides },
  })
}
