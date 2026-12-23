import { describe, expect, test } from "vite-plus/test"
import { DEFAULT_KEYBINDINGS } from "#shared/types.ts"
import { randomUUID } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { AUTH_DEFAULTS, CLAUDE_AUTH_DEFAULTS, CLAUDE_DRIVER_DEFAULTS, CLAUDE_LIFECYCLE_DEFAULTS, CLOUDFLARE_TUNNEL_DEFAULTS, DEFAULT_OPENROUTER_SDK_MODEL, EMPTY_CHAT_ACTIVITY, PACKAGE_UPDATE_SETTINGS_DEFAULTS, PLUGIN_SETTINGS_DEFAULTS, REMOTE_MCP_SETTINGS_DEFAULTS, PROTOCOL_VERSION, PUSH_DEFAULTS,
  TELEMETRY_DEFAULTS, TYPOGRAPHY_DEFAULTS, UPLOAD_DEFAULTS } from "#shared/types.ts"
import { BUILTIN_SLASH_COMMANDS } from "#shared/builtin-commands.ts"
import type { ClientCommand } from "#shared/protocol.ts"
import type { AppSettingsSnapshot, ChatActivity, KeybindingsSnapshot, LlmProviderSnapshot, McpServerConfig, McpServerTestResult, OpenRouterModel, UpdateSnapshot } from "#shared/types.ts"
import { createEmptyState } from "#server/events.ts"
import { assertSafeSkillId, assertSafeSkillSource } from "#server/skills-cli.ts"
import { createWsRouter } from "#server/ws-router.ts"
import {
  buildInstallSkillCommand,
  buildUninstallSkillCommand,
  listInstalledSkills,
  parseInstalledSkillsLock,
} from "#server/ws-router-skills.ts"
import { resolveMcpTestBearer } from "#server/ws-router-settings.ts"
import { createToolCallbackService } from "#server/tool-callback.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"
import { createBoardRegistry } from "#server/board-registry.ts"
import { createBoardStore } from "#server/board-store.adapter.ts"
import { POLICY_DEFAULT } from "#shared/permission-policy.ts"
import { DECISION_NO_LONGER_PENDING } from "#shared/errors.ts"
import { DEFAULT_TAB_MIN_WIDTH } from "#shared/pane-tab-width.ts"
import type { BeaconConfig } from "#shared/beacon-config.ts"
import type { McpSourceStatus } from "#shared/mcp-sources/types.ts"
import { DEFAULT_BEACON_SCOPE } from "#shared/beacon-scope.ts"
import { createBeaconRegistry } from "#server/beacon-registry.ts"
import { SERVICE_BUS_PUBLIC_DEFAULTS } from "#shared/service-bus/jetstream-config.ts"

function routerStore<Fields extends object>(fields: Fields): Fields {
  if (!("getSidebarProjectOrder" in fields)) Object.assign(fields, { getSidebarProjectOrder: (): string[] => [] })
  if (!("chatOps" in fields)) Object.assign(fields, { chatOps: { currentSeq: () => undefined, record: () => {} } })
  return fields
}

function withSidebarGroupDefaults(group: {
  groupKey: string
  localPath: string
  chats: Array<{
    _id: string
    _creationTime: number
    chatId: string
    title: string
    status: "idle" | "starting" | "running" | "waiting_for_user" | "failed"
    unread: boolean
    localPath: string
    provider: "claude" | "codex" | null
    lastMessageAt?: number
    canFork?: boolean
    activity: ChatActivity
  }>
}) {
  const chatsWithDefaults = group.chats.map((chat) => ({ sessionState: "cold" as const, hasPolicyOverride: false, ...chat }))
  return {
    ...group,
    chats: chatsWithDefaults,
    previewChats: chatsWithDefaults,
    olderChats: [],
    defaultCollapsed: true,
  }
}

class FakeWebSocket {
  readonly sent: unknown[] = []
  readonly data = {
    subscriptions: new Map(),
    protectedDraftChatIds: new Set<string>(),
  }

  send(message: string) {
    this.sent.push(JSON.parse(message))
  }
}

const DEFAULT_KEYBINDINGS_SNAPSHOT: KeybindingsSnapshot = {
  bindings: {
    ...DEFAULT_KEYBINDINGS,
    toggleEmbeddedTerminal: ["cmd+j", "ctrl+`"],
    toggleRightSidebar: ["ctrl+b"],
    openInFinder: ["cmd+alt+f"],
    openInEditor: ["cmd+shift+o"],
    addSplitTerminal: ["cmd+shift+j"],
    jumpToSidebarChat: ["cmd+alt"],
    createChatInCurrentProject: ["cmd+alt+n"],
    openAddProject: ["cmd+alt+o"],
    newStack: ["cmd+alt+w"],
    newStackChat: ["cmd+alt+shift+n"],
    jumpToStacks: ["g s"],
  },
  warning: null,
  filePathDisplay: "~/.kanna/keybindings.json",
}

const DEFAULT_APP_SETTINGS_SNAPSHOT: AppSettingsSnapshot = {
  analyticsEnabled: true,
  claudeCodeMode: true,
  workspaceBoundaryForNewProjects: false,
  claudeAutoCompactWindow: "auto",
  cloudflareTunnel: CLOUDFLARE_TUNNEL_DEFAULTS,
  push: PUSH_DEFAULTS,
  telemetry: TELEMETRY_DEFAULTS,
  auth: AUTH_DEFAULTS,
  claudeAuth: CLAUDE_AUTH_DEFAULTS,
  browserSettingsMigrated: false,
  theme: "system",
  typography: TYPOGRAPHY_DEFAULTS,
  chatSoundPreference: "always",
  chatSoundId: "funk",
  terminal: {
    scrollbackLines: 1_000,
    minColumnWidth: 450,
  },
  panes: { tabMinWidth: DEFAULT_TAB_MIN_WIDTH },
  editor: {
    preset: "cursor",
    commandTemplate: "cursor {path}",
  },
  defaultProvider: "last_used",
  providerDefaults: {
    claude: {
      model: "claude-opus-4-7",
      modelOptions: {
        reasoningEffort: "high",
        contextWindow: "200k",
      },
      planMode: false,
    },
    codex: {
      model: "gpt-5.5",
      modelOptions: {
        reasoningEffort: "high",
        fastMode: false,
      },
      planMode: false,
    },
    antigravity: { model: "gemini-4-carbon", modelOptions: { reasoningEffort: "medium" }, planMode: false },
    openrouter: {
      model: DEFAULT_OPENROUTER_SDK_MODEL,
      modelOptions: {},
      planMode: false,
    },
    custom: {
      model: "",
      modelOptions: {},
      planMode: false,
    },
  },
  warning: null,
  filePathDisplay: "~/.kanna/data/settings.json",
  uploads: UPLOAD_DEFAULTS,
  subagents: [],
  customMcpServers: [],
  customBeacons: [],
  customModels: [],
  customProviders: [],
  textSnippets: [],
  mcpSources: [],
  claudeDriver: { ...CLAUDE_DRIVER_DEFAULTS, lifecycle: { ...CLAUDE_LIFECYCLE_DEFAULTS } },
  globalPromptAppend: "",
  shareDefaultTtlHours: 24,
  peerMessagesInbound: "accept",
  subagentRuntime: { runTimeoutMs: 600_000, defaultLoopSubagentId: null },
  packageUpdates: { ...PACKAGE_UPDATE_SETTINGS_DEFAULTS },
  plugins: PLUGIN_SETTINGS_DEFAULTS,
  remoteMcp: REMOTE_MCP_SETTINGS_DEFAULTS,
  serviceBus: SERVICE_BUS_PUBLIC_DEFAULTS,
  installedPlugins: [],
}

