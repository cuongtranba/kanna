import { McpServer, type AuthInfo } from "@modelcontextprotocol/server"
import type { SkillCatalog } from "@modelcontextprotocol/server/ext/skills"
import { APP_VERSION } from "#shared/branding.ts"
import type { ClientCommand, ServerEnvelope, SubscriptionTopic } from "#shared/protocol.ts"
import type { AppSettingsManager } from "#server/app-settings.ts"
import type { EventStore } from "#server/event-store.ts"
import type { RemoteMcpAuditSink } from "./remote-mcp-audit"
import type { DedupeStore } from "./remote-mcp-dedupe"
import type { EventDelivery } from "./remote-mcp-event-delivery"
import type { EventFeed } from "./remote-mcp-event-feed"
import { EVENTS_EXTENSION_KEY } from "./remote-mcp-event-protocol"
import { registerEventMethods } from "./remote-mcp-events-methods"
import { withEgressRedaction } from "./remote-mcp-egress-redaction"
import { REMOTE_MCP_INSTRUCTIONS } from "./remote-mcp-instructions"
import { registerKannaResources } from "./remote-mcp-resources"
import { createToolRegistrar } from "./remote-mcp-tool-registrar"
import { REMOTE_TOOLS } from "./remote-mcp-tool-table"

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
