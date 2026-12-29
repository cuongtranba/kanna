import { MEMORY_SETTINGS_DEFAULTS } from "#shared/settings/memory.ts"
import { describe, expect, test } from "vite-plus/test"
import { defaultRunEnvironment, RUN_QUOTA_PAUSE_DEFAULTS } from "#shared/run-environments/settings.ts"
import {
  AUTH_DEFAULTS,
  CLAUDE_AUTH_DEFAULTS,
  CLAUDE_DRIVER_DEFAULTS,
  CLAUDE_LIFECYCLE_DEFAULTS,
  CLOUDFLARE_TUNNEL_DEFAULTS,
  PACKAGE_UPDATE_SETTINGS_DEFAULTS,
  PLUGIN_SETTINGS_DEFAULTS,
  REMOTE_MCP_SETTINGS_DEFAULTS,
  PUSH_DEFAULTS,
  TELEMETRY_DEFAULTS,
  TYPOGRAPHY_DEFAULTS,
  UPLOAD_DEFAULTS,
  type AppSettingsSnapshot,
  type McpServerConfig,
} from "#shared/types.ts"
import { buildAgentAppSettingsView } from "#server/server.ts"
import { DEFAULT_TAB_MIN_WIDTH } from "#shared/pane-tab-width.ts"

function makeSnapshot(overrides: Partial<AppSettingsSnapshot> = {}): AppSettingsSnapshot {
  return {
    analyticsEnabled: true,
    claudeCodeMode: true,
    workspaceBoundaryForNewProjects: false,
    claudeAutoCompactWindow: "auto",
    theme: "system",
    typography: TYPOGRAPHY_DEFAULTS,
    chatSoundPreference: "always",
    chatSoundId: "funk",
    terminal: { scrollbackLines: 1000, minColumnWidth: 450 },
    panes: { tabMinWidth: DEFAULT_TAB_MIN_WIDTH },
    editor: { preset: "vscode", commandTemplate: "code {path}" },
    defaultProvider: "last_used",
    providerDefaults: {
      claude: {
        model: "claude-opus-4-7",
        modelOptions: { reasoningEffort: "high", contextWindow: "1m" },
        planMode: false,
      },
      codex: {
        model: "gpt-5.5",
        modelOptions: { reasoningEffort: "high", fastMode: false },
        planMode: false,
      },
      antigravity: { model: "gemini-4-carbon", modelOptions: { reasoningEffort: "medium" }, planMode: false },
      openrouter: {
        model: "moonshotai/kimi-k2.5:nitro",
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
    filePathDisplay: "/tmp/settings.json",
    cloudflareTunnel: CLOUDFLARE_TUNNEL_DEFAULTS,
    push: PUSH_DEFAULTS,
    telemetry: TELEMETRY_DEFAULTS,
    auth: AUTH_DEFAULTS,
    claudeAuth: CLAUDE_AUTH_DEFAULTS,
    uploads: UPLOAD_DEFAULTS,
    subagents: [],
    customMcpServers: [],
    customBeacons: [],
    customModels: [],
    customProviders: [],
    runEnvironments: [defaultRunEnvironment("local")],
    runQuotaPause: RUN_QUOTA_PAUSE_DEFAULTS,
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
    rendering: { holdHiddenLiveText: false, highlightInWorker: false, terminalWebgl: false },
    memory: MEMORY_SETTINGS_DEFAULTS,
      installedPlugins: [],
    ...overrides,
  }
}

describe("buildAgentAppSettingsView", () => {
  test("forwards globalPromptAppend so the agent suffix builder receives it", () => {
    const view = buildAgentAppSettingsView(
      makeSnapshot({
        globalPromptAppend: "1. Always using the C3 skill, no deal.\n2. Must using the question tool when asking the user",
      }),
    )

    expect(view.globalPromptAppend).toBe(
      "1. Always using the C3 skill, no deal.\n2. Must using the question tool when asking the user",
    )
  })

  test("forwards providerDefaults so a server-originated turn can fall back to the configured model", () => {
    const view = buildAgentAppSettingsView(
      makeSnapshot({
        providerDefaults: {
          claude: { model: "claude-opus-5", modelOptions: { reasoningEffort: "high", contextWindow: "1m" }, planMode: false },
          codex: { model: "gpt-5.5", modelOptions: { reasoningEffort: "high", fastMode: false }, planMode: false },
          antigravity: { model: "gemini-4-carbon", modelOptions: { reasoningEffort: "medium" }, planMode: false },
          openrouter: { model: "moonshotai/kimi-k2.5", modelOptions: {}, planMode: false },
          custom: { model: "", modelOptions: {}, planMode: false },
        },
      }),
    )

    expect(view.providerDefaults.claude.model).toBe("claude-opus-5")
    expect(view.providerDefaults.claude.modelOptions.contextWindow).toBe("1m")
  })

  test("forwards claudeDriver lifecycle", () => {
    const view = buildAgentAppSettingsView(
      makeSnapshot({
        claudeDriver: {
          lifecycle: { ...CLAUDE_LIFECYCLE_DEFAULTS, idleTimeoutMs: 1234 },
        },
      }),
    )

    expect(view.claudeDriver.lifecycle.idleTimeoutMs).toBe(1234)
  })

  test("preserves an empty globalPromptAppend rather than coercing to undefined", () => {
    const view = buildAgentAppSettingsView(makeSnapshot({ globalPromptAppend: "" }))
    expect(view.globalPromptAppend).toBe("")
  })

  test("forwards customMcpServers so the agent receives the user's MCP entries", () => {
    const context7: McpServerConfig = {
      id: "mcp-context7",
      name: "context7",
      enabled: true,
      createdAt: "2026-06-03T00:00:00.000Z",
      updatedAt: "2026-06-03T00:00:00.000Z",
      lastTest: { status: "ok", testedAt: "2026-06-03T00:00:00.000Z", toolCount: 2 },
      transport: "stdio",
      command: "npx",
      args: ["-y", "@upstash/context7-mcp"],
      env: {},
    }
    const view = buildAgentAppSettingsView(makeSnapshot({ customMcpServers: [context7] }))
    expect(view.customMcpServers).toEqual([context7])
  })

  test("returns exactly the keys the AgentCoordinator consumes", () => {
    const view = buildAgentAppSettingsView(makeSnapshot())
    expect(Object.keys(view).sort()).toEqual([
      "claudeAutoCompactWindow",
      "claudeCodeMode",
      "claudeDriver",
      "customMcpServers",
      "customModels",
      "customProviders",
      "globalPromptAppend",
      "liveModels",
      "mcpSources",
      "providerDefaults",
      "runEnvironments",
      "runQuotaPause",
      "subagentRuntime",
    ])
  })

  test("forwards the cached live model lists so a turn can run a model the static catalog lacks", () => {
    const live = { claude: null, codex: { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }], defaultModel: "gpt-6.3-astra" } }
    expect(buildAgentAppSettingsView(makeSnapshot(), live).liveModels).toEqual(live)
    expect(buildAgentAppSettingsView(makeSnapshot()).liveModels).toEqual({ claude: null, codex: null })
  })
})