describe("skills helpers", () => {
  test("parses installed global skills from a lock payload", () => {
    const snapshot = parseInstalledSkillsLock({
      version: 1,
      skills: {
        zeta: {
          source: "owner/zeta",
          sourceType: "github",
          sourceUrl: "https://github.com/owner/zeta",
          skillPath: "skills/zeta/SKILL.md",
          installedAt: "2026-05-01T01:00:00.000Z",
          updatedAt: "2026-05-01T02:00:00.000Z",
          pluginName: "zeta-plugin",
        },
        alpha: {
          source: "owner/alpha",
          sourceType: "github",
        },
        ignored: "not an object",
      },
    }, "/tmp/.skill-lock.json")

    expect(snapshot.lockFilePath).toBe("/tmp/.skill-lock.json")
    expect(snapshot.skills.map((skill) => skill.name)).toEqual(["alpha", "zeta"])
    expect(snapshot.skills[0]).toMatchObject({
      name: "alpha",
      source: "owner/alpha",
      sourceType: "github",
      sourceUrl: "",
      installedAt: "",
      updatedAt: "",
    })
    expect(snapshot.skills[1]).toMatchObject({
      name: "zeta",
      source: "owner/zeta",
      skillPath: "skills/zeta/SKILL.md",
      pluginName: "zeta-plugin",
    })
  })

  test("returns an empty installed skills snapshot when the lock file is missing or invalid", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kanna-skills-"))
    try {
      const missingPath = path.join(dir, "missing.json")
      expect(await listInstalledSkills(missingPath)).toEqual({
        lockFilePath: missingPath,
        skills: [],
      })

      const invalidPath = path.join(dir, ".skill-lock.json")
      await writeFile(invalidPath, "{", "utf8")
      expect(await listInstalledSkills(invalidPath)).toEqual({
        lockFilePath: invalidPath,
        skills: [],
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("validates skill source and id before building commands", () => {
    expect(assertSafeSkillSource(" owner/repo ")).toBe("owner/repo")
    expect(assertSafeSkillId(" my-skill_1 ")).toBe("my-skill_1")
    expect(() => assertSafeSkillSource("https://github.com/owner/repo")).toThrow("owner/repo")
    expect(() => assertSafeSkillId("../nope")).toThrow("Skill id is invalid.")
  })

  test("builds a global install command for the default agents and an uninstall command for every agent", () => {
    expect(buildInstallSkillCommand("owner/repo", "my-skill").argv.slice(1)).toEqual([
      "skills",
      "add",
      "owner/repo",
      "--skill",
      "my-skill",
      "--global",
      "--agent",
      "universal",
      "claude-code",
      "codex",
      "--yes",
    ])
    expect(buildUninstallSkillCommand("my-skill").argv.slice(1)).toEqual([
      "skills",
      "remove",
      "my-skill",
      "--global",
      "--yes",
    ])
  })
})

const DEFAULT_UPDATE_SNAPSHOT: UpdateSnapshot = {
  currentVersion: "0.12.0",
  latestVersion: null,
  status: "idle",
  updateAvailable: false,
  lastCheckedAt: null,
  error: null,
  installAction: "restart",
  reloadRequestedAt: null,
}

const DEFAULT_LLM_PROVIDER_SNAPSHOT: LlmProviderSnapshot = {
  provider: "openai",
  apiKey: "",
  model: "",
  baseUrl: "",
  resolvedBaseUrl: "https://api.openai.com/v1",
  enabled: false,
  warning: null,
  filePathDisplay: "~/.kanna/llm-provider.json",
}

const NOOP_PUSH_MANAGER = {
  initialize: async () => {},
  observeStatuses: async () => {},
  getConfigSnapshot: () => ({
    vapidPublicKey: "test-key",
    preferences: { globalEnabled: true, mutedProjectPaths: [] },
    devices: [],
  }),
  addSubscription: async () => ({ id: "test-device-id" }),
  removeSubscription: async () => {},
  recordDeviceSeen: async () => {},
  setProjectMute: async () => {},
  setFocusedChat: () => {},
  clearFocus: () => {},
  sendTest: async () => {},
} as never

function baseRouterDeps(state: ReturnType<typeof createEmptyState>) {
  return {
    store: routerStore({
      state,
      getProject: (id: string) => state.projectsById.get(id) ?? null,
    }) as never,
    terminals: {
      getSnapshot: () => null,
      onEvent: () => () => {},
    } as never,
    keybindings: {
      getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
      onChange: () => () => {},
    } as never,
    refreshDiscovery: async () => [],
    getDiscoveredProjects: () => [],
    machineDisplayName: "Local Machine",
    updateManager: null,
    pushManager: NOOP_PUSH_MANAGER,
  }
}

describe("ws-router", () => {
  test("acks system.ping without broadcasting snapshots", async () => {
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    ws.data.subscriptions.set("sub-1", { type: "sidebar" })
    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "ping-1",
        command: { type: "system.ping" },
      })
    )

    expect(ws.sent).toEqual([
      {
        v: PROTOCOL_VERSION,
        type: "ack",
        id: "ping-1",
      },
    ])
  })

  test("reads and writes llm provider settings via commands", async () => {
    const writes: Array<Pick<LlmProviderSnapshot, "provider" | "apiKey" | "model" | "baseUrl">> = []
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      llmProvider: {
        read: async () => DEFAULT_LLM_PROVIDER_SNAPSHOT,
        write: async (value) => {
          writes.push(value)
          return {
            ...DEFAULT_LLM_PROVIDER_SNAPSHOT,
            ...value,
            resolvedBaseUrl: value.provider === "custom" ? value.baseUrl : "https://api.openai.com/v1",
            enabled: Boolean(value.apiKey && value.model),
          }
        },
        validate: async () => ({
          ok: true,
          error: null,
        }),
      },
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "llm-read-1",
        command: { type: "settings.readLlmProvider" },
      })
    )

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "llm-write-1",
        command: {
          type: "settings.writeLlmProvider",
          provider: "custom",
          apiKey: "test-key",
          model: "gpt-test",
          baseUrl: "https://example.com/v1",
        },
      })
    )

    expect(ws.sent).toEqual([
      {
        v: PROTOCOL_VERSION,
        type: "ack",
        id: "llm-read-1",
        result: DEFAULT_LLM_PROVIDER_SNAPSHOT,
      },
      {
        v: PROTOCOL_VERSION,
        type: "ack",
        id: "llm-write-1",
        result: {
          ...DEFAULT_LLM_PROVIDER_SNAPSHOT,
          provider: "custom",
          apiKey: "test-key",
          model: "gpt-test",
          baseUrl: "https://example.com/v1",
          resolvedBaseUrl: "https://example.com/v1",
          enabled: true,
        },
      },
    ])
    expect(writes).toEqual([{
      provider: "custom",
      apiKey: "test-key",
      model: "gpt-test",
      baseUrl: "https://example.com/v1",
    }])
  })

  test("reads and writes app settings via commands", async () => {
    const writes: Array<{ analyticsEnabled: boolean }> = []
    let analyticsEnabled = DEFAULT_APP_SETTINGS_SNAPSHOT.analyticsEnabled
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      appSettings: {
        getSnapshot: () => ({
          ...DEFAULT_APP_SETTINGS_SNAPSHOT,
          analyticsEnabled,
        }),
        write: async (value) => {
          writes.push(value)
          analyticsEnabled = value.analyticsEnabled
          return {
            ...DEFAULT_APP_SETTINGS_SNAPSHOT,
            analyticsEnabled: value.analyticsEnabled,
          }
        },
        setCloudflareTunnel: async (_patch) => ({ ...DEFAULT_APP_SETTINGS_SNAPSHOT }),
      },
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "settings-read-1",
        command: { type: "settings.readAppSettings" },
      })
    )

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "settings-write-1",
        command: {
          type: "settings.writeAppSettings",
          analyticsEnabled: false,
        },
      })
    )

    expect(ws.sent).toEqual([
      {
        v: PROTOCOL_VERSION,
        type: "ack",
        id: "settings-read-1",
        result: DEFAULT_APP_SETTINGS_SNAPSHOT,
      },
      {
        v: PROTOCOL_VERSION,
        type: "ack",
        id: "settings-write-1",
        result: {
          ...DEFAULT_APP_SETTINGS_SNAPSHOT,
          analyticsEnabled: false,
        },
      },
    ])
    expect(writes).toEqual([{ analyticsEnabled: false }])
  })

  test("subscribes to app settings and writes patches through the router", async () => {
    let snapshot: AppSettingsSnapshot = DEFAULT_APP_SETTINGS_SNAPSHOT
    let listener: ((nextSnapshot: AppSettingsSnapshot) => void) | null = null
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      appSettings: {
        getSnapshot: () => snapshot,
        write: async (value) => {
          snapshot = { ...snapshot, analyticsEnabled: value.analyticsEnabled }
          return snapshot
        },
        writePatch: async (patch) => {
          snapshot = {
            ...snapshot,
            analyticsEnabled: patch.analyticsEnabled ?? snapshot.analyticsEnabled,
            browserSettingsMigrated: patch.browserSettingsMigrated ?? snapshot.browserSettingsMigrated,
            theme: patch.theme ?? snapshot.theme,
            typography: { ...snapshot.typography, ...patch.typography },
            chatSoundPreference: patch.chatSoundPreference ?? snapshot.chatSoundPreference,
            chatSoundId: patch.chatSoundId ?? snapshot.chatSoundId,
            defaultProvider: patch.defaultProvider ?? snapshot.defaultProvider,
            terminal: { ...snapshot.terminal, ...patch.terminal },
            panes: { ...snapshot.panes, ...patch.panes },
            editor: { ...snapshot.editor, ...patch.editor },
          }
          listener?.(snapshot)
          return snapshot
        },
        onChange: (nextListener) => {
          listener = nextListener
          return () => {
            listener = null
          }
        },
      },
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "app-settings-sub-1",
        topic: { type: "app-settings" },
      })
    )

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "settings-patch-1",
        command: {
          type: "settings.writeAppSettingsPatch",
          patch: {
            theme: "dark",
            terminal: { scrollbackLines: 2_000 },
          },
        },
      })
    )

    expect(ws.sent).toEqual([
      {
        v: PROTOCOL_VERSION,
        type: "snapshot",
        id: "app-settings-sub-1",
        snapshot: {
          type: "app-settings",
          data: DEFAULT_APP_SETTINGS_SNAPSHOT,
        },
      },
      {
        v: PROTOCOL_VERSION,
        type: "snapshot",
        id: "app-settings-sub-1",
        snapshot: {
          type: "app-settings",
          data: {
            ...DEFAULT_APP_SETTINGS_SNAPSHOT,
            theme: "dark",
            terminal: {
              ...DEFAULT_APP_SETTINGS_SNAPSHOT.terminal,
              scrollbackLines: 2_000,
            },
          },
        },
      },
      {
        v: PROTOCOL_VERSION,
        type: "ack",
        id: "settings-patch-1",
        result: {
          ...DEFAULT_APP_SETTINGS_SNAPSHOT,
          theme: "dark",
          terminal: {
            ...DEFAULT_APP_SETTINGS_SNAPSHOT.terminal,
            scrollbackLines: 2_000,
          },
        },
      },
    ])
  })

  test("a beacon removed in settings disappears from an open beacons subscription", async () => {
    const stamp = "2026-10-13T00:00:00.000Z"
    const beacon = (id: string): BeaconConfig => ({
      id,
      label: `machine-${id}`,
      publicKey: "pk",
      os: "linux",
      scope: DEFAULT_BEACON_SCOPE,
      enabled: true,
      createdAt: stamp,
      updatedAt: stamp,
    })
    let snapshot: AppSettingsSnapshot = { ...DEFAULT_APP_SETTINGS_SNAPSHOT, customBeacons: [beacon("b1"), beacon("b2")] }
    let listener: ((nextSnapshot: AppSettingsSnapshot) => void) | null = null
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      appSettings: {
        getSnapshot: () => snapshot,
        write: async () => snapshot,
        writePatch: async (patch) => {
          const removedId = patch.customBeacons?.delete?.id
          snapshot = { ...snapshot, customBeacons: snapshot.customBeacons.filter((entry) => entry.id !== removedId) }
          listener?.(snapshot)
          return snapshot
        },
        onChange: (nextListener) => {
          listener = nextListener
          return () => {
            listener = null
          }
        },
      },
      beaconRegistry: createBeaconRegistry(),
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)
    await router.handleMessage(
      ws as never,
      JSON.stringify({ v: 1, type: "subscribe", id: "beacons-sub-1", topic: { type: "beacons" } })
    )
    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "beacon-delete-1",
        command: { type: "settings.writeAppSettingsPatch", patch: { customBeacons: { delete: { id: "b2" } } } },
      })
    )

    const beaconIdsPushed = ws.sent.flatMap((envelope) => {
      const pushed = envelope as { id?: string; snapshot?: { type?: string; data?: { beacons?: Array<{ id: string }> } } }
      return pushed.id === "beacons-sub-1" ? [pushed.snapshot?.data?.beacons?.map((row) => row.id) ?? []] : []
    })
    expect(beaconIdsPushed).toEqual([["b1", "b2"], ["b1"]])
  })

  test("pushes MCP source status changes to subscribers", async () => {
    const statuses: McpSourceStatus[] = [{ id: "s1", state: "connecting", lastError: null, lastItemAt: null, itemCount: 0 }]
    let notify: () => void = () => {}
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      appSettings: { getSnapshot: () => DEFAULT_APP_SETTINGS_SNAPSHOT, write: async () => DEFAULT_APP_SETTINGS_SNAPSHOT, writePatch: async () => DEFAULT_APP_SETTINGS_SNAPSHOT, onChange: () => () => {} },
      mcpSources: {
        snapshot: () => ({ sources: statuses }),
        onStatus: (listener) => {
          notify = listener
          return () => {
            notify = () => {}
          }
        },
      },
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)
    await router.handleMessage(ws as never, JSON.stringify({ v: 1, type: "subscribe", id: "src-1", topic: { type: "mcp-sources" } }))
    statuses[0] = { ...statuses[0]!, state: "listening" }
    notify()
    router.dispose()

    const states = ws.sent.flatMap((envelope) => {
      const pushed = envelope as { id?: string; snapshot?: { data?: { sources?: Array<{ state: string }> } } }
      return pushed.id === "src-1" ? [pushed.snapshot?.data?.sources?.map((row) => row.state) ?? []] : []
    })
    expect(states).toEqual([["connecting"], ["listening"]])
  })

  test("tracks analytics preference transitions in the correct order", async () => {
    const analyticsEvents: string[] = []
    let analyticsEnabled = true
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      appSettings: {
        getSnapshot: () => ({
          ...DEFAULT_APP_SETTINGS_SNAPSHOT,
          analyticsEnabled,
        }),
        write: async (value) => {
          analyticsEnabled = value.analyticsEnabled
          return {
            ...DEFAULT_APP_SETTINGS_SNAPSHOT,
            analyticsEnabled: value.analyticsEnabled,
          }
        },
        setCloudflareTunnel: async (_patch) => ({ ...DEFAULT_APP_SETTINGS_SNAPSHOT }),
      },
      analytics: {
        track: (eventName: string) => {
          analyticsEvents.push(eventName)
        },
        trackLaunch: () => {},
      },
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "settings-disable-1",
        command: {
          type: "settings.writeAppSettings",
          analyticsEnabled: false,
        },
      })
    )

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "settings-enable-1",
        command: {
          type: "settings.writeAppSettings",
          analyticsEnabled: true,
        },
      })
    )

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "settings-enable-2",
        command: {
          type: "settings.writeAppSettings",
          analyticsEnabled: true,
        },
      })
    )

    expect(analyticsEvents).toEqual([
      "analytics_disabled",
      "analytics_enabled",
    ])
  })

  test("tracks project lifecycle analytics", async () => {
    const analyticsEvents: string[] = []
    const state = createEmptyState()
    const projectPath = await mkdtemp(path.join(tmpdir(), "kanna-router-project-"))

    try {
      const router = createWsRouter({
        store: routerStore({
          state,
          openProject: async (localPath: string, title?: string) => {
            const project = {
              id: "project-1",
              localPath,
              title: title ?? "Project",
              createdAt: Date.now(),
              updatedAt: Date.now(),
              deletedAt: null,
            }
            state.projectsById.set(project.id, project as never)
            state.projectIdsByPath.set(localPath, project.id)
            return project
          },
          getProject: () => ({
            id: "project-1",
            localPath: projectPath,
          }),
          listChatsByProject: () => [{ id: "chat-1" }, { id: "chat-2" }],
          removeProject: async () => {},
        }) as never,
        agent: {
          cancel: async () => {},
          closeChat: async () => {},
          getActiveStatuses: () => new Map(),
          getDrainingChatIds: () => new Set(),
          getWaitStartedAtByChatId: () => new Map(),
        } as never,
        analytics: {
          track: (eventName: string) => {
            analyticsEvents.push(eventName)
          },
          trackLaunch: () => {},
        },
        terminals: {
          closeByCwd: () => {},
          getSnapshot: () => null,
          onEvent: () => () => {},
        } as never,
        keybindings: {
          getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
          onChange: () => () => {},
        } as never,
        refreshDiscovery: async () => [],
        getDiscoveredProjects: () => [],
        machineDisplayName: "Local Machine",
        updateManager: null,
        pushManager: NOOP_PUSH_MANAGER,
      })
      const ws = new FakeWebSocket()

      await router.handleMessage(
        ws as never,
        JSON.stringify({
          v: 1,
          type: "command",
          id: "project-create-1",
          command: { type: "project.create", localPath: projectPath, title: "Project" },
        })
      )

      await router.handleMessage(
        ws as never,
        JSON.stringify({
          v: 1,
          type: "command",
          id: "project-remove-1",
          command: { type: "project.remove", projectId: "project-1" },
        })
      )

      expect(analyticsEvents).toEqual([
        "project_opened",
        "project_created",
        "project_removed",
      ])
    } finally {
      await rm(projectPath, { recursive: true, force: true })
    }
  })

  test("project.remove kills terminals running in the project's cwd", async () => {
    const state = createEmptyState()
    const projectPath = await mkdtemp(path.join(tmpdir(), "kanna-router-project-"))
    const closeByCwdCalls: string[] = []

    try {
      const router = createWsRouter({
        store: routerStore({
          state,
          getProject: () => ({
            id: "project-1",
            localPath: projectPath,
          }),
          listChatsByProject: () => [],
          removeProject: async () => {},
        }) as never,
        agent: {
          cancel: async () => {},
          closeChat: async () => {},
          getActiveStatuses: () => new Map(),
          getDrainingChatIds: () => new Set(),
          getWaitStartedAtByChatId: () => new Map(),
        } as never,
        analytics: {
          track: () => {},
          trackLaunch: () => {},
        },
        terminals: {
          closeByCwd: (cwd: string) => {
            closeByCwdCalls.push(cwd)
          },
          getSnapshot: () => null,
          onEvent: () => () => {},
        } as never,
        keybindings: {
          getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
          onChange: () => () => {},
        } as never,
        refreshDiscovery: async () => [],
        getDiscoveredProjects: () => [],
        machineDisplayName: "Local Machine",
        updateManager: null,
        pushManager: NOOP_PUSH_MANAGER,
      })
      const ws = new FakeWebSocket()

      await router.handleMessage(
        ws as never,
        JSON.stringify({
          v: 1,
          type: "command",
          id: "project-remove-1",
          command: { type: "project.remove", projectId: "project-1" },
        })
      )

      expect(closeByCwdCalls).toEqual([projectPath])
    } finally {
      await rm(projectPath, { recursive: true, force: true })
    }
  })

  test("project.delete deletes the project's chats, archived ones included, and its boards, and nothing of another project", async () => {
    const store = createTestEventStore(`/project-delete-${randomUUID()}`)
    await store.initialize()
    const doomed = await store.openProject("/tmp/project-delete-doomed")
    const kept = await store.openProject("/tmp/project-delete-kept")
    const activeChat = await store.createChat(doomed.id)
    const archivedChat = await store.createChat(doomed.id)
    await store.archiveChat(archivedChat.id)
    const otherChat = await store.createChat(kept.id)
    const boardRegistry = createBoardRegistry({ store: createBoardStore({ filePath: ":memory:" }) })
    const doomedBoard = boardRegistry.createBoard({ owner: { kind: "project", id: doomed.id }, title: "Doomed" })
    const keptBoard = boardRegistry.createBoard({ owner: { kind: "project", id: kept.id }, title: "Kept" })
    const router = createWsRouter({
      store,
      boardRegistry,
      agent: {
        cancel: async () => {},
        listLiveSchedules: () => [],
        cancelAutoContinue: async () => {},
        disarmCronJobsForChat: async () => {},
        closeChat: async () => {},
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
        getWaitStartedAtByChatId: () => new Map(),
      } as never,
      terminals: {
        closeByCwd: () => {},
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: { getPreferences: () => ({ globalEnabled: true, mutedProjectPaths: [], mutedChatIds: [] }) } as never,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "project-delete-1",
        command: { type: "project.delete", projectId: doomed.id },
      })
    )

    expect(ws.sent[0]).toMatchObject({ type: "ack", id: "project-delete-1", result: { deletedBoardIds: [doomedBoard.id], failures: [] } })
    expect(boardRegistry.getBoard(doomedBoard.id)).toBeNull()
    expect(boardRegistry.getBoard(keptBoard.id)?.id).toBe(keptBoard.id)
    expect(store.getChat(activeChat.id)).toBeNull()
    expect(store.getChat(archivedChat.id)).toBeNull()
    expect(store.getChat(otherChat.id)?.id).toBe(otherChat.id)
    expect(store.listProjects().map((project) => project.id)).toEqual([kept.id])
  })

  test("acks terminal.input without rebroadcasting terminal snapshots", async () => {
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
        write: () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    ws.data.subscriptions.set("sub-terminal", { type: "terminal", terminalId: "terminal-1" })
    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "terminal-input-1",
        command: {
          type: "terminal.input",
          terminalId: "terminal-1",
          data: "ls\r",
        },
      })
    )

    expect(ws.sent).toEqual([
      {
        v: PROTOCOL_VERSION,
        type: "ack",
        id: "terminal-input-1",
      },
    ])
  })

  test("subscribes and unsubscribes chat topics", async () => {
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "chat-sub-1",
        topic: { type: "chat", chatId: "chat-1" },
      })
    )

    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "chat-sub-1",
      snapshot: {
        type: "chat",
        data: null,
      },
    })

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "unsubscribe",
        id: "chat-sub-1",
      })
    )

    expect(ws.sent[1]).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "chat-sub-1",
    })
  })

  test("reuses one sidebar derivation across sockets in the same broadcast pass", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })

    let activeStatusCalls = 0
    const router = createWsRouter({
      store: routerStore({ state }) as never,
      agent: {
        getActiveStatuses: () => {
          activeStatusCalls += 1
          return new Map()
        },
        getDrainingChatIds: () => new Set(),
                getWaitStartedAtByChatId: () => new Map(),
              } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })

    const wsA = new FakeWebSocket()
    const wsB = new FakeWebSocket()
    router.handleOpen(wsA as never)
    router.handleOpen(wsB as never)
    wsA.data.subscriptions.set("sidebar-a", { type: "sidebar" })
    wsB.data.subscriptions.set("sidebar-b", { type: "sidebar" })

    await router.broadcastSnapshots()

    expect(activeStatusCalls).toBe(1)
    expect(wsA.sent).toHaveLength(1)
    expect(wsB.sent).toHaveLength(1)
  })

  test("subscribes to project git snapshots independently from chat snapshots", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })

    const router = createWsRouter({
      store: routerStore({
        state,
        getProject: () => state.projectsById.get("project-1") ?? null,
      }) as never,
      diffStore: {
        getSnapshot: () => ({
          status: "ready",
          branchName: "main",
          files: [],
          branchHistory: { entries: [] },
        }),
        refreshSnapshot: async () => false,
        listBranches: async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" }),
        previewMergeBranch: async () => ({ currentBranchName: "main", targetBranchName: "feature/test", targetDisplayName: "feature/test", status: "mergeable", commitCount: 1, hasConflicts: false, message: "ready" }),
        mergeBranch: async () => ({ ok: true, branchName: "main", snapshotChanged: false }),
        syncBranch: async () => ({ ok: true, action: "fetch", snapshotChanged: false }),
        checkoutBranch: async () => ({ ok: true, snapshotChanged: false }),
        createBranch: async () => ({ ok: true, branchName: "main", snapshotChanged: false }),
        generateCommitMessage: async () => ({ subject: "", body: "", usedFallback: true, failureMessage: null }),
        commitFiles: async () => ({ ok: true, mode: "commit_only", pushed: false, snapshotChanged: false }),
        discardFile: async () => ({ snapshotChanged: false }),
        ignoreFile: async () => ({ snapshotChanged: false }),
        readPatch: async () => ({ patch: "" }),
      } as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "project-git-sub-1",
        topic: { type: "project-git", projectId: "project-1" },
      })
    )

    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "project-git-sub-1",
      snapshot: {
        type: "project-git",
        data: {
          status: "ready",
          branchName: "main",
          files: [],
          branchHistory: { entries: [] },
        },
      },
    })
  })

  test("subscribing to project-commands returns the local catalog in the first snapshot", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })

    const router = createWsRouter({
      ...baseRouterDeps(state),
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
        getWaitStartedAtByChatId: () => new Map(),
        localCatalog: {
          list: (cwd: string) => [
            { name: "deploy", description: `from ${cwd}`, argumentHint: "", kind: "skill", scope: "project" },
            { name: "skill-stack:dokploy", description: "", argumentHint: "", kind: "skill", scope: "plugin" },
          ],
        },
      } as never,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "project-commands-sub-1",
        topic: { type: "project-commands", projectId: "project-1" },
      })
    )

    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "project-commands-sub-1",
      snapshot: {
        type: "project-commands",
        data: {
          projectId: "project-1",
          commands: [
            ...BUILTIN_SLASH_COMMANDS,
            { name: "deploy", description: "from /tmp/project", argumentHint: "", kind: "skill", scope: "project" },
            { name: "skill-stack:dokploy", description: "", argumentHint: "", kind: "skill", scope: "plugin" },
          ],
        },
      },
    })
  })

  test("project-commands for an unknown project is an empty list, not a throw", async () => {
    const router = createWsRouter({
      ...baseRouterDeps(createEmptyState()),
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
        getWaitStartedAtByChatId: () => new Map(),
        localCatalog: { list: () => [{ name: "x", description: "", argumentHint: "" }] },
      } as never,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "project-commands-sub-2",
        topic: { type: "project-commands", projectId: "ghost" },
      })
    )

    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "project-commands-sub-2",
      snapshot: { type: "project-commands", data: { projectId: "ghost", commands: [] } },
    })
  })

  test("reads diff patches through the project-scoped command", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })

    const router = createWsRouter({
      store: routerStore({
        state,
        getProject: (projectId: string) => state.projectsById.get(projectId) ?? null,
      }) as never,
      diffStore: {
        getSnapshot: () => null,
        refreshSnapshot: async () => false,
        listBranches: async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" }),
        previewMergeBranch: async () => ({ currentBranchName: "main", targetBranchName: "feature/test", targetDisplayName: "feature/test", status: "mergeable", commitCount: 1, hasConflicts: false, message: "ready" }),
        mergeBranch: async () => ({ ok: true, branchName: "main", snapshotChanged: false }),
        syncBranch: async () => ({ ok: true, action: "fetch", snapshotChanged: false }),
        checkoutBranch: async () => ({ ok: true, snapshotChanged: false }),
        createBranch: async () => ({ ok: true, branchName: "main", snapshotChanged: false }),
        generateCommitMessage: async () => ({ subject: "", body: "", usedFallback: true, failureMessage: null }),
        commitFiles: async () => ({ ok: true, mode: "commit_only", pushed: false, snapshotChanged: false }),
        discardFile: async () => ({ snapshotChanged: false }),
        ignoreFile: async () => ({ snapshotChanged: false }),
        readPatch: async () => ({ patch: "diff --git a/app.txt b/app.txt" }),
      } as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "read-patch-1",
        command: {
          type: "project.readDiffPatch",
          projectId: "project-1",
          path: "app.txt",
        },
      })
    )

    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "read-patch-1",
      result: { patch: "diff --git a/app.txt b/app.txt" },
    })
  })

  test("routes merge preview and merge commands through the diff store", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: null,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const router = createWsRouter({
      store: routerStore({
        state,
        getProject: (projectId: string) => state.projectsById.get(projectId) ?? null,
        getChat: (chatId: string) => state.chatsById.get(chatId) ?? null,
      }) as never,
      diffStore: {
        getSnapshot: () => ({ status: "ready", branchName: "main", files: [], branchHistory: { entries: [] } }),
        refreshSnapshot: async () => false,
        listBranches: async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" }),
        previewMergeBranch: async () => ({ currentBranchName: "main", targetBranchName: "feature/test", targetDisplayName: "feature/test", status: "mergeable", commitCount: 2, hasConflicts: false, message: "2 commits from feature/test will merge into main." }),
        mergeBranch: async () => ({ ok: true, branchName: "main", snapshotChanged: true }),
        syncBranch: async () => ({ ok: true, action: "fetch", snapshotChanged: false }),
        checkoutBranch: async () => ({ ok: true, snapshotChanged: false }),
        createBranch: async () => ({ ok: true, branchName: "main", snapshotChanged: false }),
        generateCommitMessage: async () => ({ subject: "", body: "", usedFallback: true, failureMessage: null }),
        commitFiles: async () => ({ ok: true, mode: "commit_only", pushed: false, snapshotChanged: false }),
        discardFile: async () => ({ snapshotChanged: false }),
        ignoreFile: async () => ({ snapshotChanged: false }),
        readPatch: async () => ({ patch: "" }),
      } as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "preview-merge-1",
        command: {
          type: "chat.previewMergeBranch",
          chatId: "chat-1",
          branch: { kind: "local", name: "feature/test" },
        },
      })
    )

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "merge-1",
        command: {
          type: "chat.mergeBranch",
          chatId: "chat-1",
          branch: { kind: "local", name: "feature/test" },
        },
      })
    )

    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "preview-merge-1",
      result: {
        currentBranchName: "main",
        targetBranchName: "feature/test",
        targetDisplayName: "feature/test",
        status: "mergeable",
        commitCount: 2,
        hasConflicts: false,
        message: "2 commits from feature/test will merge into main.",
      },
    })
    expect(ws.sent[1]).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "merge-1",
      result: {
        ok: true,
        branchName: "main",
        snapshotChanged: true,
      },
    })
  })

  test("loads older chat history pages", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: null,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const router = createWsRouter({
      store: routerStore({
        state,
        getMessagesPageBefore: () => ({
          messages: [{
            _id: "msg-1",
            kind: "assistant_text",
            createdAt: 1,
            text: "older message",
          }],
          hasOlder: false,
          olderCursor: null,
        }),
        getChat: () => state.chatsById.get("chat-1") ?? null,
      }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "history-1",
        command: {
          type: "chat.loadHistory",
          chatId: "chat-1",
          beforeCursor: "idx:100",
          limit: 100,
        },
      })
    )

    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "history-1",
      result: {
        messages: [{
          _id: "msg-1",
          kind: "assistant_text",
          createdAt: 1,
          text: "older message",
        }],
        hasOlder: false,
        olderCursor: null,
      },
    })
  })

  test("marks chats read and rebroadcasts sidebar snapshots", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: true,
      provider: null,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const store = routerStore({
      state,
      getTunnelEvents: (_chatId: string) => [] as never[],
      async setChatReadState(chatId: string, unread: boolean) {
        const chat = state.chatsById.get(chatId)
        if (!chat) throw new Error("Chat not found")
        chat.unread = unread
      },
    })

    const router = createWsRouter({
      store: routerStore(store) as never,
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
        getWaitStartedAtByChatId: () => new Map(),
      } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const wsA = new FakeWebSocket()
    const wsB = new FakeWebSocket()

    router.handleOpen(wsA as never)
    router.handleOpen(wsB as never)

    await router.handleMessage(
      wsA as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "sidebar-a",
        topic: { type: "sidebar" },
      })
    )
    await router.handleMessage(
      wsB as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "sidebar-b",
        topic: { type: "sidebar" },
      })
    )

    await router.handleMessage(
      wsA as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "mark-read-1",
        command: { type: "chat.markRead", chatId: "chat-1" },
      })
    )

    expect(wsA.sent.at(-2)).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "mark-read-1",
    })
    expect(wsA.sent.at(-1)).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "sidebar-a",
      snapshot: {
        type: "sidebar",
        data: {
          starredProjectGroups: [],
          projectGroups: [withSidebarGroupDefaults({
            groupKey: "project-1",
            localPath: "/tmp/project",
            chats: [{
              _id: "chat-1",
              _creationTime: 1,
              chatId: "chat-1",
              title: "Chat",
              status: "idle",
              unread: false,
              localPath: "/tmp/project",
              provider: null,
              activity: EMPTY_CHAT_ACTIVITY,
            }],
          })],
          stacks: [],
        },
      },
    })
    expect(wsB.sent.at(-1)).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "sidebar-b",
      snapshot: {
        type: "sidebar",
        data: {
          starredProjectGroups: [],
          projectGroups: [withSidebarGroupDefaults({
            groupKey: "project-1",
            localPath: "/tmp/project",
            chats: [{
              _id: "chat-1",
              _creationTime: 1,
              chatId: "chat-1",
              title: "Chat",
              status: "idle",
              unread: false,
              localPath: "/tmp/project",
              provider: null,
              activity: EMPTY_CHAT_ACTIVITY,
            }],
          })],
          stacks: [],
        },
      },
    })
  })

  test("reorders sidebar project groups on the server and rebroadcasts the snapshot", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project-1",
      title: "Project 1",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectsById.set("project-2", {
      id: "project-2",
      localPath: "/tmp/project-2",
      title: "Project 2",
      createdAt: 2,
      updatedAt: 2,
    })

    const setSidebarProjectOrderCalls: string[][] = []
    let sidebarProjectOrder: string[] = []
    const router = createWsRouter({
      store: routerStore({
        state,
        getSidebarProjectOrder() {
          return [...sidebarProjectOrder]
        },
        async setSidebarProjectOrder(projectIds: string[]) {
          setSidebarProjectOrderCalls.push(projectIds)
          sidebarProjectOrder = [...projectIds]
        },
      }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "sidebar-sub-1",
        topic: { type: "sidebar" },
      })
    )

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "sidebar-reorder-1",
        command: { type: "sidebar.reorderProjectGroups", projectIds: ["project-1", "project-2"] },
      })
    )

    expect(setSidebarProjectOrderCalls).toEqual([["project-1", "project-2"]])
    expect(ws.sent.at(-2)).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "sidebar-reorder-1",
    })
    expect(ws.sent.at(-1)).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "sidebar-sub-1",
      snapshot: {
        type: "sidebar",
        data: {
          starredProjectGroups: [],
          projectGroups: [
            withSidebarGroupDefaults({
              groupKey: "project-1",
              localPath: "/tmp/project-1",
              chats: [],
            }),
            withSidebarGroupDefaults({
              groupKey: "project-2",
              localPath: "/tmp/project-2",
              chats: [],
            }),
          ],
          stacks: [],
        },
      },
    })
  })

  test("forks a chat through the agent and rebroadcasts the sidebar snapshot", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: { claude: "session-1" },
      sourceHash: null,
      pendingForkSessionToken: null,
      lastTurnOutcome: null,
    })

    const forkChatCalls: string[] = []
    const router = createWsRouter({
      store: routerStore({ state }) as never,
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
        getWaitStartedAtByChatId: () => new Map(),
          forkChat: async (chatId: string) => {
          forkChatCalls.push(chatId)
          state.chatsById.set("chat-fork-1", {
            id: "chat-fork-1",
            projectId: "project-1",
            title: "Fork: Chat",
            createdAt: 2,
            updatedAt: 2,
            unread: false,
            provider: "claude",
            planMode: false,
            sessionTokensByProvider: {},
            sourceHash: null,
            pendingForkSessionToken: { provider: "claude", token: "session-1" },
            lastTurnOutcome: null,
          })
          return { chatId: "chat-fork-1" }
        },
      } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "sidebar-sub-1",
        topic: { type: "sidebar" },
      })
    )

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "fork-1",
        command: { type: "chat.fork", chatId: "chat-1" },
      })
    )

    expect(forkChatCalls).toEqual(["chat-1"])
    expect(ws.sent.at(-2)).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "fork-1",
      result: { chatId: "chat-fork-1" },
    })
    expect(ws.sent.at(-1)).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "sidebar-sub-1",
      snapshot: {
        type: "sidebar",
        data: {
          starredProjectGroups: [],
          projectGroups: [{
            ...withSidebarGroupDefaults({
              groupKey: "project-1",
              localPath: "/tmp/project",
              chats: [{
                _id: "chat-fork-1",
                _creationTime: 2,
                chatId: "chat-fork-1",
                title: "Fork: Chat",
                status: "idle",
                unread: false,
                localPath: "/tmp/project",
                provider: "claude",
                canFork: true,
                activity: EMPTY_CHAT_ACTIVITY,
              }, {
                _id: "chat-1",
                _creationTime: 1,
                chatId: "chat-1",
                title: "Chat",
                status: "idle",
                unread: false,
                localPath: "/tmp/project",
                provider: "claude",
                canFork: true,
                activity: EMPTY_CHAT_ACTIVITY,
              }],
            }),
            sourceProvider: "claude",
          }],
          stacks: [],
        },
      },
    })
  })

  test("prunes stale empty chats during explicit maintenance runs", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-stale", {
      id: "chat-stale",
      projectId: "project-1",
      title: "New Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: null,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })

    let pruneCalls = 0
    const router = createWsRouter({
      store: routerStore({
        state,
        async pruneStaleEmptyChats() {
          pruneCalls += 1
          state.chatsById.delete("chat-stale")
          return ["chat-stale"]
        },
      }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.pruneStaleEmptyChats()
    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "sidebar-sub-1",
        topic: { type: "sidebar" },
      })
    )

    expect(pruneCalls).toBe(1)
    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "sidebar-sub-1",
      snapshot: {
        type: "sidebar",
        data: {
          starredProjectGroups: [],
          projectGroups: [{
            ...withSidebarGroupDefaults({
              groupKey: "project-1",
              localPath: "/tmp/project",
              chats: [],
            }),
          }],
          stacks: [],
        },
      },
    })
  })

  test("protects draft-bearing chats during explicit maintenance runs", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-stale", {
      id: "chat-stale",
      projectId: "project-1",
      title: "New Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: null,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })

    let capturedProtectedChatIds: string[] = []
    const router = createWsRouter({
      store: routerStore({
        state,
        async pruneStaleEmptyChats(args?: { protectedChatIds?: Iterable<string> }) {
          capturedProtectedChatIds = [...(args?.protectedChatIds ?? [])]
          return []
        },
      }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "draft-protection-1",
        command: {
          type: "chat.setDraftProtection",
          chatIds: ["chat-stale"],
        },
      })
    )

    await router.pruneStaleEmptyChats()
    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "sidebar-sub-1",
        topic: { type: "sidebar" },
      })
    )

    expect(capturedProtectedChatIds).toEqual(["chat-stale"])
    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "draft-protection-1",
    })
  })

  test("broadcasts background title-generation errors to connected clients", () => {
    let reportBackgroundError: ((message: string) => void) | null | undefined
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: {
        getActiveStatuses: () => new Map(),
        getWaitStartedAtByChatId: () => new Map(),
        setBackgroundErrorReporter: (reporter: ((message: string) => void) | null) => {
          reportBackgroundError = reporter
        },
      } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    reportBackgroundError?.("[title-generation] chat chat-1 failed")

    expect(ws.sent).toEqual([
      {
        v: PROTOCOL_VERSION,
        type: "error",
        message: "[title-generation] chat chat-1 failed",
      },
    ])
  })

  test("subscribes to keybindings snapshots and writes keybindings through the router", async () => {
    const initialSnapshot: KeybindingsSnapshot = DEFAULT_KEYBINDINGS_SNAPSHOT
    const keybindings = {
      snapshot: initialSnapshot,
      getSnapshot() {
        return this.snapshot
      },
      onChange: () => () => {},
      async write(bindings: KeybindingsSnapshot["bindings"]) {
        this.snapshot = { bindings, warning: null, filePathDisplay: "~/.kanna/keybindings.json" }
        return this.snapshot
      },
    }

    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: keybindings as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "keybindings-sub-1",
        topic: { type: "keybindings" },
      })
    )

    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "keybindings-sub-1",
      snapshot: {
        type: "keybindings",
        data: keybindings.snapshot,
      },
    })

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "keybindings-write-1",
        command: {
          type: "settings.writeKeybindings",
          bindings: {
            ...DEFAULT_KEYBINDINGS,
            toggleEmbeddedTerminal: ["cmd+k"],
            toggleRightSidebar: ["ctrl+shift+b"],
            openInFinder: ["cmd+shift+g"],
            openInEditor: ["cmd+shift+p"],
            addSplitTerminal: ["cmd+alt+j"],
            jumpToSidebarChat: ["cmd+alt"],
            createChatInCurrentProject: ["cmd+alt+n"],
            openAddProject: ["cmd+alt+o"],
          },
        },
      })
    )

    await Promise.resolve()
    expect(ws.sent[1]).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "keybindings-write-1",
      result: {
        bindings: {
          ...DEFAULT_KEYBINDINGS,
          toggleEmbeddedTerminal: ["cmd+k"],
          toggleRightSidebar: ["ctrl+shift+b"],
          openInFinder: ["cmd+shift+g"],
          openInEditor: ["cmd+shift+p"],
          addSplitTerminal: ["cmd+alt+j"],
          jumpToSidebarChat: ["cmd+alt"],
          createChatInCurrentProject: ["cmd+alt+n"],
          openAddProject: ["cmd+alt+o"],
        },
        warning: null,
        filePathDisplay: "~/.kanna/keybindings.json",
      },
    })
  })

  test("subscribes to update snapshots and handles update.check commands", async () => {
    const updateManager = {
      snapshot: { ...DEFAULT_UPDATE_SNAPSHOT },
      getSnapshot() {
        return this.snapshot
      },
      onChange: () => () => {},
      async checkForUpdates({ force }: { force?: boolean }) {
        this.snapshot = {
          ...this.snapshot,
          latestVersion: force ? "0.13.0" : "0.12.1",
          status: "available",
          updateAvailable: true,
          lastCheckedAt: 123,
        }
        return this.snapshot
      },
      async installUpdate() {
        return {
          ok: false,
          action: "restart",
          errorCode: "version_not_live_yet",
          userTitle: "Update not live yet",
          userMessage: "This update is still propagating. Try again in a few minutes.",
        }
      },
    }

    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: updateManager as never,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "update-sub-1",
        topic: { type: "update" },
      })
    )

    expect(ws.sent[0]).toEqual({
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id: "update-sub-1",
      snapshot: {
        type: "update",
        data: DEFAULT_UPDATE_SNAPSHOT,
      },
    })

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "update-check-1",
        command: {
          type: "update.check",
          force: true,
        },
      })
    )

    await Promise.resolve()
    expect(ws.sent[1]).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "update-check-1",
      result: {
        currentVersion: "0.12.0",
        latestVersion: "0.13.0",
        status: "available",
        updateAvailable: true,
        lastCheckedAt: 123,
        error: null,
        installAction: "restart",
        reloadRequestedAt: null,
      },
    })

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "update-install-1",
        command: {
          type: "update.install",
        },
      })
    )

    await Promise.resolve()
    expect(ws.sent[2]).toEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "update-install-1",
      result: {
        ok: false,
        action: "restart",
        errorCode: "version_not_live_yet",
        userTitle: "Update not live yet",
        userMessage: "This update is still propagating. Try again in a few minutes.",
      },
    })
  })

  test("routes discard diff file commands through the diff store and rebroadcasts chat snapshots", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: null,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const discardCalls: Array<{ projectPath: string; path: string }> = []
    const diffStore = {
      getSnapshot: () => ({ status: "ready" as const, files: [], defaultBranchName: "main", originRepoSlug: "acme/repo", aheadCount: 0, behindCount: 0, lastFetchedAt: undefined }),
      refreshSnapshot: async () => false,
      syncBranch: async () => ({ ok: true as const, action: "fetch" as const, snapshotChanged: false }),
      generateCommitMessage: async () => ({ subject: "", body: "" }),
      commitFiles: async () => ({ ok: true as const, mode: "commit_only" as const, pushed: false, snapshotChanged: false }),
      discardFile: async (args: { projectPath: string; path: string }) => {
        discardCalls.push(args)
        return { snapshotChanged: true }
      },
      ignoreFile: async () => ({ snapshotChanged: false }),
    }

    const router = createWsRouter({
      store: routerStore({
        state,
        getChat: (chatId: string) => state.chatsById.get(chatId) ?? null,
        getProject: (projectId: string) => state.projectsById.get(projectId) ?? null,
        getRecentChatHistory: () => ({ entries: [], hasOlder: false, olderCursor: null }),
        getTunnelEvents: (_chatId: string) => [] as never[],
      }) as never,
      diffStore: diffStore as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    router.handleOpen(ws as never)
    router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "subscribe",
        id: "chat-sub",
        topic: { type: "chat", chatId: "chat-1" },
      })
    )

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "discard-1",
        command: {
          type: "chat.discardDiffFile",
          chatId: "chat-1",
          path: "app.txt",
        },
      })
    )

    expect(discardCalls).toEqual([{
      projectPath: "/tmp/project",
      path: "app.txt",
    }])
    expect(ws.sent).toContainEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "discard-1",
      result: { snapshotChanged: true },
    })
  })

  test("routes ignore diff file commands through the diff store", async () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: null,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const ignoreCalls: Array<{ projectPath: string; path: string }> = []
    const router = createWsRouter({
      store: routerStore({
        state,
        getChat: (chatId: string) => state.chatsById.get(chatId) ?? null,
        getProject: (projectId: string) => state.projectsById.get(projectId) ?? null,
      }) as never,
      diffStore: {
        getSnapshot: () => ({ status: "ready" as const, files: [], defaultBranchName: "main", originRepoSlug: "acme/repo", aheadCount: 0, behindCount: 0, lastFetchedAt: undefined }),
        refreshSnapshot: async () => false,
        syncBranch: async () => ({ ok: true as const, action: "fetch" as const, snapshotChanged: false }),
        generateCommitMessage: async () => ({ subject: "", body: "" }),
        commitFiles: async () => ({ ok: true as const, mode: "commit_only" as const, pushed: false, snapshotChanged: false }),
        discardFile: async () => ({ snapshotChanged: false }),
        ignoreFile: async (args: { projectPath: string; path: string }) => {
          ignoreCalls.push(args)
          return { snapshotChanged: false }
        },
      } as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "ignore-1",
        command: {
          type: "chat.ignoreDiffFile",
          chatId: "chat-1",
          path: "scratch.log",
        },
      })
    )

    expect(ignoreCalls).toEqual([{
      projectPath: "/tmp/project",
      path: "scratch.log",
    }])
    expect(ws.sent).toContainEqual({
      v: PROTOCOL_VERSION,
      type: "ack",
      id: "ignore-1",
      result: { snapshotChanged: false },
    })
  })


  function makeAutoContinueAgent(overrides: Record<string, unknown> = {}) {
    const appendedEvents: unknown[] = []
    return {
      appendedEvents,
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
                getWaitStartedAtByChatId: () => new Map(),
                acceptAutoContinue: async (_chatId: string, _scheduleId: string, _scheduledAt: number) => {},
        rescheduleAutoContinue: async (_chatId: string, _scheduleId: string, _scheduledAt: number) => {},
        cancelAutoContinue: async (_chatId: string, _scheduleId: string, _reason: string) => {},
        listLiveSchedules: (_chatId: string): string[] => [],
        disarmCronJobsForChat: async (_chatId: string) => {},
        cancel: async () => {},
        closeChat: async () => {},
        ...overrides,
      },
    }
  }

  function makeAutoContinueStore(state: ReturnType<typeof createEmptyState>) {
    return {
      state,
      deleteChat: async () => {},
    }
  }

  test("autoContinue.accept routes to agent.acceptAutoContinue and acks", async () => {
    const acceptCalls: Array<{ chatId: string; scheduleId: string; scheduledAt: number }> = []
    const { agent } = makeAutoContinueAgent({
      acceptAutoContinue: async (chatId: string, scheduleId: string, scheduledAt: number) => {
        acceptCalls.push({ chatId, scheduleId, scheduledAt })
      },
    })

    const router = createWsRouter({
      store: routerStore(makeAutoContinueStore(createEmptyState())) as never,
      agent: agent as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "accept-1",
        command: {
          type: "autoContinue.accept",
          chatId: "chat-1",
          scheduleId: "sched-1",
          scheduledAt: Date.now() + 60_000,
        },
      })
    )

    expect(acceptCalls).toHaveLength(1)
    expect(acceptCalls[0]!.chatId).toBe("chat-1")
    expect(acceptCalls[0]!.scheduleId).toBe("sched-1")
    expect(ws.sent).toContainEqual({ v: PROTOCOL_VERSION, type: "ack", id: "accept-1" })
  })

  test("autoContinue.reschedule routes to agent.rescheduleAutoContinue and acks", async () => {
    const rescheduleCalls: Array<{ chatId: string; scheduleId: string; scheduledAt: number }> = []
    const { agent } = makeAutoContinueAgent({
      rescheduleAutoContinue: async (chatId: string, scheduleId: string, scheduledAt: number) => {
        rescheduleCalls.push({ chatId, scheduleId, scheduledAt })
      },
    })

    const router = createWsRouter({
      store: routerStore(makeAutoContinueStore(createEmptyState())) as never,
      agent: agent as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "reschedule-1",
        command: {
          type: "autoContinue.reschedule",
          chatId: "chat-1",
          scheduleId: "sched-1",
          scheduledAt: Date.now() + 120_000,
        },
      })
    )

    expect(rescheduleCalls).toHaveLength(1)
    expect(rescheduleCalls[0]!.chatId).toBe("chat-1")
    expect(ws.sent).toContainEqual({ v: PROTOCOL_VERSION, type: "ack", id: "reschedule-1" })
  })

  test("autoContinue.cancel routes to agent.cancelAutoContinue and acks", async () => {
    const cancelCalls: Array<{ chatId: string; scheduleId: string; reason: string }> = []
    const { agent } = makeAutoContinueAgent({
      cancelAutoContinue: async (chatId: string, scheduleId: string, reason: string) => {
        cancelCalls.push({ chatId, scheduleId, reason })
      },
    })

    const router = createWsRouter({
      store: routerStore(makeAutoContinueStore(createEmptyState())) as never,
      agent: agent as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "cancel-1",
        command: {
          type: "autoContinue.cancel",
          chatId: "chat-1",
          scheduleId: "sched-1",
        },
      })
    )

    expect(cancelCalls).toHaveLength(1)
    expect(cancelCalls[0]!.reason).toBe("user")
    expect(ws.sent).toContainEqual({ v: PROTOCOL_VERSION, type: "ack", id: "cancel-1" })
  })

  test("dispatches chat.cancelSubagentRun to coordinator", async () => {
    const calls: Array<{ type: string; chatId: string; runId: string }> = []
    const { agent } = makeAutoContinueAgent({
      cancelSubagentRun: async (cmd: { type: string; chatId: string; runId: string }) => {
        calls.push(cmd)
      },
    })

    const router = createWsRouter({
      store: routerStore(makeAutoContinueStore(createEmptyState())) as never,
      agent: agent as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "cancel-subagent-1",
        command: {
          type: "chat.cancelSubagentRun",
          chatId: "chat-1",
          runId: "run-42",
        },
      })
    )

    expect(calls).toHaveLength(1)
    expect(calls[0]!.chatId).toBe("chat-1")
    expect(calls[0]!.runId).toBe("run-42")
    expect(ws.sent).toContainEqual({ v: PROTOCOL_VERSION, type: "ack", id: "cancel-subagent-1" })
  })

  test("chat.delete cancels live schedules before closing chat", async () => {
    const cancelledScheduleIds: string[] = []
    const callOrder: string[] = []

    const { agent } = makeAutoContinueAgent({
      listLiveSchedules: (_chatId: string) => ["sched-live"],
      cancelAutoContinue: async (_chatId: string, scheduleId: string, _reason: string) => {
        cancelledScheduleIds.push(scheduleId)
        callOrder.push("cancelAutoContinue")
      },
      closeChat: async () => {
        callOrder.push("closeChat")
      },
    })

    const router = createWsRouter({
      store: routerStore(makeAutoContinueStore(createEmptyState())) as never,
      agent: agent as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "delete-1",
        command: { type: "chat.delete", chatId: "chat-1" },
      })
    )

    expect(cancelledScheduleIds).toEqual(["sched-live"])
    expect(callOrder.indexOf("cancelAutoContinue")).toBeLessThan(callOrder.indexOf("closeChat"))
    expect(ws.sent).toContainEqual({ v: PROTOCOL_VERSION, type: "ack", id: "delete-1" })
  })
})

