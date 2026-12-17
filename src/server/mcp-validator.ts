import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { StreamableHTTPClientTransport, StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js"
import { WebSocketClientTransport } from "@modelcontextprotocol/sdk/client/websocket.js"
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js"
import type { McpServerConfig, McpServerTestResult } from "#shared/types.ts"
import { toError } from "#shared/errors.ts"
import { nonEmptyStringField, objectField, parseJsonObject } from "#shared/json.ts"
import { projectProcessEnv } from "#server/project-process-env.ts"

const DEFAULT_TIMEOUT_MS = 10_000
const TERMINATE_TIMEOUT_MS = 3000

export interface SessionTerminator {
  terminateSession(): Promise<void>
}

export async function terminateQuietly(terminator: SessionTerminator | null): Promise<void> {
  if (terminator === null) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, TERMINATE_TIMEOUT_MS)
  })
  try {
    await Promise.race([terminator.terminateSession(), expired])
  } catch {
    return
  } finally {
    clearTimeout(timer)
  }
}

export interface ValidateMcpOptions {
  timeoutMs?: number
  bearer?: string
}

export function networkHeaders(
  config: Pick<Extract<McpServerConfig, { transport: "http" | "sse" | "ws" }>, "headers">,
  bearer: string | undefined,
): Record<string, string> {
  if (!bearer) return config.headers
  return { ...config.headers, Authorization: `Bearer ${bearer}` }
}

export function stdioEnv(config: Extract<McpServerConfig, { transport: "stdio" }>): Record<string, string> {
  const inherited = Object.entries(projectProcessEnv(process.env)).filter((entry): entry is [string, string] => entry[1] !== undefined)
  return { ...Object.fromEntries(inherited), ...config.env }
}

export async function validateMcpServer(
  config: McpServerConfig,
  opts: ValidateMcpOptions = {},
): Promise<McpServerTestResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
  let client: Client | null = null
  let transport: ReturnType<typeof buildTransport> | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let timedOut = false

  try {
    client = new Client({ name: "kanna-validator", version: "0.0.0" }, { capabilities: {} })
    transport = buildTransport(config, opts.bearer)

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true
        reject(new Error(`connection timed out after ${timeoutMs}ms`))
      }, timeoutMs)
    })

    await Promise.race([client.connect(transport), timeoutPromise])
    if (!client.getServerCapabilities()?.tools) {
      return { status: "ok", testedAt: new Date().toISOString(), toolCount: 0 }
    }
    const tools = await Promise.race([client.listTools(), timeoutPromise])
    return {
      status: "ok",
      testedAt: new Date().toISOString(),
      toolCount: Array.isArray(tools.tools) ? tools.tools.length : 0,
    }
  } catch (err) {
    return {
      status: "error",
      testedAt: new Date().toISOString(),
      message: formatError(toError(err), timeoutMs, config, timedOut),
    }
  } finally {
    if (timer) clearTimeout(timer)
    await terminateQuietly(transport instanceof StreamableHTTPClientTransport ? transport : null)
    if (client) {
      try {
        await client.close()
      } catch {
      }
    }
  }
}

export function buildTransport(config: McpServerConfig, bearer?: string) {
  switch (config.transport) {
    case "stdio":
      return new StdioClientTransport({
        command: config.command,
        args: config.args,
        env: stdioEnv(config),
        cwd: config.cwd,
      })
    case "http":
      return new StreamableHTTPClientTransport(new URL(config.url), {
        requestInit: { headers: networkHeaders(config, bearer) },
      })
    case "sse":
      return new SSEClientTransport(new URL(config.url), {
        requestInit: { headers: networkHeaders(config, bearer) },
      })
    case "ws":
      return new WebSocketClientTransport(new URL(config.url))
  }
}

function formatError(
  err: Error,
  timeoutMs: number,
  config: McpServerConfig,
  timedOut: boolean,
): string {
  if (timedOut) return `connection timed out after ${Math.round(timeoutMs / 1000)}s`

  const raw = err.message

  if (raw.toLowerCase().includes("timed out")) {
    return `connection timed out after ${Math.round(timeoutMs / 1000)}s`
  }

  if (config.transport === "stdio") {
    const methodNotFound = err instanceof McpError && err.code === ErrorCode.MethodNotFound
    if (!methodNotFound && (raw.includes("ENOENT") || raw.includes("ENOTDIR") || raw.toLowerCase().includes("not found"))) {
      return `command not found: ${config.command}`
    }
  } else {
    if (err instanceof StreamableHTTPError) {
      const code = err.code
      if (code === 401 || code === 403) return withServerReason("unauthorized (check headers/env)", raw)
      let host = "host"
      try {
        host = new URL(config.url).host
      } catch {
      }
      return withServerReason(`HTTP ${code} from ${host}`, raw)
    }

    const m = raw.match(/\b(\d{3})\b/)
    if (m) {
      const status = Number(m[1])
      if (status === 401 || status === 403) return "unauthorized (check headers/env)"
      let host = "host"
      try {
        host = new URL(config.url).host
      } catch {
      }
      return `HTTP ${status} from ${host}`
    }
  }

  return raw
}

function withServerReason(summary: string, errorMessage: string): string {
  const bodyStart = errorMessage.indexOf("{")
  if (bodyStart === -1) return summary
  const body = parseJsonObject(errorMessage.slice(bodyStart))
  const rpcError = body === null ? null : objectField(body, "error")
  const reason = rpcError === null ? null : nonEmptyStringField(rpcError, "message")
  return reason === null ? summary : `${summary}: ${reason}`
}
