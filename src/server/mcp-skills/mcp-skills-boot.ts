import type { McpServerConfig } from "#shared/mcp-types.ts"
import type { AppSettingsSnapshot } from "#shared/app-settings-types.ts"
import { localCommandsForCwd, type SlashCommandsDeps } from "#server/claude-slash-commands.ts"
import { resolveChatCwd, type ChatCwdStore } from "#server/claude-session-config.ts"
import type { ResolveCustomMcpServers } from "#server/claude-session-config-helpers.ts"
import { mcpServerKey } from "#server/genui/dataset-ports.ts"
import type { Lifetime } from "#server/lifetime.ts"
import { createMcpSkillAccess, type McpSkillAccess } from "#server/mcp-skills/mcp-skill-access.ts"
import { createMcpSkillClient } from "#server/mcp-skills/mcp-skill-client.adapter.ts"
import { McpSkillHost, type McpSkillClock } from "#server/mcp-skills/mcp-skill-host.ts"
import type { McpSkillPort } from "#server/mcp-skills/mcp-skill-port.ts"

const realClock: McpSkillClock = {
  now: () => Date.now(),
  after: (delayMs, run) => {
    const timer = setTimeout(run, delayMs)
    return () => clearTimeout(timer)
  },
}

export interface McpSkillsBootArgs {
  appSettings: {
    getSnapshot(): Pick<AppSettingsSnapshot, "customMcpServers">
    onChange(listener: () => void): () => void
  }
  resolveServers: ResolveCustomMcpServers
  store: ChatCwdStore
  slashSources: Pick<SlashCommandsDeps, "localCatalog" | "cliCommands">
  onChange: () => void
  lifetime: Pick<Lifetime, "defer">
  port?: McpSkillPort
}

function serversSignature(servers: readonly McpServerConfig[]): string {
  return servers.map((server) => `${mcpServerKey(server)}\u0001${String(server.enabled)}\u0001${String(server.skills)}`).join("\u0002")
}

export function startMcpSkills(args: McpSkillsBootArgs): McpSkillAccess {
  const port = args.port ?? createMcpSkillClient()
  const host = new McpSkillHost({
    port,
    servers: async () => (await args.resolveServers()).servers,
    clock: realClock,
  })
  const reservedNames = (chatId: string) => {
    const cwd = resolveChatCwd(args.store, chatId)
    const sources = cwd === undefined ? { ...args.slashSources, localCatalog: null } : args.slashSources
    return new Set(localCommandsForCwd(sources, cwd ?? "").map((command) => command.name.toLowerCase()))
  }
  let lastSignature = serversSignature(args.appSettings.getSnapshot().customMcpServers)
  void host.refresh()
  const stopSettings = args.appSettings.onChange(() => {
    const next = serversSignature(args.appSettings.getSnapshot().customMcpServers)
    if (next === lastSignature) return
    lastSignature = next
    void host.refresh()
  })
  const stopChange = host.onChange(args.onChange)
  args.lifetime.defer("teardown", async () => {
    stopSettings()
    stopChange()
    await port.close()
  })
  return createMcpSkillAccess(host, reservedNames)
}