describe("ws-router project.setStar", () => {
  test("project.setStar with starred:true sets starredAt to a positive number", async () => {
    const state = createEmptyState()
    const projectPath = await mkdtemp(path.join(tmpdir(), "kanna-router-star-"))
    const setProjectStarCalls: Array<{ projectId: string; starred: boolean }> = []
    let starredAt: number | undefined

    try {
      const router = createWsRouter({
        store: routerStore({
          state,
          getProject: () => ({
            id: "project-star-1",
            localPath: projectPath,
          }),
          listChatsByProject: () => [],
          setProjectStar: async (projectId: string, starred: boolean) => {
            setProjectStarCalls.push({ projectId, starred })
            starredAt = starred ? Date.now() : undefined
          },
        }) as never,
        agent: {
          cancel: async () => {},
          closeChat: async () => {},
          getActiveStatuses: () => new Map(),
          getDrainingChatIds: () => new Set(),
          getWaitStartedAtByChatId: () => new Map(),
        } as never,
        analytics: {
          track: () => {},
          trackLaunch: () => {},
        },
        terminals: {
          closeByCwd: () => {},
          getSnapshot: () => null,
          onEvent: () => () => {},
        } as never,
        keybindings: {
          getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
          onChange: () => () => {},
        } as never,
        refreshDiscovery: async () => [],
        getDiscoveredProjects: () => [],
        machineDisplayName: "Local Machine",
        updateManager: null,
        pushManager: NOOP_PUSH_MANAGER,
      })
      const ws = new FakeWebSocket()

      await router.handleMessage(
        ws as never,
        JSON.stringify({
          v: 1,
          type: "command",
          id: "set-star-1",
          command: { type: "project.setStar", projectId: "project-star-1", starred: true },
        })
      )

      expect(setProjectStarCalls).toEqual([{ projectId: "project-star-1", starred: true }])
      expect(starredAt).toBeGreaterThan(0)
      expect(ws.sent[0]).toMatchObject({ type: "ack", id: "set-star-1" })
    } finally {
      await rm(projectPath, { recursive: true, force: true })
    }
  })

  test("project.setStar with starred:false clears starredAt", async () => {
    const state = createEmptyState()
    const projectPath = await mkdtemp(path.join(tmpdir(), "kanna-router-star-"))
    let starredAt: number | undefined = Date.now()

    try {
      const router = createWsRouter({
        store: routerStore({
          state,
          getProject: () => ({
            id: "project-star-2",
            localPath: projectPath,
          }),
          listChatsByProject: () => [],
          setProjectStar: async (_projectId: string, starred: boolean) => {
            starredAt = starred ? Date.now() : undefined
          },
        }) as never,
        agent: {
          cancel: async () => {},
          closeChat: async () => {},
          getActiveStatuses: () => new Map(),
          getDrainingChatIds: () => new Set(),
          getWaitStartedAtByChatId: () => new Map(),
        } as never,
        analytics: {
          track: () => {},
          trackLaunch: () => {},
        },
        terminals: {
          closeByCwd: () => {},
          getSnapshot: () => null,
          onEvent: () => () => {},
        } as never,
        keybindings: {
          getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
          onChange: () => () => {},
        } as never,
        refreshDiscovery: async () => [],
        getDiscoveredProjects: () => [],
        machineDisplayName: "Local Machine",
        updateManager: null,
        pushManager: NOOP_PUSH_MANAGER,
      })
      const ws = new FakeWebSocket()

      await router.handleMessage(
        ws as never,
        JSON.stringify({
          v: 1,
          type: "command",
          id: "set-star-2",
          command: { type: "project.setStar", projectId: "project-star-2", starred: false },
        })
      )

      expect(starredAt).toBeUndefined()
      expect(ws.sent[0]).toMatchObject({ type: "ack", id: "set-star-2" })
    } finally {
      await rm(projectPath, { recursive: true, force: true })
    }
  })

  test("project.setStar with unknown projectId sends error response", async () => {
    const state = createEmptyState()
    const projectPath = await mkdtemp(path.join(tmpdir(), "kanna-router-star-"))

    try {
      const router = createWsRouter({
        store: routerStore({
          state,
          getProject: () => undefined,
          listChatsByProject: () => [],
          setProjectStar: async () => {
            throw new Error("Project not found")
          },
        }) as never,
        agent: {
          cancel: async () => {},
          closeChat: async () => {},
          getActiveStatuses: () => new Map(),
          getDrainingChatIds: () => new Set(),
          getWaitStartedAtByChatId: () => new Map(),
        } as never,
        analytics: {
          track: () => {},
          trackLaunch: () => {},
        },
        terminals: {
          closeByCwd: () => {},
          getSnapshot: () => null,
          onEvent: () => () => {},
        } as never,
        keybindings: {
          getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
          onChange: () => () => {},
        } as never,
        refreshDiscovery: async () => [],
        getDiscoveredProjects: () => [],
        machineDisplayName: "Local Machine",
        updateManager: null,
        pushManager: NOOP_PUSH_MANAGER,
      })
      const ws = new FakeWebSocket()

      await router.handleMessage(
        ws as never,
        JSON.stringify({
          v: 1,
          type: "command",
          id: "set-star-3",
          command: { type: "project.setStar", projectId: "unknown-project", starred: true },
        })
      )

      expect(ws.sent[0]).toMatchObject({ type: "error", id: "set-star-3", message: "Project not found" })
    } finally {
      await rm(projectPath, { recursive: true, force: true })
    }
  })
})

