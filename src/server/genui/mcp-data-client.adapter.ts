import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js"
import { toError } from "#shared/errors.ts"
import { jsonValueSchema } from "#shared/genui/json-schema.ts"
import type { JsonObject } from "#shared/json.ts"
import type { McpServerConfig } from "#shared/mcp-types.ts"
import { DEFAULT_MCP_POOL_TIMING, createMcpClientPool, type McpPoolTiming } from "#server/mcp-client-pool.ts"
import { buildTransport } from "#server/mcp-validator.ts"
import type { McpDataClient, McpToolDescriptor, McpToolResult } from "#server/genui/dataset-ports.ts"

export function createMcpDataClient(
  bearerFor: (server: McpServerConfig) => Promise<string | undefined>,
  timing: McpPoolTiming = DEFAULT_MCP_POOL_TIMING,
): McpDataClient {
  const pool = createMcpClientPool<Client>(
    "genui",
    async (server) => {
      const client = new Client({ name: "kanna-genui", version: "1.0.0" }, { capabilities: {} })
      const transport = buildTransport(server, await bearerFor(server))
      return {
        handshake: client.connect(transport).then(() => client),
        terminator: transport instanceof StreamableHTTPClientTransport ? transport : null,
        close: () => client.close(),
      }
    },
    timing,
  )

  return {
    listTools: async (server): Promise<McpToolDescriptor[]> =>
      await pool.use(server, async (client) => {
        const listed = await client.listTools()
        return listed.tools.map((tool) => ({ name: tool.name, readOnly: tool.annotations?.readOnlyHint === true }))
      }),

    callTool: async (server, tool, args: JsonObject): Promise<McpToolResult> => {
      try {
        return await pool.use(server, async (client) => {
          const raw = await client.callTool({ name: tool, arguments: args })
          const result = CallToolResultSchema.safeParse(raw)
          if (!result.success) return { ok: false, message: `${tool} returned an unrecognised result` }
          const text = result.data.content
            .flatMap((block) => (block.type === "text" ? [block.text] : []))
            .join("\n")
          if (result.data.isError) return { ok: false, message: text || `${tool} reported an error` }
          const structured = jsonValueSchema.safeParse(result.data.structuredContent)
          if (result.data.structuredContent !== undefined && structured.success) return { ok: true, value: structured.data }
          return { ok: true, value: text }
        })
      } catch (error) {
        return { ok: false, message: toError(error).message }
      }
    },
  }
}
