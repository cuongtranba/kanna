import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills"
import { APP_VERSION } from "#shared/branding.ts"
import { log } from "#shared/log.ts"
import { DEFAULT_MCP_POOL_TIMING, createMcpClientPool, type McpPoolTiming } from "#server/mcp-client-pool.ts"
import { buildSourceTransport } from "#server/mcp-sources/mcp-source-client.adapter.ts"
import type { McpSkillPort } from "#server/mcp-skills/mcp-skill-port.ts"

export function createMcpSkillClient(timing: McpPoolTiming = DEFAULT_MCP_POOL_TIMING): McpSkillPort {
  const pool = createMcpClientPool<SkillsClient>(
    "mcp-skills",
    async (server) => {
      if (server.transport === "ws") throw new Error("skills need http, sse or stdio")
      const client = new Client({ name: "kanna-skills", version: APP_VERSION })
      const transport = buildSourceTransport(server, undefined)
      return {
        handshake: client.connect(transport).then(() => new SkillsClient(client, { skipInvalid: true })),
        terminator: transport instanceof StreamableHTTPClientTransport ? transport : null,
        close: () => client.close(),
      }
    },
    timing,
  )

  return {
    discover: (server) =>
      pool.use(server, async (skills) => {
        if (!skills.supported) return { supported: false, directoryRead: false, skills: [] }
        const listing = await skills.list()
        if (listing.invalid.length > 0) {
          log.warn("[kanna/mcp-skills] server listed invalid skill entries", { server: server.name, count: listing.invalid.length })
        }
        return { supported: true, directoryRead: skills.directoryRead, skills: listing.skills, ttlMs: listing.ttlMs }
      }),
    get: (server, uri) => pool.use(server, async (skills) => (await skills.get(uri)).skill),
    read: (server, skill, ref) => pool.use(server, (skills) => skills.read(skill, ref)),
    readDirectory: (server, uri) => pool.use(server, async (skills) => (await skills.readDirectory(uri)).resources),
    close: async () => pool.closeAll(),
  }
}