test("ws-router: chat.toolRequestAnswer broadcasts chat snapshot after answering", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "kanna-ws-toolreq-broadcast-"))
  try {
    const store = createTestEventStore(dir)
    await store.initialize()

    const project = await store.openProject("/tmp/project")
    const chat = await store.createChat(project.id)

    const toolCallbackSvc = createToolCallbackService({
      store,
      serverSecret: "test-secret",
      now: () => 1_000,
    })

    const pendingPromise = toolCallbackSvc.submit({
      chatId: chat.id,
      sessionId: "sess-1",
      toolUseId: "tu-broadcast",
      toolName: "ask_user_question",
      args: { questions: [{ q: "broadcast?" }] },
      chatPolicy: POLICY_DEFAULT,
      cwd: "/tmp/project",
    })

    const pending = store.listPendingToolRequests(chat.id)
    expect(pending).toHaveLength(1)
    const toolRequestId = pending[0].id

    const router = createWsRouter({
      store: routerStore(store) as never,
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
                getWaitStartedAtByChatId: () => new Map(),
                toolCallbackService: toolCallbackSvc,
      } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })

    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)
    ws.data.subscriptions.set("chat-sub-1", { type: "chat", chatId: chat.id })

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "tool-answer-broadcast",
        command: {
          type: "chat.toolRequestAnswer",
          chatId: chat.id,
          toolRequestId,
          decision: { kind: "answer", payload: { ok: true } },
        },
      })
    )

    expect(ws.sent).toHaveLength(2)
    const ack = ws.sent[0] as { type: string; id: string }
    expect(ack.type).toBe("ack")
    expect(ack.id).toBe("tool-answer-broadcast")
    const snap = ws.sent[1] as { type: string; snapshot: { type: string } }
    expect(snap.type).toBe("snapshot")
    expect(snap.snapshot.type).toBe("chat")

    await pendingPromise
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("ws-router: chat.toolRequestAnswer throws when toolRequestId belongs to different chat", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "kanna-ws-toolreq-ownership-"))
  try {
    const store = createTestEventStore(dir)
    await store.initialize()

    const toolCallbackSvc = createToolCallbackService({
      store,
      serverSecret: "test-secret",
      now: () => 1_000,
    })

    const pendingPromise = toolCallbackSvc.submit({
      chatId: "chat-owner",
      sessionId: "sess-1",
      toolUseId: "tu-ownership",
      toolName: "ask_user_question",
      args: { questions: [] },
      chatPolicy: POLICY_DEFAULT,
      cwd: "/tmp/project",
    })

    const pending = store.listPendingToolRequests("chat-owner")
    expect(pending).toHaveLength(1)
    const toolRequestId = pending[0].id

    const router = createWsRouter({
      store: routerStore(store) as never,
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
                getWaitStartedAtByChatId: () => new Map(),
                toolCallbackService: toolCallbackSvc,
      } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })

    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "tool-answer-wrong-chat",
        command: {
          type: "chat.toolRequestAnswer",
          chatId: "chat-attacker",
          toolRequestId,
          decision: { kind: "allow" },
        },
      })
    )

    expect(ws.sent[0]).toMatchObject({ type: "error", id: "tool-answer-wrong-chat" })
    const errMsg = (ws.sent[0] as { message: string }).message
    expect(errMsg).toContain("does not belong to this chat")

    await toolCallbackSvc.cancel(toolRequestId, "test_done")
    await pendingPromise
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("ws-router: chat.toolRequestAnswer throws on invalid decision.kind", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "kanna-ws-toolreq-kind-"))
  try {
    const store = createTestEventStore(dir)
    await store.initialize()

    const toolCallbackSvc = createToolCallbackService({
      store,
      serverSecret: "test-secret",
      now: () => 1_000,
    })

    const pendingPromise = toolCallbackSvc.submit({
      chatId: "chat-kind",
      sessionId: "sess-1",
      toolUseId: "tu-kind",
      toolName: "ask_user_question",
      args: { questions: [] },
      chatPolicy: POLICY_DEFAULT,
      cwd: "/tmp/project",
    })

    const pending = store.listPendingToolRequests("chat-kind")
    expect(pending).toHaveLength(1)
    const toolRequestId = pending[0].id

    const router = createWsRouter({
      store: routerStore(store) as never,
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
                getWaitStartedAtByChatId: () => new Map(),
                toolCallbackService: toolCallbackSvc,
      } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })

    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "tool-answer-bad-kind",
        command: {
          type: "chat.toolRequestAnswer",
          chatId: "chat-kind",
          toolRequestId,
          decision: { kind: "hack" },
        },
      })
    )

    expect(ws.sent[0]).toMatchObject({ type: "error", id: "tool-answer-bad-kind" })
    const errMsg = (ws.sent[0] as { message: string }).message
    expect(errMsg).toContain("decision.kind")

    await toolCallbackSvc.cancel(toolRequestId, "test_done")
    await pendingPromise
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("ws-router: chat.toolRequestAnswer resolves a pending tool request", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "kanna-ws-toolreq-"))
  try {
    const store = createTestEventStore(dir)
    await store.initialize()

    const toolCallbackSvc = createToolCallbackService({
      store,
      serverSecret: "test-secret",
      now: () => 1_000,
    })

    const pendingPromise = toolCallbackSvc.submit({
      chatId: "chat-1",
      sessionId: "sess-1",
      toolUseId: "tu-1",
      toolName: "ask_user_question",
      args: { questions: [{ q: "ok?" }] },
      chatPolicy: POLICY_DEFAULT,
      cwd: "/tmp/project",
    })

    const pending = store.listPendingToolRequests("chat-1")
    expect(pending).toHaveLength(1)
    const toolRequestId = pending[0].id

    const router = createWsRouter({
      store: routerStore(store) as never,
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
                getWaitStartedAtByChatId: () => new Map(),
                toolCallbackService: toolCallbackSvc,
      } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })

    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "tool-answer-1",
        command: {
          type: "chat.toolRequestAnswer",
          chatId: "chat-1",
          toolRequestId,
          decision: { kind: "answer", payload: { ok: true } },
        },
      })
    )

    expect(ws.sent).toEqual([
      { v: PROTOCOL_VERSION, type: "ack", id: "tool-answer-1" },
    ])

    const result = await pendingPromise
    expect(result.status).toBe("answered")
    expect(result.decision.payload).toEqual({ ok: true })

    expect(store.getToolRequest(toolRequestId)?.status).toBe("answered")
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})


