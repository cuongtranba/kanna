import { McpServer, type AuthInfo } from "@modelcontextprotocol/server"
import type { SkillCatalog } from "@modelcontextprotocol/server/ext/skills"
import { APP_VERSION } from "#shared/branding.ts"
import type { ClientCommand, ServerEnvelope, SubscriptionTopic } from "#shared/protocol.ts"
import type { AppSettingsManager } from "#server/app-settings.ts"
import type { EventStore } from "#server/event-store.ts"
import type { RemoteMcpAuditSink } from "#server/remote-mcp/remote-mcp-audit.ts"
import type { DedupeStore } from "#server/remote-mcp/remote-mcp-dedupe.ts"
import type { EventDelivery } from "#server/remote-mcp/remote-mcp-event-delivery.ts"
import type { EventFeed } from "#server/remote-mcp/remote-mcp-event-feed.ts"
import { EVENTS_EXTENSION_KEY } from "#server/remote-mcp/remote-mcp-event-protocol.ts"
import { registerEventMethods } from "#server/remote-mcp/remote-mcp-events-methods.ts"
import { withEgressRedaction } from "#server/remote-mcp/remote-mcp-egress-redaction.ts"
import { REMOTE_MCP_INSTRUCTIONS } from "#server/remote-mcp/remote-mcp-instructions.ts"
import { registerKannaResources } from "#server/remote-mcp/remote-mcp-resources.ts"
import { createToolRegistrar } from "#server/remote-mcp/remote-mcp-tool-registrar.ts"
import { REMOTE_TOOLS } from "#server/remote-mcp/remote-mcp-tool-table.ts"

export interface RemoteMcpHost {
  dispatchCommand: (command: ClientCommand) => Promise<ServerEnvelope>
  readSnapshot: (topic: SubscriptionTopic) => ServerEnvelope
  refreshLocalProjects: () => Promise<void>
  store: EventStore
  appSettings: AppSettingsManager
  machineName: string
  publicOrigin: () => string | null
  era: "legacy" | "modern"
  authInfo?: AuthInfo
  audit: RemoteMcpAuditSink
  dedupe: DedupeStore
  eventFeed: EventFeed
  eventDelivery: EventDelivery
  pollIntervalMs?: number
  skills?: SkillCatalog | null
}

export function buildRemoteMcpServer(rawHost: RemoteMcpHost): McpServer {
  const host = withEgressRedaction(rawHost)
  const server = new McpServer({ name: "kanna", version: APP_VERSION }, { instructions: REMOTE_MCP_INSTRUCTIONS })
  const capabilities = { resources: { subscribe: true }, events: {}, extensions: { [EVENTS_EXTENSION_KEY]: {} } }
  server.server.registerCapabilities(capabilities)
  registerEventMethods(server, host)
  host.skills?.attach(server)
  const tools = createToolRegistrar(server, { era: host.era, authInfo: host.authInfo, audit: host.audit })
  for (const tool of REMOTE_TOOLS) tool.register(tools, host)
  registerKannaResources(server, host)
  return server
}
