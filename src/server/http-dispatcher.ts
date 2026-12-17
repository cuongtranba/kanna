import type { Server } from "bun"
import type { EventStore } from "#server/event-store.ts"
import type { AppSettingsManager } from "#server/app-settings.ts"
import type { AuthManager } from "#server/auth.ts"
import type { SessionShareService } from "#server/session-share/index.ts"
import type { RemoteMcpRuntime } from "#server/remote-mcp/remote-mcp-boot.ts"
import { handleShareApiRequest } from "#server/session-share/http-routes.ts"
import { handleProposalApproveRequest } from "#server/inbox/proposal-approve-http.ts"
import type { InboxActions } from "#server/ws-router-inbox.ts"
import { handleWebhookRequest } from "#server/webhooks/webhook-http-routes.ts"
import type { WebhookService } from "#server/webhooks/webhook-service.ts"
import type { SocketState } from "#server/ws-router-utils.ts"
import {
  handleAttachmentContent,
  handleLocalFileContent,
  handleProjectFileContent,
} from "#server/http-api-routes.ts"
import { serveStatic } from "#server/http-static.ts"
import { createTusUploads } from "#server/tus-uploads.adapter.ts"
import { handlePluginRequest } from "#server/plugin-http-routes.ts"
import { configurePluginService, getPluginService } from "#server/plugins/plugin-service-host.ts"
import { createInstalledPluginStore } from "#server/plugins/installed-plugin-store.ts"
import { getBeaconPairingStore } from "#server/beacon-pairing-host.ts"
import type { BeaconTransferTickets } from "#server/beacon-transfer-tickets.ts"
import { createBeaconTransferHandler } from "#server/beacon-transfer-http.adapter.ts"
import { TRANSFER_COMPLETE_ROUTE, TRANSFER_ROUTE } from "#shared/beacon-transfer.ts"
import { isJsonObject, type JsonObject, type JsonValue } from "#shared/json.ts"
import type { BeaconInput } from "#shared/beacon-config.ts"
import { API_PATH_PREFIX } from "#shared/http-routes.ts"
import { BEACON_SOCKET_ROUTE } from "#shared/beacon-protocol.ts"
import type { AgentToolsBridge } from "#server/agent-tools-bridge.ts"
import { createRequestOriginGuard } from "#server/request-origin-guard.ts"

const BYTES_PER_MB = 1024 * 1024
const TUS_UPLOAD_ROUTE = /^\/api\/projects\/([^/]+)\/uploads\/tus(\/(?!content$)[^/]+)?$/
const TUS_COLLECTION_METHODS = new Set(["POST", "OPTIONS"])

function isTusRequest(match: RegExpExecArray | null, method: string): match is RegExpExecArray {
  return match !== null && (match[2] !== undefined || TUS_COLLECTION_METHODS.has(method))
}

export interface HttpDispatcherDeps {
  store: EventStore
  appSettings: AppSettingsManager
  auth: AuthManager | null
  sessionShare: SessionShareService
  remoteMcp: RemoteMcpRuntime
  agentTools: Pick<AgentToolsBridge, "handle">
  webhooks: WebhookService
  beaconTransferTickets: BeaconTransferTickets
  inboxApproveProposal: InboxActions["approveProposal"]
  distDir: string
  bindHost: string
  trustProxy: boolean
}

function deriveOriginFromUpgrade(req: Request, url: URL): string {
  const forwardedProto = req.headers.get("x-forwarded-proto")
  const forwardedHost = req.headers.get("x-forwarded-host")
  const hostHeader = req.headers.get("host")
  const host = forwardedHost ?? hostHeader ?? url.host
  if (!host) return ""
  const scheme =
    forwardedProto ??
    (url.protocol === "wss:" || url.protocol === "https:" ? "https" : "http")
  return `${scheme}://${host}`
}

function readNonEmptyString(body: JsonObject, key: string): string | null {
  const value = body[key]
  return typeof value === "string" && value.trim().length > 0 ? value : null
}

function readBeaconOs(body: JsonObject): BeaconInput["os"] | null {
  const value = body.os
  return value === "darwin" || value === "linux" || value === "windows" ? value : null
}

function isBase64(value: string): boolean {
  return /^[A-Za-z0-9+/_-]+={0,2}$/.test(value)
}

function parsePairRequest(body: JsonValue): { code: string; input: BeaconInput } | null {
  if (!isJsonObject(body)) return null
  const code = readNonEmptyString(body, "code")
  const publicKey = readNonEmptyString(body, "publicKey")
  const label = readNonEmptyString(body, "label")
  const os = readBeaconOs(body)
  if (code === null || publicKey === null || label === null || os === null || !isBase64(publicKey)) return null
  return { code, input: { label, publicKey, os } }
}

async function handleBeaconPair(req: Request, appSettings: AppSettingsManager): Promise<Response> {
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } })
  let body: JsonValue
  try {
    body = await req.json()
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 })
  }
  const parsed = parsePairRequest(body)
  if (!parsed) return Response.json({ ok: false, error: "invalid request" }, { status: 400 })
  const redeemed = getBeaconPairingStore().redeem(parsed.code)
  if (!redeemed.ok) return Response.json({ ok: false, error: redeemed.reason }, { status: 400 })
  const created = await appSettings.createBeaconFromPairing(parsed.input)
  return Response.json({ ok: true, beaconId: created.id })
}