test("ws-router: a permission request another client already answered refuses the second answer and keeps the first decision", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "kanna-ws-toolreq-twice-"))
  try {
    const store = createTestEventStore(dir)
    await store.initialize()
    const toolCallbackSvc = createToolCallbackService({ store, serverSecret: "test-secret", now: () => 1_000 })
    const pendingPromise = toolCallbackSvc.submit({
      chatId: "chat-1",
      sessionId: "sess-1",
      toolUseId: "tu-1",
      toolName: "ask_user_question",
      args: { questions: [{ q: "ok?" }] },
      chatPolicy: POLICY_DEFAULT,
      cwd: "/tmp/project",
    })
    const toolRequestId = store.listPendingToolRequests("chat-1")[0].id
    const router = createWsRouter({
      store: routerStore(store) as never,
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
        getWaitStartedAtByChatId: () => new Map(),
        toolCallbackService: toolCallbackSvc,
      } as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const first = new FakeWebSocket()
    const second = new FakeWebSocket()
    router.handleOpen(first as never)
    router.handleOpen(second as never)
    const answer = (ws: FakeWebSocket, id: string, decision: { kind: "deny"; reason: string } | { kind: "allow" }) => router.handleMessage(
      ws as never,
      JSON.stringify({ v: 1, type: "command", id, command: { type: "chat.toolRequestAnswer", chatId: "chat-1", toolRequestId, decision } }),
    )

    await answer(first, "deny-1", { kind: "deny", reason: "user_canceled" })
    await answer(second, "allow-2", { kind: "allow" })

    expect(first.sent).toContainEqual({ v: PROTOCOL_VERSION, type: "ack", id: "deny-1" })
    expect(second.sent).toContainEqual({ v: PROTOCOL_VERSION, type: "error", id: "allow-2", message: DECISION_NO_LONGER_PENDING })
    const result = await pendingPromise
    expect(result.decision.kind).toBe("deny")
    expect(store.getToolRequest(toolRequestId)?.decision?.kind).toBe("deny")
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

function makeAppSettingsStub(initial?: Partial<AppSettingsSnapshot>) {
  let snapshot: AppSettingsSnapshot = { ...DEFAULT_APP_SETTINGS_SNAPSHOT, ...initial }
  const listeners: Array<(s: AppSettingsSnapshot) => void> = []

  function notify() {
    for (const l of listeners) l(snapshot)
  }

  return {
    getSnapshot: () => snapshot,
    write: async (value: { analyticsEnabled: boolean }) => {
      snapshot = { ...snapshot, analyticsEnabled: value.analyticsEnabled }
      notify()
      return snapshot
    },
    writePatch: async (patch: import("#shared/types.ts").AppSettingsPatch) => {
      if (patch.customMcpServers?.create) {
        const input = patch.customMcpServers.create
        const now = new Date().toISOString()
        const entry: McpServerConfig = {
          id: randomUUID(),
          name: input.name,
          enabled: input.enabled ?? true,
          createdAt: now,
          updatedAt: now,
          lastTest: { status: "untested" },
          ...("command" in input
            ? { transport: "stdio" as const, command: input.command, args: input.args ?? [], env: input.env ?? {}, cwd: input.cwd }
            : { transport: input.transport, url: input.url, headers: input.headers ?? {} }),
        } as McpServerConfig
        snapshot = { ...snapshot, customMcpServers: [...snapshot.customMcpServers, entry] }
      } else if (patch.customMcpServers?.update) {
        const { id, patch: p } = patch.customMcpServers.update
        snapshot = {
          ...snapshot,
          customMcpServers: snapshot.customMcpServers.map((s) =>
            s.id === id ? ({ ...s, ...p, updatedAt: new Date().toISOString() } as McpServerConfig) : s,
          ),
        }
      } else if (patch.customMcpServers?.delete) {
        snapshot = {
          ...snapshot,
          customMcpServers: snapshot.customMcpServers.filter((s) => s.id !== patch.customMcpServers?.delete?.id),
        }
      } else if (patch.customMcpServers?.setEnabled) {
        const { id, enabled } = patch.customMcpServers.setEnabled
        snapshot = {
          ...snapshot,
          customMcpServers: snapshot.customMcpServers.map((s) => (s.id === id ? { ...s, enabled } : s)),
        }
      } else if (patch.customMcpServers?.setTestResult) {
        const { id, result } = patch.customMcpServers.setTestResult
        snapshot = {
          ...snapshot,
          customMcpServers: snapshot.customMcpServers.map((s) =>
            s.id === id ? { ...s, lastTest: result } : s,
          ),
        }
      } else if (patch.customMcpServers?.setOAuthState) {
        const { id, oauth } = patch.customMcpServers.setOAuthState
        snapshot = {
          ...snapshot,
          customMcpServers: snapshot.customMcpServers.map((s) =>
            s.id === id && s.transport !== "stdio" ? { ...s, oauth } : s,
          ),
        }
      } else {
        snapshot = {
          ...snapshot,
          analyticsEnabled: patch.analyticsEnabled ?? snapshot.analyticsEnabled,
          theme: patch.theme ?? snapshot.theme,
          typography: { ...snapshot.typography, ...patch.typography },
        }
      }
      notify()
      return snapshot
    },
    onChange: (listener: (s: AppSettingsSnapshot) => void) => {
      listeners.push(listener)
      return () => {
        const idx = listeners.indexOf(listener)
        if (idx >= 0) listeners.splice(idx, 1)
      }
    },
  }
}

function makeTestRouter(
  appSettings: ReturnType<typeof makeAppSettingsStub>,
  mcpOAuthCallback?: Parameters<typeof createWsRouter>[0]["mcpOAuthCallback"],
) {
  return createWsRouter({
    store: routerStore({ state: createEmptyState() }) as never,
    agent: {
      getActiveStatuses: () => new Map(),
      getDrainingChatIds: () => new Set(),
            getWaitStartedAtByChatId: () => new Map(),
          } as never,
    terminals: {
      getSnapshot: () => null,
      onEvent: () => () => {},
    } as never,
    keybindings: {
      getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
      onChange: () => () => {},
    } as never,
    appSettings,
    mcpOAuthCallback,
    refreshDiscovery: async () => [],
    getDiscoveredProjects: () => [],
    machineDisplayName: "Local Machine",
    updateManager: null,
    pushManager: NOOP_PUSH_MANAGER,
  })
}

function serveMcpBehindOAuth() {
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (req) => {
      const { origin, pathname } = new URL(req.url)
      if (pathname === "/mcp") {
        return new Response("unauthorized", {
          status: 401,
          headers: { "www-authenticate": `Bearer resource_metadata="${origin}/resource"` },
        })
      }
      if (pathname === "/resource") return Response.json({ authorization_servers: [origin], scopes_supported: ["read"] })
      if (pathname.startsWith("/.well-known/oauth-authorization-server")) {
        return Response.json({
          issuer: origin,
          authorization_endpoint: `${origin}/authorize`,
          token_endpoint: `${origin}/token`,
          registration_endpoint: `${origin}/register`,
          response_types_supported: ["code"],
          code_challenge_methods_supported: ["S256"],
        })
      }
      if (pathname === "/register") {
        return Response.json({ client_id: "client-123", redirect_uris: ["http://localhost/callback"] }, { status: 201 })
      }
      return new Response("not found", { status: 404 })
    },
  })
  return { origin: `http://127.0.0.1:${String(server.port)}`, stop: () => server.stop(true) }
}

