import type { JsonObject, JsonValue } from "#shared/json.ts"
import type { McpSource, McpSourcesSnapshot } from "#shared/mcp-sources/types.ts"
import type { McpServerConfig } from "#shared/types.ts"
import type { Lifetime } from "#server/lifetime.ts"
import type { AppSettingsManager } from "#server/app-settings.ts"
import type { InboundDeliveryAgent, InboundDeliveryStore } from "#server/inbound/deliver-inbound.ts"
import { deliverInbound } from "#server/inbound/deliver-inbound.ts"
import type { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import { resolveMcpBearer } from "#server/mcp-bearer.ts"
import type { BusSink } from "#server/service-bus/service-bus.ts"
import { createMcpSourceConnector } from "#server/mcp-sources/mcp-source-client.adapter.ts"
import { createFileMcpSourceCursorStore } from "#server/mcp-sources/mcp-source-cursor-store.adapter.ts"
import { McpSourceRunner, type McpSourceClock } from "#server/mcp-sources/mcp-source-runner.ts"

export interface McpSourcesRuntime {
  snapshot(): McpSourcesSnapshot
  onStatus(listener: () => void): () => void
  sources(): readonly McpSource[]
  callTool(sourceId: string, name: string, args: JsonObject): Promise<JsonValue>
  rememberKey(sourceId: string, key: string): void
}

export type McpSourcesTopic = Pick<McpSourcesRuntime, "snapshot" | "onStatus">

const realClock: McpSourceClock = {
  now: () => Date.now(),
  random: () => Math.random(),
  sleep: (ms, signal) =>
    new Promise<void>((resolve) => {
      if (signal.aborted) {
        resolve()
        return
      }
      const timer = setTimeout(resolve, ms)
      signal.addEventListener("abort", () => {
        clearTimeout(timer)
        resolve()
      }, { once: true })
    }),
}

export type McpSourceRunnerPort = Pick<McpSourceRunner, "reconcile" | "statuses" | "onStatus" | "stop" | "callTool" | "rememberKey">

export interface McpSourcesSettings {
  getSnapshot(): { mcpSources: readonly McpSource[]; customMcpServers: readonly McpServerConfig[] }
  onChange(listener: () => void): () => void
}

export function runMcpSources(
  runner: McpSourceRunnerPort,
  appSettings: McpSourcesSettings,
  lifetime: Pick<Lifetime, "defer">,
): McpSourcesRuntime {
  const reconcile = (): Promise<void> => {
    const { mcpSources, customMcpServers } = appSettings.getSnapshot()
    return runner.reconcile(mcpSources, customMcpServers)
  }
  void reconcile()
  const unsubscribe = appSettings.onChange(() => {
    void reconcile()
  })
  lifetime.defer("teardown", async () => {
    unsubscribe()
    await runner.stop()
  })
  return {
    snapshot: () => ({ sources: runner.statuses() }),
    onStatus: (listener) => runner.onStatus(listener),
    sources: () => appSettings.getSnapshot().mcpSources,
    callTool: (sourceId, name, args) => runner.callTool(sourceId, name, args),
    rememberKey: (sourceId, key) => { runner.rememberKey(sourceId, key) },
  }
}

export function startMcpSources(
  appSettings: AppSettingsManager,
  store: InboundDeliveryStore & { dataDir: string },
  agent: InboundDeliveryAgent,
  bus: BusSink,
  inbox: InboxRegistry,
  lifetime: Pick<Lifetime, "defer">,
): McpSourcesRuntime {
  const runner = new McpSourceRunner(
    createMcpSourceConnector(),
    createFileMcpSourceCursorStore(store.dataDir),
    (server) => resolveMcpBearer(server, appSettings),
    (delivery) => deliverInbound(store, agent, bus, inbox, delivery),
    realClock,
  )
  return runMcpSources(runner, appSettings, lifetime)
}
