import { createMcpHandler } from "@modelcontextprotocol/server"
import type { AppSettingsManager } from "#server/app-settings.ts"
import type { PasswordAuth } from "#server/better-auth.adapter.ts"
import type { DiscoveredProject } from "#server/discovery.adapter.ts"
import type { EventStore } from "#server/event-store.ts"
import { getMachineDisplayName } from "#server/machine-name.adapter.ts"
import { toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import { remoteMcpOriginOf } from "#server/remote-mcp/oauth-paths.ts"
import type { BusEnvelope } from "#shared/service-bus/envelope.ts"
import type { CommandOrigin } from "#shared/command-origin.ts"
import type { ClientCommand, ServerEnvelope, SubscriptionTopic } from "#shared/protocol.ts"
import { FsStorageBackend } from "#server/storage/fs-storage.adapter.ts"
import type { StorageBackend } from "#server/storage/backend.ts"
import { createRemoteMcpAuditLog } from "#server/remote-mcp/remote-mcp-audit-log.ts"
import { currentRemoteMcpOrigin } from "#server/remote-mcp/remote-mcp-call-scope.ts"
import { createDedupeStore } from "#server/remote-mcp/remote-mcp-dedupe.ts"
import { createRemoteMcpSkillFiles } from "#server/remote-mcp/remote-mcp-skill-files.adapter.ts"
import { createRemoteMcpSkills } from "#server/remote-mcp/remote-mcp-skills.ts"
import type { LocalCatalogService } from "#server/local-catalog.ts"
import { createEventFeed, EVENT_FEED_SUBJECTS } from "#server/remote-mcp/remote-mcp-event-feed.ts"
import { createWebhookSubscriptionFile } from "#server/remote-mcp/remote-mcp-event-subscriptions.adapter.ts"
import { createRemoteMcpEvents } from "#server/remote-mcp/remote-mcp-events.ts"
import { readOperation } from "#server/remote-mcp/remote-mcp-operations.ts"
import { createWebhookEgress, type WebhookEgress } from "#server/remote-mcp/webhook-egress.adapter.ts"
import type { RemoteMcpBearerVerifier } from "#server/remote-mcp/remote-mcp-bearer.ts"
import { createRemoteMcpBearerVerifier } from "#server/remote-mcp/remote-mcp-bearer.ts"
import { handleRemoteMcpRequest } from "#server/remote-mcp/remote-mcp-http-routes.ts"
import { chatResourceUri, EVENTS_RESOURCE_URI } from "#server/remote-mcp/remote-mcp-resources.ts"
import { buildRemoteMcpServer } from "#server/remote-mcp/remote-mcp-server.ts"
import type { ServiceBus } from "#server/service-bus/service-bus.ts"

export interface RemoteMcpRuntime {
  handle(req: Request, url: URL, socketIp: string | null, extendIdleTimeout?: (seconds: number) => void): Promise<Response | null>
  start(boundPort: number): void
  stop(): Promise<void>
}

export interface RemoteMcpOverrides {
  webhookEgress?: WebhookEgress
  webhookRetryDelaysMs?: readonly number[]
  eventCheckIntervalMs?: number
}

export interface RemoteMcpRuntimeSources {
  auth: PasswordAuth | null
  appSettings: AppSettingsManager
  store: EventStore
  commands: {
    dispatchCommand: (command: ClientCommand, origin?: CommandOrigin) => Promise<ServerEnvelope>
    readSnapshot: (topic: SubscriptionTopic) => ServerEnvelope
  }
  refreshDiscovery: () => Promise<DiscoveredProject[]>
  bus: Pick<ServiceBus, "subscribe">
  storage?: StorageBackend
  localCatalog?: Pick<LocalCatalogService, "skillSources" | "homeDir"> | null
  overrides?: RemoteMcpOverrides
}

const REMOTE_MCP_IDLE_TIMEOUT_SECONDS = 130

const REJECTING_VERIFIER: RemoteMcpBearerVerifier = {
  verifyBearer: async () => ({ ok: false, status: 401 }),
}

function joinSubscriptions(subscriptions: Array<() => void>): () => void {
  return () => {
    for (const unsubscribe of subscriptions) unsubscribe()
  }
}

export function createRemoteMcpRuntime({ auth, appSettings, store, commands, refreshDiscovery, bus, storage, localCatalog, overrides }: RemoteMcpRuntimeSources): RemoteMcpRuntime {
  const machineName = getMachineDisplayName()
  const audit = createRemoteMcpAuditLog({ storage: storage ?? new FsStorageBackend(), dataDir: store.dataDir })
  const dedupe = createDedupeStore({ now: Date.now })
  const eventFeed = createEventFeed()
  const events = createRemoteMcpEvents({
    egress: overrides?.webhookEgress ?? createWebhookEgress(),
    webhookStore: createWebhookSubscriptionFile(store.dataDir),
    enabled: () => appSettings.getSnapshot().remoteMcp.enabled,
    readOperation: (operationId) => readOperation({ readSnapshot: commands.readSnapshot, store }, operationId),
    knowsChat: (chatId) => store.getChat(chatId) !== null,
    retryDelaysMs: overrides?.webhookRetryDelaysMs,
    checkIntervalMs: overrides?.eventCheckIntervalMs,
  })
  const dispatchCommand = (command: ClientCommand) => commands.dispatchCommand(command, currentRemoteMcpOrigin())
  const publicOrigin = () => {
    const resource = auth?.backend.remoteMcpResource() ?? null
    return resource === null ? null : remoteMcpOriginOf(resource)
  }
  const skills = localCatalog
    ? createRemoteMcpSkills({
      files: createRemoteMcpSkillFiles({ localCatalog, projects: () => store.listProjects() }),
      now: Date.now,
      onListChanged: () => mcp.notify.resourcesChanged(),
    })
    : null
  const mcp = createMcpHandler(
    async (request) => buildRemoteMcpServer({
      dispatchCommand,
      readSnapshot: commands.readSnapshot,
      refreshLocalProjects: async () => {
        await refreshDiscovery()
      },
      store,
      appSettings,
      machineName,
      publicOrigin,
      era: request.era,
      authInfo: request.authInfo,
      audit,
      dedupe,
      eventFeed,
      events: events.extension,
      skills: await skills?.current(),
    }),
    { onerror: (error) => log.warn("[remote-mcp] handler error", error.message) },
  )
  const bearerVerifier = auth
    ? createRemoteMcpBearerVerifier({
      backend: auth.backend,
      signInWithPassword: (password, clientIp) => auth.signInWithPassword(password, clientIp),
    })
    : REJECTING_VERIFIER
  let unsubscribe: (() => void) | null = null
  let unsubscribeFeed: (() => void) | null = null
  let admitted: BusEnvelope[] = []
  let flushQueued = false

  function flushNotifications() {
    flushQueued = false
    const batch = admitted
    admitted = []
    if (!appSettings.getSnapshot().remoteMcp.enabled) return
    const chatIds = new Set(batch.flatMap((envelope) => (envelope.chatId === undefined ? [] : [envelope.chatId])))
    mcp.notify.resourceUpdated(EVENTS_RESOURCE_URI)
    for (const chatId of chatIds) mcp.notify.resourceUpdated(chatResourceUri(chatId))
  }

  function admit(envelope: BusEnvelope) {
    if (!eventFeed.append(envelope)) return
    admitted.push(envelope)
    if (flushQueued) return
    flushQueued = true
    queueMicrotask(flushNotifications)
  }

  function applyOrigin(boundPort: number) {
    const publicOrigin = appSettings.getSnapshot().remoteMcp.publicUrl ?? `http://127.0.0.1:${boundPort}`
    auth?.backend.configureRemoteMcp({ publicOrigin })
  }

  return {
    handle(req, url, socketIp, extendIdleTimeout) {
      return handleRemoteMcpRequest(req, url, {
        auth,
        enabled: () => appSettings.getSnapshot().remoteMcp.enabled,
        mcp,
        bearerVerifier,
        clientIp: auth ? auth.clientIpFor(req, socketIp) : socketIp,
        validateOrigin: (request) => auth?.validateOrigin(request) ?? false,
        holdConnectionOpen: () => extendIdleTimeout?.(REMOTE_MCP_IDLE_TIMEOUT_SECONDS),
      })
    },
    start(boundPort) {
      void events.resumeOperationSubscriptions(mcp).catch((error) => log.warn("[remote-mcp] stored operation subscriptions not resumed", toError(error).message))
      unsubscribeFeed = joinSubscriptions(
        EVENT_FEED_SUBJECTS.map((subject) => bus.subscribe(subject, (envelope) => {
          admit(envelope)
          events.handleEnvelope(envelope)
        })),
      )
      applyOrigin(boundPort)
      unsubscribe = appSettings.onChange(() => applyOrigin(boundPort))
    },
    async stop() {
      unsubscribe?.()
      unsubscribe = null
      unsubscribeFeed?.()
      unsubscribeFeed = null
      admitted = []
      events.stop()
      await mcp.close()
      await audit.flush()
    },
  }
}