describe("settings.testMcpServer", () => {
  test("returns ok:false with not-found message for unknown id", async () => {
    const appSettings = makeAppSettingsStub()
    const router = makeTestRouter(appSettings)
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "test-mcp-1",
        command: { type: "settings.testMcpServer", id: "nope" },
      }),
    )

    const ack = ws.sent[0] as { type: string; id: string; result: { ok: boolean; message: string; lastTest: McpServerTestResult } }
    expect(ack.type).toBe("ack")
    expect(ack.id).toBe("test-mcp-1")
    expect(ack.result.ok).toBe(false)
    expect(ack.result.message).toContain("not found")
  })

  test("runs validator on existing entry and persists error result", async () => {
    const appSettings = makeAppSettingsStub()
    const router = makeTestRouter(appSettings)
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "create-mcp-1",
        command: {
          type: "settings.writeAppSettingsPatch",
          patch: {
            customMcpServers: {
              create: {
                name: "bad-server",
                transport: "stdio",
                command: "/does/not/exist",
                args: [],
                env: {},
              },
            },
          },
        },
      }),
    )

    const createdEntry = appSettings.getSnapshot().customMcpServers[0]
    expect(createdEntry).toBeDefined()
    const entryId = createdEntry!.id

    ws.sent.length = 0

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "test-mcp-2",
        command: { type: "settings.testMcpServer", id: entryId },
      }),
    )

    const ack = ws.sent[ws.sent.length - 1] as {
      type: string
      id: string
      result: { ok: boolean; message?: string; lastTest: McpServerTestResult }
    }
    expect(ack.type).toBe("ack")
    expect(ack.id).toBe("test-mcp-2")
    expect(ack.result.ok).toBe(false)
    expect(ack.result.message).toBeDefined()
    expect(ack.result.message).toContain("command not found")

    const persisted = appSettings.getSnapshot().customMcpServers.find((s) => s.id === entryId)
    expect(persisted?.lastTest.status).toBe("error")
  }, 15_000)

  test("injects a fresh oauth bearer when probing an authenticated server", async () => {
    let received: string | null = null as string | null
    const server = Bun.serve({
      port: 0,
      fetch: (req) => {
        received = req.headers.get("authorization")
        return new Response("nope", { status: 401 })
      },
    })
    try {
      const entry: McpServerConfig = {
        id: "oauth-1",
        name: "design",
        enabled: true,
        createdAt: "",
        updatedAt: "",
        lastTest: { status: "untested" },
        transport: "http",
        url: `http://127.0.0.1:${server.port}/mcp`,
        headers: {},
        oauth: {
          enabled: true,
          status: "authenticated",
          tokens: { access_token: "tok-123", token_type: "Bearer" },
        },
      }
      const appSettings = makeAppSettingsStub({ customMcpServers: [entry] })
      const router = makeTestRouter(appSettings)
      const ws = new FakeWebSocket()
      router.handleOpen(ws as never)

      await router.handleMessage(
        ws as never,
        JSON.stringify({
          v: 1,
          type: "command",
          id: "test-oauth-1",
          command: { type: "settings.testMcpServer", id: "oauth-1" },
        }),
      )

      expect(received).toBe("Bearer tok-123")
    } finally {
      server.stop()
    }
  }, 15_000)
})

