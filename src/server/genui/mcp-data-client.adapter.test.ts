import { expect, test } from "vite-plus/test"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { existsSync, readFileSync } from "node:fs"
import { rm } from "node:fs/promises"
import { createMcpDataClient } from "#server/genui/mcp-data-client.adapter.ts"
import { isJsonObject, safeJsonParse, type JsonObject } from "#shared/json.ts"
import type { McpServerConfig } from "#shared/mcp-types.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"

const stubDir = join(tmpdir(), `mcp-data-client-${process.pid}`)
const pidFile = join(stubDir, "child.pid")
const stubPath = join(stubDir, "silent-stub.mjs")

const SILENT_STUB_SCRIPT = `
import { writeFileSync } from "node:fs"
writeFileSync(${JSON.stringify(pidFile)}, String(process.pid))
setInterval(() => {}, 1000)
`

const baseFields = {
  id: "id",
  name: "test",
  enabled: true,
  createdAt: "",
  updatedAt: "",
  lastTest: { status: "untested" },
} as const

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test("the genui MCP client ends the server session when the idle pool closes it", async () => {
  const sessionId = "session-1"
  const deletes: (string | null)[] = []
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      if (request.method === "DELETE") {
        deletes.push(request.headers.get("mcp-session-id"))
        return new Response(null, { status: 200 })
      }
      if (request.method === "GET") return new Response(null, { status: 405 })
      const body = safeJsonParse(await request.text())
      if (body === null || !isJsonObject(body)) return new Response(null, { status: 400 })
      if (body.id === undefined) return new Response(null, { status: 202 })
      const reply = (result: JsonObject) =>
        Response.json({ jsonrpc: "2.0", id: body.id, result }, { headers: { "mcp-session-id": sessionId } })
      if (body.method === "initialize") {
        return reply({
          protocolVersion: "2025-11-25",
          capabilities: { tools: {} },
          serverInfo: { name: "session-stub", version: "1.0.0" },
        })
      }
      if (body.method === "tools/list") return reply({ tools: [] })
      return reply({})
    },
  })
  try {
    const config: McpServerConfig = {
      ...baseFields,
      transport: "http",
      url: `http://127.0.0.1:${server.port}/mcp`,
      headers: {},
    }
    const client = createMcpDataClient(async () => undefined, { callTimeoutMs: 5_000, idleCloseMs: 50 })
    await client.listTools(config)
    await waitFor(() => deletes.length > 0, 5_000, "the session DELETE")
    expect(deletes).toEqual([sessionId])
  } finally {
    await server.stop(true)
  }
}, 15_000)

test("the genui MCP client kills a stdio server that never finishes the handshake", async () => {
  await Bun.write(stubPath, SILENT_STUB_SCRIPT)
  try {
    const config: McpServerConfig = {
      ...baseFields,
      transport: "stdio",
      command: process.execPath,
      args: [stubPath],
      env: {},
    }
    const client = createMcpDataClient(async () => undefined, { callTimeoutMs: 300, idleCloseMs: 60_000 })
    const result = await client.callTool(config, "ping", {})
    if (result.ok) throw new Error("expected the call to fail")
    expect(result.message).toContain("timed out")
    await waitFor(() => existsSync(pidFile), 5_000, "the stub pid file")
    const pid = Number(readFileSync(pidFile, "utf8"))
    await waitFor(() => !isAlive(pid), 5_000, "the stdio child to exit")
    expect(isAlive(pid)).toBe(false)
  } finally {
    await rm(stubDir, { recursive: true, force: true })
  }
}, 15_000)