export function createHttpDispatcher(
  deps: HttpDispatcherDeps,
): (req: Request, server: Server<SocketState>) => Promise<Response | undefined> {
  const { store, appSettings, auth, sessionShare, remoteMcp, agentTools, webhooks, beaconTransferTickets, inboxApproveProposal, distDir, bindHost, trustProxy } = deps

  const pluginService = configurePluginService(createInstalledPluginStore(appSettings))
  if (appSettings.getSnapshot().plugins.enabled) void pluginService.startEnabled()

  const guardOrigin = createRequestOriginGuard({ hasPassword: auth !== null, trustProxy, bindHost })

  const beaconTransfer = createBeaconTransferHandler(beaconTransferTickets)

  const tusUploads = createTusUploads(
    (projectId) => store.getProject(projectId) ?? null,
    () => appSettings.getSnapshot().uploads.maxFileSizeMb * BYTES_PER_MB,
  )

  return async function dispatch(req: Request, server: Server<SocketState>): Promise<Response | undefined> {
    const url = new URL(req.url)

    const rejected = guardOrigin(req, url)
    if (rejected) return rejected

    if (url.pathname === "/auth/status") {
      return auth
        ? await auth.handleStatus(req)
        : Response.json({ enabled: false, authenticated: true })
    }

    if (url.pathname === "/auth/logout") {
      if (req.method !== "POST") {
        return new Response(null, { status: 405, headers: { Allow: "POST" } })
      }
      return auth ? await auth.handleLogout(req) : Response.json({ ok: true })
    }

    if (url.pathname.startsWith("/api/share/")) {
      return handleShareApiRequest(req, sessionShare)
    }

    const webhookResponse = await handleWebhookRequest(req, url, webhooks)
    if (webhookResponse) return webhookResponse

    const remoteMcpResponse = await remoteMcp.handle(req, url, server.requestIP(req)?.address ?? null, (seconds) => server.timeout(req, seconds))
    if (remoteMcpResponse) return remoteMcpResponse

    const agentToolsResponse = await agentTools.handle(req, url, server.requestIP(req)?.address ?? null, () => server.timeout(req, 0))
    if (agentToolsResponse) return agentToolsResponse

    if (auth) {
      if (url.pathname === "/auth/login") {
        if (req.method === "GET") return auth.redirectToApp(req)
        if (req.method === "POST") return auth.handleLogin(req, "/", server.requestIP(req)?.address ?? null)
        return new Response(null, { status: 405, headers: { Allow: "GET, POST" } })
      }

      if (url.pathname === "/ws") {
        if (!(await auth.isAuthenticated(req))) return new Response("Unauthorized", { status: 401 })
      } else if (url.pathname.startsWith(API_PATH_PREFIX) && !(await auth.isAuthenticated(req))) {
        return Response.json({ error: "Unauthorized" }, { status: 401 })
      }
    }

    if (url.pathname === "/beacon/pair") {
      if (!auth) return new Response("Beacons require a password", { status: 403 })
      return handleBeaconPair(req, appSettings)
    }

    if (url.pathname === TRANSFER_ROUTE || url.pathname === TRANSFER_COMPLETE_ROUTE) {
      if (!auth) return new Response("Beacons require a password", { status: 403 })
      return beaconTransfer(req, url)
    }

    if (url.pathname === BEACON_SOCKET_ROUTE) {
      if (!auth) return new Response("Beacons require a password", { status: 403 })
      const upgraded = server.upgrade(req, {
        data: {
          kind: "beacon",
          originHost: deriveOriginFromUpgrade(req, url),
        },
      })
      return upgraded ? undefined : new Response("WebSocket upgrade failed", { status: 400 })
    }

    if (url.pathname === "/ws") {
      const upgraded = server.upgrade(req, {
        data: {
          subscriptions: new Map(),
          snapshotSignatures: new Map(),
          originHost: deriveOriginFromUpgrade(req, url),
        },
      })
      return upgraded ? undefined : new Response("WebSocket upgrade failed", { status: 400 })
    }

    if (url.pathname === "/health") {
      return Response.json({ ok: true, port: server.port })
    }

    if (url.pathname.startsWith("/api/plugins")) {
      const pluginResponse = await handlePluginRequest(req, url, {
        globallyEnabled: appSettings.getSnapshot().plugins.enabled,
        service: getPluginService(),
      })
      if (pluginResponse) return pluginResponse
    }

    const proposalApproveResponse = await handleProposalApproveRequest(req, url, inboxApproveProposal)
    if (proposalApproveResponse) return proposalApproveResponse

    const tusMatch = TUS_UPLOAD_ROUTE.exec(url.pathname)
    if (isTusRequest(tusMatch, req.method)) return tusUploads.handle(req, tusMatch[1])

    const attachmentContentResponse = await handleAttachmentContent(req, url, store)
    if (attachmentContentResponse) return attachmentContentResponse

    const projectFileContentResponse = await handleProjectFileContent(req, url, store)
    if (projectFileContentResponse) return projectFileContentResponse

    const localFileResponse = await handleLocalFileContent(req, url)
    if (localFileResponse) return localFileResponse

    return serveStatic(distDir, url.pathname)
  }
}