describe("resolveMcpTestBearer", () => {
  const noopAppSettings = { getSnapshot: () => ({ customMcpServers: [authedHttp()] }), writePatch: async () => ({}) }

  function authedHttp(): McpServerConfig {
    return {
      id: "h",
      name: "design",
      enabled: true,
      createdAt: "",
      updatedAt: "",
      lastTest: { status: "untested" },
      transport: "http",
      url: "https://api.example/mcp",
      headers: {},
      oauth: {
        enabled: true,
        status: "authenticated",
        tokens: { access_token: "tok-123", token_type: "Bearer" },
      },
    }
  }

  test("returns the access token for an authenticated oauth server", async () => {
    expect(await resolveMcpTestBearer(authedHttp(), noopAppSettings)).toBe("tok-123")
  })

  test("returns undefined for a stdio server", async () => {
    const entry: McpServerConfig = {
      id: "s",
      name: "s",
      enabled: true,
      createdAt: "",
      updatedAt: "",
      lastTest: { status: "untested" },
      transport: "stdio",
      command: "x",
      args: [],
      env: {},
    }
    expect(await resolveMcpTestBearer(entry, noopAppSettings)).toBeUndefined()
  })

  test("returns undefined for an unauthenticated oauth server", async () => {
    const entry = { ...authedHttp(), oauth: { enabled: true, status: "unauthenticated" as const } }
    expect(await resolveMcpTestBearer(entry, noopAppSettings)).toBeUndefined()
  })
})

describe("settings.startMcpOAuth + settings.completeMcpOAuth", () => {
  function httpEntry(id: string, url: string): McpServerConfig {
    return {
      id, name: "design", enabled: true,
      createdAt: "", updatedAt: "", lastTest: { status: "untested" },
      transport: "http", url, headers: {},
      oauth: { enabled: true, status: "unauthenticated" },
    }
  }

  test("startMcpOAuth returns ok:false for unknown id", async () => {
    const appSettings = makeAppSettingsStub()
    const router = makeTestRouter(appSettings)
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)
    await router.handleMessage(ws as never, JSON.stringify({
      v: 1, type: "command", id: "oauth-start-1",
      command: { type: "settings.startMcpOAuth", id: "does-not-exist" },
    }))
    const ack = ws.sent[0] as { result: { ok: boolean; error: string } }
    expect(ack.result.ok).toBe(false)
    expect(ack.result.error).toMatch(/not found/)
  })

  test("startMcpOAuth returns ok:false for stdio transport", async () => {
    const appSettings = makeAppSettingsStub({
      customMcpServers: [{
        id: "stdio-1", name: "stdio", enabled: true,
        createdAt: "", updatedAt: "", lastTest: { status: "untested" },
        transport: "stdio", command: "node", args: [], env: {},
      }],
    })
    const router = makeTestRouter(appSettings)
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)
    await router.handleMessage(ws as never, JSON.stringify({
      v: 1, type: "command", id: "oauth-start-2",
      command: { type: "settings.startMcpOAuth", id: "stdio-1" },
    }))
    const ack = ws.sent[0] as { result: { ok: boolean } }
    expect(ack.result.ok).toBe(false)
  })

  test("completeMcpOAuth returns ok:false for unknown id", async () => {
    const appSettings = makeAppSettingsStub()
    const router = makeTestRouter(appSettings)
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)
    await router.handleMessage(ws as never, JSON.stringify({
      v: 1, type: "command", id: "oauth-complete-1",
      command: { type: "settings.completeMcpOAuth", id: "does-not-exist", callbackUrl: "http://localhost/callback?code=X&state=Y" },
    }))
    const ack = ws.sent[0] as { result: { ok: boolean } }
    expect(ack.result.ok).toBe(false)
  })

  test("startMcpOAuth replies with the server's sign-in URL and persists the flow that URL belongs to", async () => {
    const mcp = serveMcpBehindOAuth()
    try {
      const appSettings = makeAppSettingsStub({ customMcpServers: [httpEntry("http-1", `${mcp.origin}/mcp`)] })
      const router = makeTestRouter(appSettings, { arm: () => true, dispose: () => {} })

      const envelope = await router.dispatchCommand({ type: "settings.startMcpOAuth", id: "http-1" })

      expect(envelope).toMatchObject({
        type: "ack",
        result: { ok: true, authorizationUrl: expect.stringContaining(`${mcp.origin}/authorize?`), callbackListening: true },
      })
      const { authorizationUrl } = (envelope as { result: { authorizationUrl: string } }).result
      const signIn = new URL(authorizationUrl).searchParams
      expect(signIn.get("client_id")).toBe("client-123")
      expect(signIn.get("state")).toMatch(/.+/)
      expect(appSettings.getSnapshot().customMcpServers[0]).toMatchObject({ oauth: { flow: { state: signIn.get("state") } } })
    } finally {
      await mcp.stop()
    }
  })
})

describe("settings.writeAppSettingsPatch customMcpServers", () => {
  test("create persists entry end-to-end", async () => {
    const appSettings = makeAppSettingsStub()
    const router = makeTestRouter(appSettings)
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "patch-create-1",
        command: {
          type: "settings.writeAppSettingsPatch",
          patch: {
            customMcpServers: {
              create: {
                name: "my-server",
                transport: "stdio",
                command: "node",
                args: ["server.js"],
                env: {},
              },
            },
          },
        },
      }),
    )

    const ack = ws.sent[ws.sent.length - 1] as { type: string; id: string; result: AppSettingsSnapshot }
    expect(ack.type).toBe("ack")
    expect(ack.id).toBe("patch-create-1")

    expect(ack.result.customMcpServers).toHaveLength(1)
    expect(ack.result.customMcpServers[0]!.name).toBe("my-server")
    expect(ack.result.customMcpServers[0]!.lastTest.status).toBe("untested")
  })
})


async function waitForLastTest(
  settings: { getSnapshot(): { customMcpServers: McpServerConfig[] } },
  id: string,
  predicate: (lt: McpServerTestResult) => boolean,
  timeoutMs = 5_000,
): Promise<McpServerTestResult> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const entry = settings.getSnapshot().customMcpServers.find((s) => s.id === id)
    if (entry && predicate(entry.lastTest)) return entry.lastTest
    await new Promise((r) => setTimeout(r, 25))
  }
  throw new Error("waitForLastTest: timeout")
}

describe("settings.writeAppSettingsPatch auto-test", () => {
  test("auto-test fires after create: lastTest transitions from untested → pending → error", async () => {
    const appSettings = makeAppSettingsStub()
    const router = makeTestRouter(appSettings)
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "auto-create-1",
        command: {
          type: "settings.writeAppSettingsPatch",
          patch: {
            customMcpServers: {
              create: {
                name: "auto-test-server",
                transport: "stdio",
                command: "/does/not/exist",
                args: [],
                env: {},
              },
            },
          },
        },
      }),
    )

    const ack = ws.sent[ws.sent.length - 1] as { type: string; id: string }
    expect(ack.type).toBe("ack")
    expect(ack.id).toBe("auto-create-1")

    const entryId = appSettings.getSnapshot().customMcpServers[0]!.id

    const lastTest = await waitForLastTest(
      appSettings,
      entryId,
      (lt) => lt.status !== "untested" && lt.status !== "pending",
      5_000,
    )

    expect(lastTest.status).toBe("error")
    expect((lastTest as { status: "error"; message: string }).message.toLowerCase()).toContain("command not found")
  }, 10_000)

  test("auto-test fires after update: lastTest is updated to new validator result", async () => {
    const appSettings = makeAppSettingsStub()
    const router = makeTestRouter(appSettings)
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "auto-update-create",
        command: {
          type: "settings.writeAppSettingsPatch",
          patch: {
            customMcpServers: {
              create: {
                name: "updatable-server",
                transport: "stdio",
                command: "/does/not/exist",
                args: [],
                env: {},
              },
            },
          },
        },
      }),
    )

    const entryId = appSettings.getSnapshot().customMcpServers[0]!.id

    await waitForLastTest(appSettings, entryId, (lt) => lt.status !== "untested" && lt.status !== "pending", 5_000)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "auto-update-patch",
        command: {
          type: "settings.writeAppSettingsPatch",
          patch: {
            customMcpServers: {
              update: {
                id: entryId,
                patch: { command: "/also/does/not/exist" },
              },
            },
          },
        },
      }),
    )

    const lastTest = await waitForLastTest(
      appSettings,
      entryId,
      (lt) => lt.status !== "untested" && lt.status !== "pending",
      5_000,
    )

    expect(lastTest.status).toBe("error")
    expect((lastTest as { status: "error"; message: string }).message.toLowerCase()).toContain("command not found")
  }, 15_000)

  test("auto-test does NOT fire on setEnabled or setTestResult", async () => {
    const appSettings = makeAppSettingsStub()
    const router = makeTestRouter(appSettings)
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "no-fire-create",
        command: {
          type: "settings.writeAppSettingsPatch",
          patch: {
            customMcpServers: {
              create: {
                name: "no-refire-server",
                transport: "stdio",
                command: "/does/not/exist",
                args: [],
                env: {},
              },
            },
          },
        },
      }),
    )

    const entryId = appSettings.getSnapshot().customMcpServers[0]!.id

    await waitForLastTest(appSettings, entryId, (lt) => lt.status !== "untested" && lt.status !== "pending", 5_000)

    const capturedLastTest = appSettings.getSnapshot().customMcpServers.find((s) => s.id === entryId)!.lastTest

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "no-fire-setenabled",
        command: {
          type: "settings.writeAppSettingsPatch",
          patch: {
            customMcpServers: { setEnabled: { id: entryId, enabled: false } },
          },
        },
      }),
    )

    await new Promise((r) => setTimeout(r, 200))

    const currentLastTest = appSettings.getSnapshot().customMcpServers.find((s) => s.id === entryId)!.lastTest
    expect(currentLastTest).toEqual(capturedLastTest)
  })

  test("share.mint command dispatches to sessionShare.mintToken", async () => {
    const mintResult = { ok: true as const, data: { summary: { tokenId: "tok-1", chatId: "chat-1", url: "https://example.com/share/tok-1", expiresAt: 9999, createdAt: 1000, revoked: false } } }
    const mintToken = async (_req: unknown) => mintResult
    const fakeSessionShare = { mintToken, revokeToken: async () => ({ ok: true as const, data: { tokenId: "tok-1" } }), listSharesForChat: () => [] } as never

    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
      sessionShare: fakeSessionShare,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({ v: 1, type: "command", id: "mint-1", command: { type: "share.mint", payload: { chatId: "chat-1" } } }),
    )

    expect(ws.sent).toEqual([{ v: PROTOCOL_VERSION, type: "ack", id: "mint-1", result: { ok: true, kind: "mint", data: mintResult.data } }])
  })

  test("share.revoke command dispatches to sessionShare.revokeToken", async () => {
    const revokeResult = { ok: true as const, data: { tokenId: "tok-2" } }
    const revokeToken = async (_req: unknown) => revokeResult
    const fakeSessionShare = { mintToken: async () => revokeResult, revokeToken, listSharesForChat: () => [] } as never

    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
      sessionShare: fakeSessionShare,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({ v: 1, type: "command", id: "revoke-1", command: { type: "share.revoke", payload: { tokenId: "tok-2" } } }),
    )

    expect(ws.sent).toEqual([{ v: PROTOCOL_VERSION, type: "ack", id: "revoke-1", result: { ok: true, kind: "revoke", data: revokeResult.data } }])
  })

  test("share.list returns shares from sessionShare.listSharesForChat", async () => {
    const shares = [{ tokenId: "tok-3", chatId: "chat-3", url: "https://example.com/share/tok-3", expiresAt: 9999, createdAt: 1000, revoked: false }]
    const listSharesForChat = (_chatId: string) => shares
    const fakeSessionShare = { mintToken: async () => ({ ok: false as const, error: { kind: "no_tunnel" as const } }), revokeToken: async () => ({ ok: false as const, error: { kind: "not_found" as const } }), listSharesForChat } as never

    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
      sessionShare: fakeSessionShare,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({ v: 1, type: "command", id: "list-1", command: { type: "share.list", payload: { chatId: "chat-3" } } }),
    )

    expect(ws.sent).toEqual([{ v: PROTOCOL_VERSION, type: "ack", id: "list-1", result: { ok: true, kind: "list", data: { shares } } }])
  })
})

