import { DEFAULT_KEYBINDINGS, PROTOCOL_VERSION } from "#shared/types.ts"
import type { ClientCommand, SubscriptionTopic } from "#shared/protocol.ts"
import { defaultAppSettingsSnapshot } from "#server/app-settings.ts"
import { createEmptyState } from "#server/events.ts"
import { createWsRouter } from "#server/ws-router.ts"

type RouterArgs = Parameters<typeof createWsRouter>[0]
type Router = ReturnType<typeof createWsRouter>

export function routerStore<Fields extends object>(fields: Fields): Fields {
  if (!("getSidebarProjectOrder" in fields)) Object.assign(fields, { getSidebarProjectOrder: (): string[] => [] })
  if (!("chatOps" in fields)) Object.assign(fields, { chatOps: { currentSeq: () => undefined, record: () => {} } })
  return fields
}

export const idleAgent = {
  getActiveStatuses: () => new Map(),
  getDrainingChatIds: () => new Set(),
  getWaitStartedAtByChatId: () => new Map(),
}

export function fakeAppSettings(given: Partial<RouterArgs["appSettings"]> = {}): RouterArgs["appSettings"] {
  const snapshot = defaultAppSettingsSnapshot()
  const getSnapshot = given.getSnapshot ?? (() => snapshot)
  const unchanged = async () => getSnapshot()
  const noSubagent = async () => ({ code: "NOT_FOUND" as const, message: "This fake stores no subagents" })
  return {
    getSnapshot,
    write: unchanged,
    writePatch: unchanged,
    setCloudflareTunnel: unchanged,
    setClaudeAuth: unchanged,
    createSubagent: noSubagent,
    updateSubagent: noSubagent,
    deleteSubagent: async () => {},
    onChange: () => () => {},
    ...given,
  }
}

const llmProviderSnapshot = {
  provider: "openai" as const,
  apiKey: "",
  model: "",
  baseUrl: "",
  resolvedBaseUrl: "https://api.openai.com/v1",
  enabled: false,
  warning: null,
  filePathDisplay: "~/.kanna/llm-provider.json",
}

export function createTestWsRouter(overrides: Partial<RouterArgs> = {}): Router {
  return createWsRouter({
    store: routerStore({ state: createEmptyState() }) as never,
    diffStore: {
      getSnapshot: () => ({ status: "unknown", files: [], branchHistory: { entries: [] } }),
      refreshSnapshot: async () => false,
    } as never,
    agent: idleAgent as never,
    terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
    keybindings: {
      getSnapshot: () => ({ bindings: DEFAULT_KEYBINDINGS, warning: null, filePathDisplay: "~/.kanna/keybindings.json" }),
      onChange: () => () => {},
    } as never,
    appSettings: fakeAppSettings(),
    llmProvider: {
      read: async () => llmProviderSnapshot,
      write: async (value) => ({ ...llmProviderSnapshot, ...value }),
      validate: async () => ({ ok: true, error: null }),
    },
    refreshDiscovery: async () => [],
    getDiscoveredProjects: () => [],
    machineDisplayName: "Local Machine",
    updateManager: null,
    pushManager: {
      initialize: async () => {},
      observeStatuses: async () => {},
      getPreferences: () => ({ globalEnabled: true, mutedProjectPaths: [], mutedChatIds: [] }),
      getConfigSnapshot: () => ({
        vapidPublicKey: "test-key",
        preferences: { globalEnabled: true, mutedProjectPaths: [] },
        devices: [],
      }),
      addSubscription: async () => ({ id: "test-device-id" }),
      removeSubscription: async () => {},
      recordDeviceSeen: async () => {},
      setProjectMute: async () => {},
      setPresence: () => {},
      clearPresence: () => {},
      registrationOf: () => ({ registration: "removed", vapidPublicKey: "test-key" }),
      sendTest: async () => {},
    } as never,
    ...overrides,
  })
}

export class RouterClient {
  readonly sent: unknown[] = []
  readonly data = {
    subscriptions: new Map(),
    protectedDraftChatIds: new Set<string>(),
  }

  constructor(private readonly router: Router) {}

  open() {
    this.router.handleOpen(this as never)
    return this
  }

  send(message: string) {
    this.sent.push(JSON.parse(message))
  }

  receive(envelope: object) {
    return this.router.handleMessage(this as never, JSON.stringify({ v: PROTOCOL_VERSION, ...envelope }))
  }

  command(id: string, command: ClientCommand) {
    return this.receive({ type: "command", id, command })
  }

  subscribe(id: string, topic: SubscriptionTopic) {
    return this.receive({ type: "subscribe", id, topic })
  }

  unsubscribe(id: string) {
    return this.receive({ type: "unsubscribe", id })
  }
}
