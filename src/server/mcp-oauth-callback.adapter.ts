import type { Server } from "bun"
import { MCP_OAUTH_CALLBACK_PATH } from "#shared/types.ts"
import { toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import { OAUTH_PAGE_HEADERS } from "#server/remote-mcp/oauth-pages.ts"
import { renderMcpOAuthCallbackPage, type McpOAuthCallbackOutcome } from "#server/mcp-oauth-callback-page.ts"

export const MCP_OAUTH_CALLBACK_WAIT_MS = 10 * 60_000

export interface LoopbackCallbackCatcher {
  arm(port: number): boolean
  dispose(): void
}

export type McpOAuthCallbackCatcher = LoopbackCallbackCatcher

export interface LoopbackCallbackReply {
  html: string
  ok: boolean
  stillWaiting: boolean
}

export interface LoopbackCallbackSpec<Outcome> {
  path: string
  reply(outcome: Outcome): LoopbackCallbackReply
}

const MCP_OAUTH_CALLBACK_SPEC: LoopbackCallbackSpec<McpOAuthCallbackOutcome> = {
  path: MCP_OAUTH_CALLBACK_PATH,
  reply: (outcome) => ({
    html: renderMcpOAuthCallbackPage(outcome),
    ok: outcome.kind === "connected",
    stillWaiting: outcome.kind === "expired",
  }),
}

interface Listener {
  servers: Server<undefined>[]
  timer: ReturnType<typeof setTimeout>
}

const REQUIRED_LOOPBACK_HOST = "127.0.0.1"
const OPTIONAL_LOOPBACK_HOST = "::1"

export function createMcpOAuthCallbackCatcher(
  complete: (callbackUrl: string) => Promise<McpOAuthCallbackOutcome>,
  waitMs = MCP_OAUTH_CALLBACK_WAIT_MS,
): McpOAuthCallbackCatcher {
  return createLoopbackCallbackCatcher(complete, MCP_OAUTH_CALLBACK_SPEC, waitMs)
}

export function createLoopbackCallbackCatcher<Outcome>(
  complete: (callbackUrl: string) => Promise<Outcome>,
  spec: LoopbackCallbackSpec<Outcome>,
  waitMs = MCP_OAUTH_CALLBACK_WAIT_MS,
): LoopbackCallbackCatcher {
  const listeners = new Map<number, Listener>()

  function close(port: number): void {
    const listener = listeners.get(port)
    if (!listener) return
    listeners.delete(port)
    clearTimeout(listener.timer)
    for (const server of listener.servers) void server.stop()
  }

  function bind(hostname: string, port: number): Server<undefined> | null {
    try {
      return Bun.serve({ hostname, port, fetch: (req) => handle(port, req) })
    } catch (err) {
      log.warn("[kanna/oauth-callback] cannot listen for the OAuth redirect", { hostname, port, message: toError(err).message })
      return null
    }
  }

  function closeLater(port: number): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => close(port), waitMs)
    timer.unref?.()
    return timer
  }

  async function handle(port: number, req: Request): Promise<Response> {
    if (req.method !== "GET" || new URL(req.url).pathname !== spec.path) {
      return new Response("Not found", { status: 404 })
    }
    const reply = spec.reply(await complete(req.url))
    if (!reply.stillWaiting) close(port)
    return new Response(reply.html, { status: reply.ok ? 200 : 400, headers: OAUTH_PAGE_HEADERS })
  }

  return {
    arm(port) {
      const existing = listeners.get(port)
      if (existing) {
        clearTimeout(existing.timer)
        existing.timer = closeLater(port)
        return true
      }
      const required = bind(REQUIRED_LOOPBACK_HOST, port)
      if (!required) return false
      const optional = bind(OPTIONAL_LOOPBACK_HOST, port)
      listeners.set(port, { servers: optional ? [required, optional] : [required], timer: closeLater(port) })
      return true
    },
    dispose() {
      for (const port of [...listeners.keys()]) close(port)
    },
  }
}