describe("settings.listOpenRouterModels", () => {
  test("returns the model list from injected listOpenRouterModels dep", async () => {
    const MODELS: OpenRouterModel[] = [{ id: "a/b", label: "A B", contextLength: 100 }]
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      listOpenRouterModels: async () => MODELS,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({ v: 1, type: "command", id: "or-models-1", command: { type: "settings.listOpenRouterModels" } }),
    )

    expect(ws.sent).toEqual([{ v: PROTOCOL_VERSION, type: "ack", id: "or-models-1", result: MODELS }])
  })

  test("returns empty array when listOpenRouterModels dep is not provided", async () => {
    const router = createWsRouter({
      store: routerStore({ state: createEmptyState() }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({ v: 1, type: "command", id: "or-models-2", command: { type: "settings.listOpenRouterModels" } }),
    )

    expect(ws.sent).toEqual([{ v: PROTOCOL_VERSION, type: "ack", id: "or-models-2", result: [] }])
  })
})

describe("chat.ops delta broadcast", () => {
  async function setupOpsRouter() {
    const store = createTestEventStore(`/ops-test-${randomUUID()}`)
    await store.initialize()
    const project = await store.openProject("/tmp/ops-project")
    const chat = await store.createChat(project.id)
    const router = createWsRouter({
      store: routerStore(store) as never,
      agent: {
        getActiveStatuses: () => new Map(),
        getDrainingChatIds: () => new Set(),
                getWaitStartedAtByChatId: () => new Map(),
              } as never,
      terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
      keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)
    await router.handleMessage(
      ws as never,
      JSON.stringify({ v: 1, type: "subscribe", id: "chat-sub-ops", topic: { type: "chat", chatId: chat.id } })
    )
    return { store, chat, router, ws }
  }

  function isRecordEnvelope(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null
  }

  test("tracked subscriber receives entries.append ops instead of snapshots", async () => {
    const { store, chat, router, ws } = await setupOpsRouter()

    const first = ws.sent[0]
    if (!isRecordEnvelope(first)) throw new Error("missing initial envelope")
    expect(first.type).toBe("snapshot")

    await store.appendMessage(chat.id, { _id: "t-1", createdAt: 1, kind: "assistant_text", text: "hello" })
    await store.flush()
    await router.broadcastChatAndSidebar(chat.id)

    const second = ws.sent[ws.sent.length - 1]
    if (!isRecordEnvelope(second)) throw new Error("missing broadcast envelope")
    expect(second.type).toBe("event")
    const event = second.event
    if (!isRecordEnvelope(event)) throw new Error("missing event payload")
    expect(event.type).toBe("chat.ops")
    expect(event.chatId).toBe(chat.id)
    expect(event.toSeq).toBe(1)
    const ops = event.ops
    if (!Array.isArray(ops)) throw new Error("ops not array")
    const appendOps = ops.filter((op) => isRecordEnvelope(op) && op.kind === "entries.append")
    expect(appendOps).toHaveLength(1)
  })

  test("ring gap falls back to a full snapshot and re-arms tracking", async () => {
    const { store, chat, router, ws } = await setupOpsRouter()

    for (let i = 0; i < 600; i++) {
      store.chatOps.record(chat.id, {
        kind: "entries.append",
        entries: [{ _id: `gap-${i}`, createdAt: i, kind: "assistant_text", text: String(i) }],
      })
    }
    await router.broadcastChatAndSidebar(chat.id)

    const last = ws.sent[ws.sent.length - 1]
    if (!isRecordEnvelope(last)) throw new Error("missing envelope after gap")
    expect(last.type).toBe("snapshot")
    const snapshot = last.snapshot
    if (!isRecordEnvelope(snapshot)) throw new Error("missing snapshot payload")
    const data = snapshot.data
    if (!isRecordEnvelope(data)) throw new Error("missing snapshot data")
    expect(data.seq).toBe(600)

    await store.appendMessage(chat.id, { _id: "after-gap", createdAt: 999, kind: "assistant_text", text: "back" })
    await store.flush()
    await router.broadcastChatAndSidebar(chat.id)
    const afterGap = ws.sent[ws.sent.length - 1]
    if (!isRecordEnvelope(afterGap)) throw new Error("missing envelope after re-arm")
    expect(afterGap.type).toBe("event")
  })
})

describe("ws-router programmatic access", () => {
  function createProgrammaticRouter(storeOverrides: object = {}, routerOptions: object = {}) {
    return createWsRouter({
      ...routerOptions,
      store: routerStore({ state: createEmptyState(), ...storeOverrides }) as never,
      agent: { getActiveStatuses: () => new Map(), getDrainingChatIds: () => new Set(), getWaitStartedAtByChatId: () => new Map() } as never,
      terminals: {
        getSnapshot: () => null,
        onEvent: () => () => {},
      } as never,
      keybindings: {
        getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
        onChange: () => () => {},
      } as never,
      refreshDiscovery: async () => [],
      getDiscoveredProjects: () => [],
      machineDisplayName: "Local Machine",
      updateManager: null,
      pushManager: NOOP_PUSH_MANAGER,
    })
  }

  test("dispatchCommand resolves system.ping to an ack envelope", async () => {
    const router = createProgrammaticRouter()

    const envelope = await router.dispatchCommand({ type: "system.ping" })

    expect(envelope.type).toBe("ack")
    expect(envelope.v).toBe(PROTOCOL_VERSION)
  })

  test("handleMessage rejects a command whose params break the schema and never runs its handler", async () => {
    const renamed: string[] = []
    const router = createProgrammaticRouter({
      renameChat: async (_chatId: string, title: string) => {
        renamed.push(title)
      },
    })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "bad-rename",
        command: { type: "chat.rename", chatId: "chat-1", title: 42 },
      }),
    )

    expect(ws.sent).toHaveLength(1)
    expect(ws.sent[0]).toMatchObject({ type: "error", id: "bad-rename", message: expect.stringContaining("title") })
    expect(renamed).toEqual([])
  })

  test("a serviceBus command other than resetStore is rejected and leaves the store alone", async () => {
    let resets = 0
    const router = createProgrammaticRouter({}, { serviceBus: { resetStore: async () => { resets += 1 } } })
    const ws = new FakeWebSocket()

    await router.handleMessage(
      ws as never,
      JSON.stringify({ v: 1, type: "command", id: "bus-other", command: { type: "serviceBus.wipeEverything" } }),
    )

    expect(ws.sent[0]).toMatchObject({ type: "error", id: "bus-other" })
    expect(resets).toBe(0)
  })

  test("dispatchCommand turns a throwing handler into an error envelope carrying its message", async () => {
    const router = createProgrammaticRouter({
      renameChat: async () => {
        throw new Error("Chat not found")
      },
    })

    const envelope = await router.dispatchCommand({ type: "chat.rename", chatId: "missing", title: "x" })

    expect(envelope.type).toBe("error")
    if (envelope.type !== "error") throw new Error("expected an error envelope")
    expect(envelope.message).toBe("Chat not found")
  })

  describe("command origin", () => {
    const MCP_ORIGIN = { kind: "remote_mcp", clientId: "client-1", clientName: "ChatGPT", via: "oauth", tool: "send_message", callId: "call-1" } as const
    const FORGED_ORIGIN = { kind: "remote_mcp", clientId: "forged", via: "oauth", tool: "send_message", callId: "forged-call" } as const

    function routerRecordingSends() {
      const sent: ClientCommand[] = []
      const router = createWsRouter({
        store: routerStore({ state: createEmptyState() }) as never,
        agent: {
          getActiveStatuses: () => new Map(),
          getDrainingChatIds: () => new Set(),
          getWaitStartedAtByChatId: () => new Map(),
          send: async (command: ClientCommand) => {
            sent.push(command)
            return { chatId: "chat-1" }
          },
          enqueue: async (command: ClientCommand) => {
            sent.push(command)
            return { queuedMessageId: "queued-1" }
          },
        } as never,
        terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
        keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
        refreshDiscovery: async () => [],
        getDiscoveredProjects: () => [],
        machineDisplayName: "Local Machine",
        updateManager: null,
        pushManager: NOOP_PUSH_MANAGER,
      })
      return { router, sent }
    }

    test("a chat.send dispatched with an origin reaches the agent labelled with it", async () => {
      const { router, sent } = routerRecordingSends()

      await router.dispatchCommand({ type: "chat.send", chatId: "chat-1", content: "hi" }, MCP_ORIGIN)

      expect(sent).toEqual([{ type: "chat.send", chatId: "chat-1", content: "hi", origin: MCP_ORIGIN }])
    })

    test("a message.enqueue dispatched with an origin reaches the agent labelled with it", async () => {
      const { router, sent } = routerRecordingSends()

      await router.dispatchCommand({ type: "message.enqueue", chatId: "chat-1", content: "later" }, MCP_ORIGIN)

      expect(sent).toEqual([{ type: "message.enqueue", chatId: "chat-1", content: "later", origin: MCP_ORIGIN }])
    })

    test("an origin written into the command by the caller is replaced by the dispatch origin", async () => {
      const { router, sent } = routerRecordingSends()

      await router.dispatchCommand({ type: "chat.send", chatId: "chat-1", content: "hi", origin: FORGED_ORIGIN }, MCP_ORIGIN)

      expect(sent).toEqual([{ type: "chat.send", chatId: "chat-1", content: "hi", origin: MCP_ORIGIN }])
    })

    test("a browser socket cannot label its own message as coming from MCP", async () => {
      const { router, sent } = routerRecordingSends()
      const ws = new FakeWebSocket()
      router.handleOpen(ws as never)

      await router.handleMessage(
        ws as never,
        JSON.stringify({ v: 1, type: "command", id: "send-1", command: { type: "chat.send", chatId: "chat-1", content: "hi", origin: FORGED_ORIGIN } }),
      )
      await router.handleMessage(
        ws as never,
        JSON.stringify({ v: 1, type: "command", id: "enqueue-1", command: { type: "message.enqueue", chatId: "chat-1", content: "later", origin: FORGED_ORIGIN } }),
      )

      expect(sent).toEqual([
        { type: "chat.send", chatId: "chat-1", content: "hi" },
        { type: "message.enqueue", chatId: "chat-1", content: "later" },
      ])
    })
  })

  test("readSnapshot returns the current snapshot for a topic without a connection", () => {
    const router = createProgrammaticRouter()

    const envelope = router.readSnapshot({ type: "sidebar" })

    expect(envelope.type).toBe("snapshot")
    if (envelope.type !== "snapshot") throw new Error("expected a snapshot envelope")
    expect(envelope.snapshot.type).toBe("sidebar")
  })
})
