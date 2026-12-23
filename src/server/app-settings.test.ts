import { afterEach, describe, expect, test } from "vite-plus/test"
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { AUTH_DEFAULTS, CLAUDE_AUTH_DEFAULTS, CLAUDE_DRIVER_DEFAULTS, CLAUDE_LIFECYCLE_DEFAULTS, CLOUDFLARE_TUNNEL_DEFAULTS, DEFAULT_OPENROUTER_SDK_MODEL, GLOBAL_PROMPT_APPEND_MAX_CHARS, mergeCustomModels, PACKAGE_UPDATE_CHECK_INTERVAL_MAX_MS, PACKAGE_UPDATE_CHECK_INTERVAL_MIN_MS, PACKAGE_UPDATE_SETTINGS_DEFAULTS, PLUGIN_SETTINGS_DEFAULTS, REMOTE_MCP_SETTINGS_DEFAULTS, PROVIDERS, PUSH_DEFAULTS,
  TELEMETRY_DEFAULTS, TYPOGRAPHY_DEFAULTS, UPLOAD_DEFAULTS } from "#shared/types.ts"
import { AppSettingsManager, readAppSettingsSnapshot, seedCustomModelsFromBuiltins } from "#server/app-settings.ts"
import type { AppSettingsSnapshot, McpOAuthState, SubagentInput } from "#shared/types.ts"
import { DEFAULT_BEACON_SCOPE } from "#shared/beacon-scope.ts"
import { DEFAULT_TAB_MIN_WIDTH, MAX_TAB_WIDTH } from "#shared/pane-tab-width.ts"
import { SERVICE_BUS_PUBLIC_DEFAULTS } from "#shared/service-bus/jetstream-config.ts"

let tempDirs: string[] = []
let activeManagers: AppSettingsManager[] = []

afterEach(async () => {
  for (const mgr of activeManagers) {
    mgr.dispose()
  }
  activeManagers = []
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })))
  tempDirs = []
})

function trackManager(manager: AppSettingsManager): AppSettingsManager {
  activeManagers.push(manager)
  return manager
}

async function createTempFilePath() {
  const dir = await mkdtemp(path.join(tmpdir(), "kanna-settings-"))
  tempDirs.push(dir)
  return path.join(dir, "settings.json")
}

async function writeSettingsFile(content: Record<string, unknown>) {
  const filePath = await createTempFilePath()
  await writeFile(filePath, JSON.stringify(content), "utf8")
  return filePath
}

function expectedSettingsSnapshot(filePath: string, overrides: Partial<AppSettingsSnapshot> = {}): AppSettingsSnapshot {
  return {
    analyticsEnabled: true,
    claudeCodeMode: true,
    workspaceBoundaryForNewProjects: false,
    claudeAutoCompactWindow: "auto",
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
        model: "claude-opus-5-5",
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
    filePathDisplay: filePath,
    cloudflareTunnel: CLOUDFLARE_TUNNEL_DEFAULTS,
    push: PUSH_DEFAULTS,
    telemetry: TELEMETRY_DEFAULTS,
    auth: AUTH_DEFAULTS,
    claudeAuth: CLAUDE_AUTH_DEFAULTS,
    uploads: UPLOAD_DEFAULTS,
    subagents: [],
    customMcpServers: [],
    customBeacons: [],
    customModels: seedCustomModelsFromBuiltins(),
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
    ...overrides,
  }
}

describe("readAppSettingsSnapshot", () => {
  test("returns defaults when the file does not exist", async () => {
    const filePath = await createTempFilePath()
    const snapshot = await readAppSettingsSnapshot(filePath)

    expect(snapshot).toEqual(expectedSettingsSnapshot(filePath))
  })

  test("returns a warning when the file contains invalid json", async () => {
    const filePath = await createTempFilePath()
    await writeFile(filePath, "{not-json", "utf8")

    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.analyticsEnabled).toBe(true)
    expect(snapshot.warning).toContain("invalid JSON")
  })
})

describe("AppSettingsManager", () => {
  test("creates a settings file with analytics enabled and a stable anonymous id", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))

    await manager.initialize()

    const payload = JSON.parse(await readFile(filePath, "utf8")) as {
      analyticsEnabled: boolean
      analyticsUserId: string
    }
    expect(payload.analyticsEnabled).toBe(true)
    expect(payload.analyticsUserId).toMatch(/^anon_/)
    expect(manager.getSnapshot()).toEqual(expectedSettingsSnapshot(filePath))

    manager.dispose()
  })

  test("workspaceBoundaryForNewProjects defaults to off and round-trips through writePatch", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))

    await manager.initialize()
    expect(manager.getSnapshot().workspaceBoundaryForNewProjects).toBe(false)

    const snapshot = await manager.writePatch({ workspaceBoundaryForNewProjects: true })
    const payload = JSON.parse(await readFile(filePath, "utf8")) as { workspaceBoundaryForNewProjects: boolean }

    expect(snapshot.workspaceBoundaryForNewProjects).toBe(true)
    expect(payload.workspaceBoundaryForNewProjects).toBe(true)

    manager.dispose()
  })

  test("claudeCodeMode defaults to on and round-trips through writePatch", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))

    await manager.initialize()
    expect(manager.getSnapshot().claudeCodeMode).toBe(true)

    const snapshot = await manager.writePatch({ claudeCodeMode: false })
    const payload = JSON.parse(await readFile(filePath, "utf8")) as { claudeCodeMode: boolean }

    expect(snapshot.claudeCodeMode).toBe(false)
    expect(payload.claudeCodeMode).toBe(false)

    manager.dispose()
  })

  test("claudeAutoCompactWindow defaults to auto and a whole-100K window round-trips through writePatch", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))

    await manager.initialize()
    expect(manager.getSnapshot().claudeAutoCompactWindow).toBe("auto")

    const snapshot = await manager.writePatch({ claudeAutoCompactWindow: 600_000 })
    const payload = JSON.parse(await readFile(filePath, "utf8")) as { claudeAutoCompactWindow: number }

    expect(snapshot.claudeAutoCompactWindow).toBe(600_000)
    expect(payload.claudeAutoCompactWindow).toBe(600_000)
    expect(snapshot.warning).toBeNull()
  })

  test.each([50_000, 1_234_567, 150_000, "400k"])("claudeAutoCompactWindow %s falls back to auto with a warning", async (value) => {
    const filePath = await writeSettingsFile({ claudeAutoCompactWindow: value })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.claudeAutoCompactWindow).toBe("auto")
    expect(snapshot.warning).toContain("claudeAutoCompactWindow")
  })

  test("writes analyticsEnabled without replacing the stored user id", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))

    await manager.initialize()
    const initialPayload = JSON.parse(await readFile(filePath, "utf8")) as {
      analyticsEnabled: boolean
      analyticsUserId: string
    }

    const snapshot = await manager.write({ analyticsEnabled: false })
    const nextPayload = JSON.parse(await readFile(filePath, "utf8")) as {
      analyticsEnabled: boolean
      analyticsUserId: string
    }

    expect(snapshot).toEqual(expectedSettingsSnapshot(filePath, { analyticsEnabled: false }))
    expect(nextPayload.analyticsEnabled).toBe(false)
    expect(nextPayload.analyticsUserId).toBe(initialPayload.analyticsUserId)

    manager.dispose()
  })

  test("patches expanded settings without replacing the stored user id", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))

    await manager.initialize()
    const initialPayload = JSON.parse(await readFile(filePath, "utf8")) as {
      analyticsUserId: string
    }

    const snapshot = await manager.writePatch({
      theme: "dark",
      chatSoundId: "glass",
      terminal: { scrollbackLines: 2_500 },
      editor: { preset: "vscode" },
      providerDefaults: {
        codex: {
          modelOptions: { reasoningEffort: "high", fastMode: true },
        },
      },
    })
    const nextPayload = JSON.parse(await readFile(filePath, "utf8")) as {
      analyticsUserId: string
      theme: string
      chatSoundId: string
      terminal: { scrollbackLines: number; minColumnWidth: number }
      editor: { preset: string; commandTemplate: string }
      providerDefaults: { codex: { modelOptions: { fastMode: boolean } } }
    }

    expect(snapshot.theme).toBe("dark")
    expect(snapshot.chatSoundId).toBe("glass")
    expect(snapshot.terminal.scrollbackLines).toBe(2_500)
    expect(snapshot.terminal.minColumnWidth).toBe(450)
    expect(snapshot.editor.preset).toBe("vscode")
    expect(snapshot.editor.commandTemplate).toBe("cursor {path}")
    expect(snapshot.providerDefaults.codex.modelOptions.fastMode).toBe(true)
    expect(nextPayload.analyticsUserId).toBe(initialPayload.analyticsUserId)
    expect(nextPayload.theme).toBe("dark")
    expect(nextPayload.chatSoundId).toBe("glass")

    manager.dispose()
  })
})

describe("pane tab width normalization", () => {
  test("defaults to the icon-only floor when the file says nothing", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.panes.tabMinWidth).toBe(DEFAULT_TAB_MIN_WIDTH)
  })

  test("clamps a hand-edited value into the strip's own range", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true, panes: { tabMinWidth: 5_000 } })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.panes.tabMinWidth).toBe(MAX_TAB_WIDTH)
  })

  test("round-trips a patch through the file", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()

    const snapshot = await manager.writePatch({ panes: { tabMinWidth: 140 } })
    expect(snapshot.panes.tabMinWidth).toBe(140)
    expect(await readAppSettingsSnapshot(filePath)).toMatchObject({ panes: { tabMinWidth: 140 } })

    manager.dispose()
  })
})

describe("cloudflareTunnel normalization", () => {
  test("normalizes missing cloudflareTunnel block to defaults", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.cloudflareTunnel).toEqual({
      enabled: false,
      cloudflaredPath: "cloudflared",
      mode: "always-ask",
    })
  })

  test("preserves valid cloudflareTunnel settings", async () => {
    const filePath = await writeSettingsFile({
      cloudflareTunnel: { enabled: true, cloudflaredPath: "/usr/local/bin/cloudflared", mode: "auto-expose" },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.cloudflareTunnel).toEqual({
      enabled: true,
      cloudflaredPath: "/usr/local/bin/cloudflared",
      mode: "auto-expose",
    })
  })

  test("rejects invalid mode and resets to default with warning", async () => {
    const filePath = await writeSettingsFile({
      cloudflareTunnel: { enabled: true, cloudflaredPath: "cloudflared", mode: "garbage" },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.cloudflareTunnel.mode).toBe("always-ask")
    expect(snapshot.warning).toContain("cloudflareTunnel.mode")
  })

  test("defaults push.contactSubject when absent", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.push.contactSubject).toBe(PUSH_DEFAULTS.contactSubject)
    expect(snapshot.warning).toBeNull()
  })

  test("preserves a valid push.contactSubject", async () => {
    const filePath = await writeSettingsFile({
      push: { contactSubject: "mailto:me@corp.com" },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.push.contactSubject).toBe("mailto:me@corp.com")
  })

  test("rejects an invalid push.contactSubject and resets to default with warning", async () => {
    const filePath = await writeSettingsFile({
      push: { contactSubject: "mailto:kanna@localhost" },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.push.contactSubject).toBe(PUSH_DEFAULTS.contactSubject)
    expect(snapshot.warning).toContain("push.contactSubject")
  })

  test("writeAppSettingsPatch persists a valid push.contactSubject and rejects an invalid one", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.writePatch({ push: { contactSubject: "https://kanna.example.dev" } })
    expect((await readAppSettingsSnapshot(filePath)).push.contactSubject).toBe(
      "https://kanna.example.dev",
    )
    await manager.writePatch({ push: { contactSubject: "mailto:x@localhost" } })
    expect((await readAppSettingsSnapshot(filePath)).push.contactSubject).toBe(
      PUSH_DEFAULTS.contactSubject,
    )
  })

  test("defaults telemetry when absent (enabled, lowbit collector)", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.telemetry).toEqual(TELEMETRY_DEFAULTS)
    expect(snapshot.warning).toBeNull()
  })

  test("preserves telemetry.enabled=false and trims the endpoint's trailing slash", async () => {
    const filePath = await writeSettingsFile({
      telemetry: { enabled: false, endpoint: "https://collector.example.dev/" },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.telemetry).toEqual({ enabled: false, endpoint: "https://collector.example.dev" })
  })

  test("rejects a non-url telemetry.endpoint with a warning and keeps the default", async () => {
    const filePath = await writeSettingsFile({
      telemetry: { endpoint: "not-a-url" },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.telemetry.endpoint).toBe(TELEMETRY_DEFAULTS.endpoint)
    expect(snapshot.warning).toContain("telemetry.endpoint")
  })

  test("writePatch({telemetry:{enabled:false}}) persists and keeps the endpoint", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.writePatch({ telemetry: { enabled: false } })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.telemetry).toEqual({ enabled: false, endpoint: TELEMETRY_DEFAULTS.endpoint })
  })

  test("setCloudflareTunnel persists patch to disk and round-trips through readAppSettingsSnapshot", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.setCloudflareTunnel({ enabled: true, mode: "auto-expose" })
    const reloaded = await readAppSettingsSnapshot(filePath)
    expect(reloaded.cloudflareTunnel).toEqual({
      enabled: true,
      cloudflaredPath: "cloudflared",
      mode: "auto-expose",
    })
  })

  test("write() preserves cloudflareTunnel across analytics-only updates", async () => {
    const filePath = await writeSettingsFile({
      analyticsEnabled: true,
      cloudflareTunnel: { enabled: true, cloudflaredPath: "/opt/cloudflared", mode: "auto-expose" },
    })
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.write({ analyticsEnabled: false })
    const reloaded = await readAppSettingsSnapshot(filePath)
    expect(reloaded.cloudflareTunnel).toEqual({
      enabled: true,
      cloudflaredPath: "/opt/cloudflared",
      mode: "auto-expose",
    })
  })
})

describe("uploads normalization", () => {
  test("returns defaults when uploads block missing", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.uploads).toEqual({ maxFileSizeMb: 2048 })
  })

  test("preserves valid maxFileSizeMb", async () => {
    const filePath = await writeSettingsFile({ uploads: { maxFileSizeMb: 250 } })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.uploads.maxFileSizeMb).toBe(250)
  })

  test("clamps out-of-range values and emits warning", async () => {
    const filePath = await writeSettingsFile({ uploads: { maxFileSizeMb: 99999 } })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.uploads.maxFileSizeMb).toBe(51200)
    expect(snapshot.warning).toContain("uploads.maxFileSizeMb")
  })

  test("rejects non-number maxFileSizeMb and falls back to default", async () => {
    const filePath = await writeSettingsFile({ uploads: { maxFileSizeMb: "big" } })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.uploads.maxFileSizeMb).toBe(2048)
    expect(snapshot.warning).toContain("uploads.maxFileSizeMb must be a number")
  })

  test("setUploads persists patch and round-trips through readAppSettingsSnapshot", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.setUploads({ maxFileSizeMb: 500 })
    const reloaded = await readAppSettingsSnapshot(filePath)
    expect(reloaded.uploads.maxFileSizeMb).toBe(500)
    manager.dispose()
  })

  test("setUploads throws on invalid value", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    let lowError: unknown
    try { await manager.setUploads({ maxFileSizeMb: 0 }) } catch (error) { lowError = error }
    expect((lowError as Error)?.message).toMatch(/between/)
    let highError: unknown
    try { await manager.setUploads({ maxFileSizeMb: 99999 }) } catch (error) { highError = error }
    expect((highError as Error)?.message).toMatch(/between/)
    manager.dispose()
  })
})

describe("remoteMcp settings", () => {
  test("defaults to enabled with no public url", async () => {
    const filePath = await writeSettingsFile({ analyticsEnabled: true })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.remoteMcp).toEqual({ enabled: true, publicUrl: null })
  })

  test("a public url is reduced to its origin and a bad one is dropped with a warning", async () => {
    const good = await readAppSettingsSnapshot(await writeSettingsFile({ remoteMcp: { publicUrl: "https://kanna.example.dev/some/path?x=1" } }))
    expect(good.remoteMcp.publicUrl).toBe("https://kanna.example.dev")

    const lan = await readAppSettingsSnapshot(await writeSettingsFile({ remoteMcp: { enabled: false, publicUrl: "http://192.168.1.5:3210" } }))
    expect(lan.remoteMcp).toEqual({ enabled: false, publicUrl: null })
    expect(lan.warning).toContain("remoteMcp.publicUrl")
  })

  test("a patch merges field by field and survives a reload", async () => {
    const filePath = await writeSettingsFile({ remoteMcp: { enabled: true, publicUrl: "https://kanna.example.dev" } })
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()

    const afterDisable = await manager.writePatch({ remoteMcp: { enabled: false } })
    expect(afterDisable.remoteMcp).toEqual({ enabled: false, publicUrl: "https://kanna.example.dev" })

    await manager.writePatch({ remoteMcp: { publicUrl: null } })
    const reloaded = await readAppSettingsSnapshot(filePath)
    expect(reloaded.remoteMcp).toEqual({ enabled: false, publicUrl: null })
  })
})

describe("AppSettingsManager.setClaudeAuth", () => {
  test("persists tokens and round-trips", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kanna-settings-"))
    const filePath = path.join(dir, "settings.json")
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    const snapshot = await mgr.setClaudeAuth({
      tokens: [{
        id: "t1", label: "prod", token: "sk-ant-abc",
        status: "active", limitedUntil: null,
        lastUsedAt: null, lastErrorAt: null, lastErrorMessage: null, addedAt: 100,
      }],
    })
    expect(snapshot.claudeAuth.tokens).toHaveLength(1)
    expect(snapshot.claudeAuth.tokens[0]?.label).toBe("prod")

    const raw = JSON.parse(await readFile(filePath, "utf8"))
    expect(raw.claudeAuth.tokens[0].token).toBe("sk-ant-abc")

    mgr.dispose()
  })

  test("setClaudeAuth accepts a concurrencyDefault above the former cap of 5", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    const snapshot = await mgr.setClaudeAuth({ concurrencyDefault: 12 })
    expect(snapshot.claudeAuth.concurrencyDefault).toBe(12)
  })

  test("setClaudeAuth rejects a concurrencyDefault below the minimum", async () => {
    const mgr = trackManager(new AppSettingsManager(path.join(tmpdir(), "kanna-settings-unused.json")))
    await expect(mgr.setClaudeAuth({ concurrencyDefault: 0 })).rejects.toThrow(/concurrencyDefault/)
  })

  test("normalizer keeps high concurrency values from file without warning", async () => {
    const filePath = await writeSettingsFile({
      claudeAuth: {
        concurrencyDefault: 20,
        tokens: [{ id: "t1", label: "prod", token: "sk-ant-abc", maxConcurrent: 30, addedAt: 1 }],
      },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.claudeAuth.concurrencyDefault).toBe(20)
    expect(snapshot.claudeAuth.tokens[0]?.maxConcurrent).toBe(30)
    expect(snapshot.warning ?? "").not.toMatch(/concurrenc/i)
  })

  test("normalizer clamps sub-minimum concurrency values and warns", async () => {
    const filePath = await writeSettingsFile({
      claudeAuth: {
        concurrencyDefault: 0,
        tokens: [{ id: "t1", label: "prod", token: "sk-ant-abc", maxConcurrent: -2, addedAt: 1 }],
      },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.claudeAuth.concurrencyDefault).toBe(1)
    expect(snapshot.claudeAuth.tokens[0]?.maxConcurrent).toBe(1)
    expect(snapshot.warning).toMatch(/concurrencyDefault/)
    expect(snapshot.warning).toMatch(/maxConcurrent/)
  })

  test("normalizer round-trips a token baseUrl and strips its trailing slash", async () => {
    const filePath = await writeSettingsFile({
      claudeAuth: {
        concurrencyDefault: 1,
        tokens: [
          { id: "t1", label: "proxy", token: "sk-ant-abc", baseUrl: "https://proxy.example/", addedAt: 1 },
          { id: "t2", label: "direct", token: "sk-ant-def", addedAt: 2 },
        ],
      },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.claudeAuth.tokens[0]?.baseUrl).toBe("https://proxy.example")
    expect(snapshot.claudeAuth.tokens[1]).not.toHaveProperty("baseUrl")
    expect(snapshot.warning ?? "").not.toMatch(/baseUrl/)
  })

  test("normalizer drops a non-URL token baseUrl and warns", async () => {
    const filePath = await writeSettingsFile({
      claudeAuth: {
        concurrencyDefault: 1,
        tokens: [{ id: "t1", label: "proxy", token: "sk-ant-abc", baseUrl: "proxy.example", addedAt: 1 }],
      },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.claudeAuth.tokens[0]).not.toHaveProperty("baseUrl")
    expect(snapshot.warning).toMatch(/baseUrl/)
  })

  test("mutateTokenStatus updates one field without disturbing others", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kanna-settings-"))
    const filePath = path.join(dir, "settings.json")
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    await mgr.setClaudeAuth({
      tokens: [{
        id: "t1", label: "prod", token: "sk-ant-abc",
        status: "active", limitedUntil: null,
        lastUsedAt: null, lastErrorAt: null, lastErrorMessage: null, addedAt: 100,
      }],
    })
    await mgr.mutateTokenStatus("t1", { status: "limited", limitedUntil: 9999 })
    const snapshot = mgr.getSnapshot()
    expect(snapshot.claudeAuth.tokens[0]?.status).toBe("limited")
    expect(snapshot.claudeAuth.tokens[0]?.limitedUntil).toBe(9999)
    expect(snapshot.claudeAuth.tokens[0]?.token).toBe("sk-ant-abc")

    mgr.dispose()
  })

  test("reload race with partial JSON does not clobber in-memory tokens", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kanna-settings-"))
    const filePath = path.join(dir, "settings.json")
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    await mgr.setClaudeAuth({
      tokens: [{
        id: "t1", label: "prod", token: "sk-ant-abc",
        status: "active", limitedUntil: null,
        lastUsedAt: null, lastErrorAt: null, lastErrorMessage: null, addedAt: 100,
      }],
    })

    await writeFile(filePath, "{ \"claudeAuth\": { \"tokens\":", "utf8")

    let caught: unknown = null
    try {
      await mgr.reload()
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(SyntaxError)

    expect(mgr.getSnapshot().claudeAuth.tokens).toHaveLength(1)
    expect(mgr.getSnapshot().claudeAuth.tokens[0]?.token).toBe("sk-ant-abc")

    mgr.dispose()
  })

  test("writes are atomic — no observer ever sees an empty/partial file", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kanna-settings-"))
    const filePath = path.join(dir, "settings.json")
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    await mgr.setClaudeAuth({
      tokens: [{
        id: "t1", label: "prod", token: "sk-ant-abc",
        status: "active", limitedUntil: null,
        lastUsedAt: null, lastErrorAt: null, lastErrorMessage: null, addedAt: 100,
      }],
    })

    let stop = false
    const reader = (async () => {
      while (!stop) {
        try {
          const text = await readFile(filePath, "utf8")
          const parsed = JSON.parse(text)
          expect(parsed.claudeAuth.tokens[0]?.token).toBe("sk-ant-abc")
        } catch (err) {
          if ((err as NodeJS.ErrnoException)?.code === "ENOENT") continue
          throw err
        }
      }
    })()

    for (let i = 0; i < 50; i++) {
      await mgr.mutateTokenStatus("t1", { lastUsedAt: i })
    }
    stop = true
    await reader

    expect(mgr.getSnapshot().claudeAuth.tokens[0]?.token).toBe("sk-ant-abc")
    mgr.dispose()
  })
})

describe("subagent CRUD", () => {
  function baseInput(overrides: Partial<SubagentInput> = {}): SubagentInput {
    return {
      name: "reviewer",
      provider: "claude",
      model: "claude-opus-4-7",
      modelOptions: { reasoningEffort: "medium", contextWindow: "1m" },
      systemPrompt: "You review changes.",
      contextScope: "previous-assistant-reply",
      ...overrides,
    }
  }

  test("create returns the new subagent", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    const result = await mgr.createSubagent(baseInput())

    expect("id" in result).toBe(true)
    if (!("id" in result)) return
    expect(result.name).toBe("reviewer")
    expect(result.provider).toBe("claude")
    expect(mgr.getSnapshot().subagents).toHaveLength(1)
    mgr.dispose()
  })

  test("create rejects duplicate names case-insensitively", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    await mgr.createSubagent(baseInput({ name: "alpha" }))
    const result = await mgr.createSubagent(baseInput({ name: "ALPHA" }))

    expect("code" in result && result.code).toBe("DUPLICATE_NAME")
    mgr.dispose()
  })

  test("create rejects reserved and invalid names", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    expect("code" in await mgr.createSubagent(baseInput({ name: "agent" }))).toBe(true)
    expect(await mgr.createSubagent(baseInput({ name: "agent" }))).toMatchObject({ code: "RESERVED_NAME" })
    expect(await mgr.createSubagent(baseInput({ name: "foo/bar" }))).toMatchObject({ code: "INVALID_CHAR" })
    expect(await mgr.createSubagent(baseInput({ name: "   " }))).toMatchObject({ code: "EMPTY_NAME" })
    expect(await mgr.createSubagent(baseInput({ name: ".hidden" }))).toMatchObject({ code: "INVALID_CHAR" })
    mgr.dispose()
  })

  test("maxTurns: valid on create, invalid values dropped, null patch clears", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    const created = await mgr.createSubagent(baseInput({ maxTurns: 50 }))
    expect("id" in created).toBe(true)
    if (!("id" in created)) return
    expect(created.maxTurns).toBe(50)

    const bad = await mgr.createSubagent(baseInput({ name: "bad-turns", maxTurns: -3 }))
    if (!("id" in bad)) return
    expect(bad.maxTurns).toBeUndefined()
    const frac = await mgr.createSubagent(baseInput({ name: "frac-turns", maxTurns: 2.5 }))
    if (!("id" in frac)) return
    expect(frac.maxTurns).toBeUndefined()

    const updated = await mgr.updateSubagent(created.id, { maxTurns: 200 })
    if (!("id" in updated)) return
    expect(updated.maxTurns).toBe(200)
    const cleared = await mgr.updateSubagent(created.id, { maxTurns: null })
    if (!("id" in cleared)) return
    expect(cleared.maxTurns).toBeUndefined()
    await mgr.updateSubagent(created.id, { maxTurns: 75 })
    const kept = await mgr.updateSubagent(created.id, { description: "unrelated" })
    if (!("id" in kept)) return
    expect(kept.maxTurns).toBe(75)
    mgr.dispose()
  })

  test("allowBeaconTools is off by default, persists across reload and can be granted then revoked", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    const created = await mgr.createSubagent(baseInput())
    if (!("id" in created)) throw new Error("setup failed")
    expect(created.allowBeaconTools).toBeUndefined()

    const granted = await mgr.updateSubagent(created.id, { allowBeaconTools: true })
    if (!("id" in granted)) throw new Error("grant failed")
    expect(granted.allowBeaconTools).toBe(true)
    mgr.dispose()

    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()
    expect(reloaded.getSnapshot().subagents.find((s) => s.id === created.id)?.allowBeaconTools).toBe(true)

    const revoked = await reloaded.updateSubagent(created.id, { allowBeaconTools: false })
    if (!("id" in revoked)) throw new Error("revoke failed")
    expect(revoked.allowBeaconTools).toBeUndefined()
    reloaded.dispose()
  })

  test("update renames and bumps updatedAt", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const created = await mgr.createSubagent(baseInput({ name: "old" }))
    if (!("id" in created)) throw new Error("setup failed")

    const updated = await mgr.updateSubagent(created.id, { name: "new" })

    expect("id" in updated).toBe(true)
    if (!("id" in updated)) return
    expect(updated.name).toBe("new")
    expect(updated.updatedAt).toBeGreaterThanOrEqual(created.createdAt)
    mgr.dispose()
  })

  test("update non-existent id returns NOT_FOUND", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    await expect(mgr.updateSubagent("nope", { name: "x" })).resolves.toMatchObject({ code: "NOT_FOUND" })
    mgr.dispose()
  })

  test("deleteSubagent removes only the subagent it names", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const doomed = await mgr.createSubagent(baseInput({ name: "doomed" }))
    const kept = await mgr.createSubagent(baseInput({ name: "kept" }))
    if (!("id" in doomed) || !("id" in kept)) throw new Error("setup failed")

    await mgr.deleteSubagent(doomed.id)

    expect(mgr.getSnapshot().subagents.map((subagent) => subagent.id)).toEqual([kept.id])
    mgr.dispose()
  })

  test("restriction rejects absolute path with INVALID_PATH", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const result = await mgr.createSubagent(baseInput({ name: "abs", workingDir: "/etc" }))
    expect(result).toMatchObject({ code: "INVALID_PATH" })
    mgr.dispose()
  })

  test("restriction rejects parent-escape with PATH_ESCAPE", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const result = await mgr.createSubagent(baseInput({ name: "escape", allowedPaths: ["../other"] }))
    expect(result).toMatchObject({ code: "PATH_ESCAPE" })
    mgr.dispose()
  })

  test("restriction rejects empty allowedPaths array", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const result = await mgr.createSubagent(baseInput({ name: "empty", allowedPaths: [] }))
    expect(result).toMatchObject({ code: "EMPTY_ALLOWED_PATHS" })
    mgr.dispose()
  })

  test("restriction on codex subagent rejected with RESTRICTION_NOT_SUPPORTED", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const result = await mgr.createSubagent(baseInput({
      name: "codex-restricted",
      provider: "codex",
      model: "gpt-5-codex",
      modelOptions: { reasoningEffort: "medium", fastMode: false },
      workingDir: "docs",
    }))
    expect(result).toMatchObject({ code: "RESTRICTION_NOT_SUPPORTED" })
    mgr.dispose()
  })

  test("restriction validation applied on update too", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const created = await mgr.createSubagent(baseInput({ name: "updme" }))
    if (!("id" in created)) throw new Error("setup failed")
    const result = await mgr.updateSubagent(created.id, { workingDir: "/etc" })
    expect(result).toMatchObject({ code: "INVALID_PATH" })
    mgr.dispose()
  })

  test("restriction fields round-trip and clear via null patch", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    const created = await mgr.createSubagent(baseInput({
      name: "restricted",
      workingDir: "docs",
      allowedPaths: ["docs", "wiki"],
    }))
    if (!("id" in created)) throw new Error("setup failed")
    expect(created.workingDir).toBe("docs")
    expect(created.allowedPaths).toEqual(["docs", "wiki"])

    const cleared = await mgr.updateSubagent(created.id, { workingDir: null, allowedPaths: null })
    if (!("id" in cleared)) throw new Error("clear failed")
    expect(cleared.workingDir).toBeUndefined()
    expect(cleared.allowedPaths).toBeUndefined()
    mgr.dispose()
  })

  test("old settings (no restriction fields) load with undefined fields", async () => {
    const filePath = await createTempFilePath()
    const legacy = {
      subagents: [{
        id: "legacy-1",
        name: "legacy",
        provider: "claude",
        model: "claude-opus-4-7",
        modelOptions: { reasoningEffort: "medium", contextWindow: "1m" },
        systemPrompt: "old",
        contextScope: "previous-assistant-reply",
        createdAt: 1,
        updatedAt: 1,
      }],
    }
    await Bun.write(filePath, JSON.stringify(legacy))
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const loaded = mgr.getSnapshot().subagents[0]
    expect(loaded?.id).toBe("legacy-1")
    expect(loaded?.workingDir).toBeUndefined()
    expect(loaded?.allowedPaths).toBeUndefined()
    mgr.dispose()
  })

  test("legacy subagent without triggerMode loads with triggerMode === auto", async () => {
    const filePath = await createTempFilePath()
    const legacy = {
      subagents: [{
        id: "legacy-trigger-1",
        name: "legacytrigger",
        provider: "claude",
        model: "claude-opus-4-7",
        modelOptions: { reasoningEffort: "medium", contextWindow: "1m" },
        systemPrompt: "old",
        contextScope: "previous-assistant-reply",
        createdAt: 1,
        updatedAt: 1,
      }],
    }
    await Bun.write(filePath, JSON.stringify(legacy))
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const loaded = mgr.getSnapshot().subagents[0]
    expect(loaded?.id).toBe("legacy-trigger-1")
    expect(loaded?.triggerMode).toBe("auto")
    mgr.dispose()
  })

  test("subagent with triggerMode manual round-trips to manual", async () => {
    const filePath = await createTempFilePath()
    const data = {
      subagents: [{
        id: "manual-trigger-1",
        name: "manualtrigger",
        provider: "claude",
        model: "claude-opus-4-7",
        modelOptions: { reasoningEffort: "medium", contextWindow: "1m" },
        systemPrompt: "test",
        contextScope: "previous-assistant-reply",
        triggerMode: "manual",
        createdAt: 1,
        updatedAt: 1,
      }],
    }
    await Bun.write(filePath, JSON.stringify(data))
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const loaded = mgr.getSnapshot().subagents[0]
    expect(loaded?.id).toBe("manual-trigger-1")
    expect(loaded?.triggerMode).toBe("manual")
    mgr.dispose()
  })

  test("CRUD round-trip survives reload", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const created = await mgr.createSubagent(baseInput({ name: "x" }))
    if (!("id" in created)) throw new Error("setup failed")
    mgr.dispose()

    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()

    expect(reloaded.getSnapshot().subagents).toHaveLength(1)
    expect(reloaded.getSnapshot().subagents[0]?.id).toBe(created.id)
    reloaded.dispose()
  })
})

describe("claudeDriver settings", () => {
  test("defaults to the default lifecycle when file missing", async () => {
    const filePath = await createTempFilePath()
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.claudeDriver.lifecycle.idleTimeoutMs).toBe(600_000)
    expect(snapshot.claudeDriver.lifecycle.maxConcurrent).toBe(4)
  })

  test("setClaudeDriver persists lifecycle", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    try {
      await mgr.setClaudeDriver({
        lifecycle: { idleTimeoutMs: 900_000, maxConcurrent: 2 },
      })
      expect(mgr.getSnapshot().claudeDriver).toEqual({
        lifecycle: { idleTimeoutMs: 900_000, maxConcurrent: 2 },
      })
    } finally {
      mgr.dispose()
    }

    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()
    try {
      expect(reloaded.getSnapshot().claudeDriver.lifecycle.idleTimeoutMs).toBe(900_000)
      expect(reloaded.getSnapshot().claudeDriver.lifecycle.maxConcurrent).toBe(2)
    } finally {
      reloaded.dispose()
    }
  })

  test("setClaudeDriver rejects out-of-range idleTimeoutMs", async () => {
    const mgr = trackManager(new AppSettingsManager(path.join(tmpdir(), "kanna-settings-unused.json")))
    await expect(mgr.setClaudeDriver({ lifecycle: { idleTimeoutMs: 100 } })).rejects.toThrow(/idleTimeoutMs/)
    await expect(mgr.setClaudeDriver({ lifecycle: { idleTimeoutMs: 999_999_999 } })).rejects.toThrow(/idleTimeoutMs/)
  })

  test("setClaudeDriver rejects out-of-range maxConcurrent", async () => {
    const mgr = trackManager(new AppSettingsManager(path.join(tmpdir(), "kanna-settings-unused.json")))
    await expect(mgr.setClaudeDriver({ lifecycle: { maxConcurrent: 0 } })).rejects.toThrow(/maxConcurrent/)
    await expect(mgr.setClaudeDriver({ lifecycle: { maxConcurrent: 99 } })).rejects.toThrow(/maxConcurrent/)
  })

  test("normalizer clamps and warns on bad values in file", async () => {
    const filePath = await writeSettingsFile({
      claudeDriver: { lifecycle: { idleTimeoutMs: 10, maxConcurrent: 50 } },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.claudeDriver.lifecycle.idleTimeoutMs).toBe(60_000)
    expect(snapshot.claudeDriver.lifecycle.maxConcurrent).toBe(16)
    expect(snapshot.warning).toMatch(/idleTimeoutMs/)
  })

  test("settings file with preference pty loads without warning and keeps lifecycle", async () => {
    const filePath = await writeSettingsFile({
      claudeDriver: { preference: "pty", lifecycle: { idleTimeoutMs: 900_000, maxConcurrent: 2 } },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.warning).toBeNull()
    expect(snapshot.claudeDriver).toEqual({ lifecycle: { idleTimeoutMs: 900_000, maxConcurrent: 2 } })
  })
})

describe("customMcpServers — load + normalize", () => {
  test("customMcpServers defaults to empty array on fresh store", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    expect(mgr.getSnapshot().customMcpServers).toEqual([])
    mgr.dispose()
  })

  test("customMcpServers normalizes valid stdio entry from disk", async () => {
    const filePath = await writeSettingsFile({
      customMcpServers: [
        {
          id: "11111111-1111-1111-1111-111111111111",
          name: "fs",
          enabled: true,
          createdAt: "2026-05-22T00:00:00.000Z",
          updatedAt: "2026-05-22T00:00:00.000Z",
          lastTest: { status: "untested" },
          transport: "stdio",
          command: "/usr/local/bin/mcp-filesystem",
          args: ["/tmp"],
          env: {},
        },
      ],
    })
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const list = mgr.getSnapshot().customMcpServers
    expect(list).toHaveLength(1)
    expect(list[0]?.name).toBe("fs")
    if (list[0]?.transport === "stdio") {
      expect(list[0].command).toBe("/usr/local/bin/mcp-filesystem")
    } else {
      throw new Error("expected stdio")
    }
    mgr.dispose()
  })

  test("customMcpServers drops malformed entries with warning", async () => {
    const filePath = await writeSettingsFile({
      customMcpServers: [
        { id: "x", name: "bad", transport: "stdio" },
        "not-an-object",
      ],
    })
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    expect(mgr.getSnapshot().customMcpServers).toEqual([])
    expect(mgr.getSnapshot().warning).toContain("stdio command missing")
    mgr.dispose()
  })

  test("customMcpServers normalizes http entry with headers", async () => {
    const filePath = await writeSettingsFile({
      customMcpServers: [
        {
          id: "22222222-2222-2222-2222-222222222222",
          name: "remote",
          enabled: true,
          createdAt: "2026-05-22T00:00:00.000Z",
          updatedAt: "2026-05-22T00:00:00.000Z",
          lastTest: { status: "untested" },
          transport: "http",
          url: "https://example.com/mcp",
          headers: { "x-api-key": "abc" },
        },
      ],
    })
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const list = mgr.getSnapshot().customMcpServers
    expect(list).toHaveLength(1)
    if (list[0]?.transport !== "stdio") {
      expect(list[0]?.url).toBe("https://example.com/mcp")
      expect(list[0]?.headers).toEqual({ "x-api-key": "abc" })
    } else throw new Error("expected http")
    mgr.dispose()
  })

  test("customMcpServers dedups duplicate names", async () => {
    const filePath = await writeSettingsFile({
      customMcpServers: [
        {
          id: "a", name: "fs", enabled: true,
          createdAt: "", updatedAt: "", lastTest: { status: "untested" },
          transport: "stdio", command: "/bin/a", args: [], env: {},
        },
        {
          id: "b", name: "fs", enabled: true,
          createdAt: "", updatedAt: "", lastTest: { status: "untested" },
          transport: "stdio", command: "/bin/b", args: [], env: {},
        },
      ],
    })
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    expect(mgr.getSnapshot().customMcpServers).toHaveLength(1)
    expect(mgr.getSnapshot().customMcpServers[0]?.id).toBe("a")
    mgr.dispose()
  })
})

describe("customMcpServers — CRUD patches", () => {
  test("create stdio entry succeeds and persists defaults", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: {
        create: { name: "fs", transport: "stdio", command: "/usr/local/bin/mcp-filesystem", args: [], env: {} },
      },
    })
    const list = mgr.getSnapshot().customMcpServers
    expect(list).toHaveLength(1)
    expect(list[0]?.name).toBe("fs")
    expect(list[0]?.enabled).toBe(true)
    expect(list[0]?.lastTest.status).toBe("untested")
    expect(list[0]?.id).toMatch(/^[0-9a-f-]{36}$/)
    mgr.dispose()
  })

  test("create rejects reserved name 'kanna'", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await expect(mgr.writePatch({
      customMcpServers: {
        create: { name: "kanna", transport: "stdio", command: "/bin/x", args: [], env: {} },
      },
    })).rejects.toMatchObject({ validationError: { code: "RESERVED_NAME" } })
    mgr.dispose()
  })

  test("create rejects duplicate name", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: { create: { name: "fs", transport: "stdio", command: "/bin/a", args: [], env: {} } },
    })
    await expect(mgr.writePatch({
      customMcpServers: { create: { name: "fs", transport: "stdio", command: "/bin/b", args: [], env: {} } },
    })).rejects.toMatchObject({ validationError: { code: "DUPLICATE_NAME" } })
    mgr.dispose()
  })

  test("create rejects bad slug", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await expect(mgr.writePatch({
      customMcpServers: { create: { name: "Has Space", transport: "stdio", command: "/bin/x", args: [], env: {} } },
    })).rejects.toMatchObject({ validationError: { code: "INVALID_NAME" } })
    mgr.dispose()
  })

  test("create stdio without command rejected", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await expect(mgr.writePatch({
      customMcpServers: { create: { name: "fs", transport: "stdio", command: "", args: [], env: {} } },
    })).rejects.toMatchObject({ validationError: { code: "MISSING_COMMAND" } })
    mgr.dispose()
  })

  test("create http with bad URL scheme rejected", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await expect(mgr.writePatch({
      customMcpServers: { create: { name: "remote", transport: "http", url: "ws://example.com/mcp", headers: {} } },
    })).rejects.toMatchObject({ validationError: { code: "INVALID_URL" } })
    mgr.dispose()
  })

  test("create ws accepts both ws:// and wss:// URLs", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: { create: { name: "plain", transport: "ws", url: "ws://example.com/mcp", headers: {} } },
    })
    await mgr.writePatch({
      customMcpServers: { create: { name: "secure", transport: "ws", url: "wss://example.com/mcp", headers: {} } },
    })
    expect(mgr.getSnapshot().customMcpServers).toMatchObject([
      { name: "plain", url: "ws://example.com/mcp" },
      { name: "secure", url: "wss://example.com/mcp" },
    ])
    mgr.dispose()
  })

  test("create ws with http:// scheme rejected", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await expect(mgr.writePatch({
      customMcpServers: { create: { name: "wsx", transport: "ws", url: "http://example.com/mcp", headers: {} } },
    })).rejects.toMatchObject({ validationError: { code: "INVALID_URL" } })
    mgr.dispose()
  })

  test("update patches existing entry", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: { create: { name: "fs", transport: "stdio", command: "/bin/a", args: [], env: {} } },
    })
    const id = mgr.getSnapshot().customMcpServers[0]!.id
    await mgr.writePatch({
      customMcpServers: { update: { id, patch: { name: "filesystem" } } },
    })
    expect(mgr.getSnapshot().customMcpServers[0]?.name).toBe("filesystem")
    mgr.dispose()
  })

  test("update on missing id rejected with NOT_FOUND", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await expect(mgr.writePatch({
      customMcpServers: { update: { id: "nope", patch: { name: "x" } } },
    })).rejects.toMatchObject({ validationError: { code: "NOT_FOUND" } })
    mgr.dispose()
  })

  test("setEnabled flips flag", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: { create: { name: "fs", transport: "stdio", command: "/bin/a", args: [], env: {} } },
    })
    const id = mgr.getSnapshot().customMcpServers[0]!.id
    const before = mgr.getSnapshot().customMcpServers[0]!.updatedAt
    await new Promise((r) => setTimeout(r, 5))
    await mgr.writePatch({ customMcpServers: { setEnabled: { id, enabled: false } } })
    expect(mgr.getSnapshot().customMcpServers[0]?.enabled).toBe(false)
    const after = mgr.getSnapshot().customMcpServers[0]!.updatedAt
    expect(after).not.toBe(before)
    expect(after >= before).toBe(true)
    mgr.dispose()
  })

  test("a server offers skills by default, and switching them off survives an edit and a restart", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: { create: { name: "fs", transport: "stdio", command: "/bin/a", args: [], env: {} } },
    })
    const id = mgr.getSnapshot().customMcpServers[0]!.id
    expect(mgr.getSnapshot().customMcpServers[0]?.skills).toBe(true)

    await mgr.writePatch({ customMcpServers: { setSkills: { id, skills: false } } })
    await mgr.writePatch({ customMcpServers: { update: { id, patch: { name: "filesystem" } } } })
    const restarted = trackManager(new AppSettingsManager(filePath))
    await restarted.initialize()

    expect(restarted.getSnapshot().customMcpServers[0]).toMatchObject({ name: "filesystem", skills: false })
    mgr.dispose()
  })

  test("setTestResult persists status", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: { create: { name: "fs", transport: "stdio", command: "/bin/a", args: [], env: {} } },
    })
    const id = mgr.getSnapshot().customMcpServers[0]!.id
    await mgr.writePatch({
      customMcpServers: {
        setTestResult: {
          id,
          result: { status: "ok", testedAt: "2026-05-22T00:00:00Z", toolCount: 5 },
        },
      },
    })
    expect(mgr.getSnapshot().customMcpServers[0]?.lastTest).toEqual({
      status: "ok", testedAt: "2026-05-22T00:00:00Z", toolCount: 5,
    })
    mgr.dispose()
  })

  test("delete removes entry; idempotent on missing id", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: { create: { name: "fs", transport: "stdio", command: "/bin/a", args: [], env: {} } },
    })
    const id = mgr.getSnapshot().customMcpServers[0]!.id
    await mgr.writePatch({ customMcpServers: { delete: { id } } })
    expect(mgr.getSnapshot().customMcpServers).toEqual([])
    await mgr.writePatch({ customMcpServers: { delete: { id: "nope" } } })
    expect(mgr.getSnapshot().customMcpServers).toEqual([])
    mgr.dispose()
  })

  test("CRUD round-trip survives reload", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: { create: { name: "fs", transport: "stdio", command: "/bin/a", args: [], env: {} } },
    })
    const id = mgr.getSnapshot().customMcpServers[0]!.id
    mgr.dispose()

    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()
    expect(reloaded.getSnapshot().customMcpServers).toHaveLength(1)
    expect(reloaded.getSnapshot().customMcpServers[0]?.id).toBe(id)
    reloaded.dispose()
  })
})

describe("globalPromptAppend", () => {
  test("defaults to empty string when missing", async () => {
    const filePath = await createTempFilePath()
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.globalPromptAppend).toBe("")
  })

  test("trims trailing whitespace and persists", async () => {
    const filePath = await writeSettingsFile({ globalPromptAppend: "Use TDD always.   \n\n" })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.globalPromptAppend).toBe("Use TDD always.")
  })

  test("truncates and warns when over the hard cap", async () => {
    const overflow = "x".repeat(GLOBAL_PROMPT_APPEND_MAX_CHARS + 50)
    const filePath = await writeSettingsFile({ globalPromptAppend: overflow })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.globalPromptAppend).toHaveLength(GLOBAL_PROMPT_APPEND_MAX_CHARS)
    expect(snapshot.warning).toMatch(/globalPromptAppend/)
  })

  test("rejects non-string values and warns", async () => {
    const filePath = await writeSettingsFile({ globalPromptAppend: 42 })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.globalPromptAppend).toBe("")
    expect(snapshot.warning).toMatch(/globalPromptAppend must be a string/)
  })

  test("setGlobalPromptAppend round-trips through patch and disk", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const next = await mgr.setGlobalPromptAppend("Be concise.")
    expect(next.globalPromptAppend).toBe("Be concise.")
    const reloaded = await readAppSettingsSnapshot(filePath)
    expect(reloaded.globalPromptAppend).toBe("Be concise.")
    mgr.dispose()
  })

  test("setGlobalPromptAppend rejects oversize input at the setter", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const overflow = "x".repeat(GLOBAL_PROMPT_APPEND_MAX_CHARS + 1)
    await expect(mgr.setGlobalPromptAppend(overflow)).rejects.toThrow(/globalPromptAppend/)
    mgr.dispose()
  })
})

describe("shareDefaultTtlHours", () => {
  test("shareDefaultTtlHours defaults to 24 and is patchable", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    expect(mgr.getSnapshot().shareDefaultTtlHours).toBe(24)
    await mgr.writePatch({ shareDefaultTtlHours: 48 })
    expect(mgr.getSnapshot().shareDefaultTtlHours).toBe(48)
    mgr.dispose()
  })

  test("shareDefaultTtlHours rejects non-positive integers", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await expect(mgr.writePatch({ shareDefaultTtlHours: 0 })).rejects.toThrow()
    await expect(mgr.writePatch({ shareDefaultTtlHours: -1 })).rejects.toThrow()
    await expect(mgr.writePatch({ shareDefaultTtlHours: 1.5 })).rejects.toThrow()
    mgr.dispose()
  })
})

describe("customMcpServers — OAuth", () => {
  test("create stdio entry with oauth.enabled=true is rejected with INVALID_OAUTH_TRANSPORT", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    const badInput = {
      name: "bad-oauth",
      transport: "stdio" as const,
      command: "/bin/mcp",
      args: [],
      env: {},
      oauth: { enabled: true, status: "unauthenticated" as const },
    }
    await expect(
      mgr.writePatch({ customMcpServers: { create: badInput as Parameters<typeof mgr.writePatch>[0]["customMcpServers"] extends { create: infer T } ? T : never } }),
    ).rejects.toMatchObject({ validationError: { code: "INVALID_OAUTH_TRANSPORT" } })
    mgr.dispose()
  })

  test("create http entry with oauth accepted (oauth is valid for network transports)", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()
    await mgr.writePatch({
      customMcpServers: {
        create: {
          name: "remote-oauth",
          transport: "http",
          url: "https://example.com/mcp",
          headers: {},
          oauth: { enabled: true, status: "unauthenticated" },
        },
      },
    })
    const list = mgr.getSnapshot().customMcpServers
    expect(list).toHaveLength(1)
    if (list[0]?.transport !== "stdio") {
      expect(list[0]?.oauth?.enabled).toBe(true)
      expect(list[0]?.oauth?.status).toBe("unauthenticated")
    } else {
      throw new Error("expected network transport")
    }
    mgr.dispose()
  })

  test("setOAuthState updates oauth block on target entry and leaves other entry untouched", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    await mgr.writePatch({
      customMcpServers: {
        create: { name: "alpha", transport: "http", url: "https://alpha.example.com/mcp", headers: {} },
      },
    })
    await mgr.writePatch({
      customMcpServers: {
        create: { name: "beta", transport: "http", url: "https://beta.example.com/mcp", headers: {} },
      },
    })
    const list = mgr.getSnapshot().customMcpServers
    const alphaId = list.find((s) => s.name === "alpha")!.id
    const betaId = list.find((s) => s.name === "beta")!.id

    const nextOauth: McpOAuthState = { enabled: true, status: "authenticated", issuer: "https://auth.example.com" }
    await mgr.writePatch({
      customMcpServers: { setOAuthState: { id: alphaId, oauth: nextOauth } },
    })

    const updated = mgr.getSnapshot().customMcpServers
    const alpha = updated.find((s) => s.id === alphaId)!
    const beta = updated.find((s) => s.id === betaId)!

    if (alpha.transport === "stdio" || beta.transport === "stdio") throw new Error("expected network")
    expect(alpha.oauth).toEqual(nextOauth)
    expect(beta.oauth).toBeUndefined()
    mgr.dispose()
  })

  test("update patch with oauth field merges onto existing network entry", async () => {
    const filePath = await createTempFilePath()
    const mgr = trackManager(new AppSettingsManager(filePath))
    await mgr.initialize()

    await mgr.writePatch({
      customMcpServers: {
        create: { name: "srv", transport: "http", url: "https://srv.example.com/mcp", headers: {} },
      },
    })
    const id = mgr.getSnapshot().customMcpServers[0]!.id

    const patchedOauth: McpOAuthState = { enabled: true, status: "authenticated" }
    await mgr.writePatch({
      customMcpServers: { update: { id, patch: { oauth: patchedOauth } } },
    })

    const entry = mgr.getSnapshot().customMcpServers[0]!
    if (entry.transport === "stdio") throw new Error("expected network")
    expect(entry.oauth).toEqual(patchedOauth)
    expect(entry.name).toBe("srv")
    expect(entry.url).toBe("https://srv.example.com/mcp")
    mgr.dispose()
  })
})

describe("customModels", () => {
  test("seeds from built-in PROVIDERS when absent", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    const ids = manager.getSnapshot().customModels.map((m) => m.id)
    expect(ids).toContain("claude-opus-4-8")
    expect(ids).toContain("gpt-5.5")
    expect(manager.getSnapshot().customModels.every((m) => m.provider === "claude" || m.provider === "codex")).toBe(true)
  })

  test("create adds a new custom model", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.writePatch({ customModels: { create: { id: "claude-test", label: "Test", provider: "claude" } } })
    expect(manager.getSnapshot().customModels.some((m) => m.id === "claude-test" && m.label === "Test")).toBe(true)
  })

  test("rejects create with empty label", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    let err: unknown = null
    try { await manager.writePatch({ customModels: { create: { id: "claude-bad", label: "  ", provider: "claude" } } }) } catch (e) { err = e }
    expect(err).not.toBeNull()
  })

  test("rejects duplicate id within the same provider", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    let err: unknown = null
    try { await manager.writePatch({ customModels: { create: { id: "claude-opus-4-8", label: "Dup", provider: "claude" } } }) } catch (e) { err = e }
    expect(err).not.toBeNull()
  })

  test("update edits label; delete removes the entry", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.writePatch({ customModels: { create: { id: "claude-edit", label: "Before", provider: "claude" } } })
    await manager.writePatch({ customModels: { update: { id: "claude-edit", patch: { label: "After" } } } })
    expect(manager.getSnapshot().customModels.find((m) => m.id === "claude-edit")!.label).toBe("After")
    await manager.writePatch({ customModels: { delete: { id: "claude-edit" } } })
    expect(manager.getSnapshot().customModels.some((m) => m.id === "claude-edit")).toBe(false)
  })
})

describe("textSnippets", () => {
  test("defaults to an empty list", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    expect(manager.getSnapshot().textSnippets).toEqual([])
  })

  test("create adds a snippet with a generated id", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.writePatch({ textSnippets: { create: { shortcut: "pgm", expansion: "pull request green then merge" } } })
    const snippets = manager.getSnapshot().textSnippets
    expect(snippets).toHaveLength(1)
    expect(snippets[0]!.shortcut).toBe("pgm")
    expect(snippets[0]!.expansion).toBe("pull request green then merge")
    expect(snippets[0]!.id.length).toBeGreaterThan(0)
  })

  test("rejects a shortcut with whitespace", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    let err: unknown = null
    try { await manager.writePatch({ textSnippets: { create: { shortcut: "two words", expansion: "x" } } }) } catch (e) { err = e }
    expect(err).not.toBeNull()
  })

  test("rejects an empty expansion", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    let err: unknown = null
    try { await manager.writePatch({ textSnippets: { create: { shortcut: "pgm", expansion: "" } } }) } catch (e) { err = e }
    expect(err).not.toBeNull()
  })

  test("rejects a duplicate shortcut", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.writePatch({ textSnippets: { create: { shortcut: "pgm", expansion: "one" } } })
    let err: unknown = null
    try { await manager.writePatch({ textSnippets: { create: { shortcut: "pgm", expansion: "two" } } }) } catch (e) { err = e }
    expect(err).not.toBeNull()
  })

  test("update edits fields; delete removes the entry", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.writePatch({ textSnippets: { create: { shortcut: "pgm", expansion: "before" } } })
    const id = manager.getSnapshot().textSnippets[0]!.id
    await manager.writePatch({ textSnippets: { update: { id, patch: { expansion: "after" } } } })
    expect(manager.getSnapshot().textSnippets.find((s) => s.id === id)!.expansion).toBe("after")
    await manager.writePatch({ textSnippets: { delete: { id } } })
    expect(manager.getSnapshot().textSnippets.some((s) => s.id === id)).toBe(false)
  })

  test("persists across reload", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.writePatch({ textSnippets: { create: { shortcut: "pgm", expansion: "pull request green then merge" } } })

    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()
    expect(reloaded.getSnapshot().textSnippets.some((s) => s.shortcut === "pgm")).toBe(true)
  })
})

describe("collection CRUD contracts", () => {
  async function freshManager() {
    const manager = trackManager(new AppSettingsManager(await createTempFilePath()))
    await manager.initialize()
    return manager
  }

  test("update on a missing id is NOT_FOUND for every collection", async () => {
    const manager = await freshManager()
    await expect(manager.writePatch({ customModels: { update: { id: "ghost", patch: { label: "x" } } } }))
      .rejects.toMatchObject({ validationError: { code: "NOT_FOUND" } })
    await expect(manager.writePatch({ textSnippets: { update: { id: "ghost", patch: { expansion: "x" } } } }))
      .rejects.toMatchObject({ validationError: { code: "NOT_FOUND" } })
    await expect(manager.writePatch({ subagents: { update: { id: "ghost", patch: { name: "x" } } } }))
      .rejects.toMatchObject({ validationError: { code: "NOT_FOUND" } })
    await expect(manager.writePatch({ customMcpServers: { update: { id: "ghost", patch: { name: "x" } } } }))
      .rejects.toMatchObject({ validationError: { code: "NOT_FOUND" } })
  })

  test("delete of a missing id is a no-op for every collection", async () => {
    const manager = await freshManager()
    const before = manager.getSnapshot()
    await manager.writePatch({ customModels: { delete: { id: "ghost" } } })
    await manager.writePatch({ textSnippets: { delete: { id: "ghost" } } })
    await manager.writePatch({ subagents: { delete: { id: "ghost" } } })
    await manager.writePatch({ customMcpServers: { delete: { id: "ghost" } } })
    const after = manager.getSnapshot()
    expect(after.customModels).toEqual(before.customModels)
    expect(after.textSnippets).toEqual(before.textSnippets)
    expect(after.subagents).toEqual(before.subagents)
    expect(after.customMcpServers).toEqual(before.customMcpServers)
  })

  test("a create never mutates the array the previous snapshot handed out", async () => {
    const manager = await freshManager()
    const before = manager.getSnapshot()
    const modelsBefore = before.customModels.length
    const snippetsBefore = before.textSnippets.length
    await manager.writePatch({ customModels: { create: { id: "claude-frozen", label: "Frozen", provider: "claude" } } })
    await manager.writePatch({ textSnippets: { create: { shortcut: "frz", expansion: "frozen" } } })
    expect(before.customModels).toHaveLength(modelsBefore)
    expect(before.textSnippets).toHaveLength(snippetsBefore)
    expect(manager.getSnapshot().customModels).toHaveLength(modelsBefore + 1)
    expect(manager.getSnapshot().textSnippets).toHaveLength(snippetsBefore + 1)
  })

  test("a model deleted in Settings leaves the chat catalog and stays deleted after reload", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await manager.writePatch({ customModels: { delete: { id: "claude-opus-4-8" } } })

    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()
    const merged = mergeCustomModels([...PROVIDERS], reloaded.getSnapshot().customModels)
    expect(merged.find((p) => p.id === "claude")!.models.some((m) => m.id === "claude-opus-4-8")).toBe(false)
  })

  test("a built-in shipped after the list was seeded is added to it once", async () => {
    const seeded = seedCustomModelsFromBuiltins()
    const filePath = await writeSettingsFile({
      customModels: seeded.filter((m) => m.id !== "gpt-5.4"),
      seededBuiltinModels: seeded.filter((m) => m.id !== "gpt-5.4").map((m) => `${m.provider}:${m.id}`),
    })
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    expect(manager.getSnapshot().customModels.some((m) => m.id === "gpt-5.4")).toBe(true)

    await manager.writePatch({ customModels: { delete: { id: "gpt-5.4" } } })
    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()
    expect(reloaded.getSnapshot().customModels.some((m) => m.id === "gpt-5.4")).toBe(false)
  })

  test("a list saved before seeding was recorded keeps the deletions it already has", async () => {
    const filePath = await writeSettingsFile({
      customModels: seedCustomModelsFromBuiltins().filter((m) => m.id !== "claude-opus-4-8"),
    })
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    expect(manager.getSnapshot().customModels.some((m) => m.id === "claude-opus-4-8")).toBe(false)
  })

  test("custom model update is unvalidated at the CRUD boundary; the normalizer drops the result", async () => {
    const manager = await freshManager()
    await manager.writePatch({ customModels: { create: { id: "claude-doomed", label: "Doomed", provider: "claude" } } })
    await manager.writePatch({ customModels: { update: { id: "claude-doomed", patch: { label: "   " } } } })
    expect(manager.getSnapshot().customModels.some((m) => m.id === "claude-doomed")).toBe(false)
  })

  test("text snippet update rejects a shortcut another snippet already owns", async () => {
    const manager = await freshManager()
    await manager.writePatch({ textSnippets: { create: { shortcut: "one", expansion: "first" } } })
    await manager.writePatch({ textSnippets: { create: { shortcut: "two", expansion: "second" } } })
    const second = manager.getSnapshot().textSnippets.find((s) => s.shortcut === "two")!
    await expect(manager.writePatch({ textSnippets: { update: { id: second.id, patch: { shortcut: "one" } } } }))
      .rejects.toMatchObject({ validationError: { code: "DUPLICATE_SHORTCUT" } })
    expect(manager.getSnapshot().textSnippets.find((s) => s.id === second.id)!.shortcut).toBe("two")
  })

  test("text snippet update keeps its own shortcut without tripping the dedupe", async () => {
    const manager = await freshManager()
    await manager.writePatch({ textSnippets: { create: { shortcut: "keep", expansion: "before" } } })
    const id = manager.getSnapshot().textSnippets[0]!.id
    await manager.writePatch({ textSnippets: { update: { id, patch: { shortcut: "keep", expansion: "after" } } } })
    expect(manager.getSnapshot().textSnippets[0]!.expansion).toBe("after")
  })

  test("text snippet create rejects an expansion over the cap", async () => {
    const manager = await freshManager()
    await expect(manager.writePatch({ textSnippets: { create: { shortcut: "big", expansion: "x".repeat(4_001) } } }))
      .rejects.toMatchObject({ validationError: { code: "EMPTY_EXPANSION" } })
  })

  test("MCP server update rejects a name another server already owns", async () => {
    const manager = await freshManager()
    await manager.writePatch({ customMcpServers: { create: { name: "alpha", transport: "stdio", command: "/bin/a", args: [], env: {} } } })
    await manager.writePatch({ customMcpServers: { create: { name: "beta", transport: "stdio", command: "/bin/b", args: [], env: {} } } })
    const beta = manager.getSnapshot().customMcpServers.find((s) => s.name === "beta")!
    await expect(manager.writePatch({ customMcpServers: { update: { id: beta.id, patch: { name: "alpha" } } } }))
      .rejects.toMatchObject({ validationError: { code: "DUPLICATE_NAME" } })
    expect(manager.getSnapshot().customMcpServers.find((s) => s.id === beta.id)!.name).toBe("beta")
  })

  test("custom model create rejects a duplicate id with DUPLICATE_ID", async () => {
    const manager = await freshManager()
    await expect(manager.writePatch({ customModels: { create: { id: "claude-opus-4-8", label: "Dup", provider: "claude" } } }))
      .rejects.toMatchObject({ validationError: { code: "DUPLICATE_ID" } })
  })

  test("a subagent keeping its own name is not a duplicate of itself", async () => {
    const manager = await freshManager()
    const created = await manager.createSubagent({
      name: "keeper",
      provider: "claude",
      model: "claude-opus-4-8",
      modelOptions: { reasoningEffort: "high", contextWindow: "200k" },
      systemPrompt: "hi",
      contextScope: "previous-assistant-reply",
    })
    const id = (created as { id: string }).id
    expect(await manager.updateSubagent(id, { name: "keeper", systemPrompt: "same name" }))
      .toMatchObject({ id, name: "keeper", systemPrompt: "same name" })
    expect(await manager.updateSubagent(id, { systemPrompt: "no name in patch" }))
      .toMatchObject({ id, name: "keeper" })
  })
})

describe("typography settings", () => {
  test("writePatch round-trips typography.scale through the file (toFilePayload)", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()

    const snapshot = await manager.writePatch({ typography: { scale: "lg" } })
    expect(snapshot.typography.scale).toBe("lg")

    const onDisk = JSON.parse(await readFile(filePath, "utf8")) as { typography?: { scale?: string } }
    expect(onDisk.typography?.scale).toBe("lg")

    manager.dispose()
  })

  test("initializing twice with no patch does not rewrite the settings file", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    const firstContent = await readFile(filePath, "utf8")
    const firstStat = await stat(filePath)
    manager.dispose()

    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()
    const secondContent = await readFile(filePath, "utf8")
    const secondStat = await stat(filePath)
    reloaded.dispose()

    expect(secondContent).toBe(firstContent)
    expect(secondStat.ino).toBe(firstStat.ino)
  })

  test("file payload excludes warning and filePathDisplay; snapshot excludes analyticsUserId", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    manager.dispose()

    const onDisk = JSON.parse(await readFile(filePath, "utf8")) as Record<string, unknown>
    expect(onDisk).not.toHaveProperty("warning")
    expect(onDisk).not.toHaveProperty("filePathDisplay")
    expect(onDisk).toHaveProperty("analyticsUserId")
  })

  test("initialize rewrites file when analyticsUserId has surrounding whitespace", async () => {
    const filePath = await createTempFilePath()
    await writeFile(filePath, JSON.stringify({ analyticsUserId: "  test-uid  " }), "utf8")
    const firstStat = await stat(filePath)

    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    manager.dispose()

    const onDisk = JSON.parse(await readFile(filePath, "utf8")) as { analyticsUserId?: string }
    const secondStat = await stat(filePath)
    expect(onDisk.analyticsUserId).toBe("test-uid")
    expect(secondStat.ino).not.toBe(firstStat.ino)
  })
})

describe("packageUpdates settings", () => {
  test("defaults are applied when packageUpdates is absent from file", async () => {
    const filePath = await writeSettingsFile({})
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.packageUpdates).toEqual(PACKAGE_UPDATE_SETTINGS_DEFAULTS)
  })

  test("persisted values round-trip", async () => {
    const filePath = await writeSettingsFile({
      packageUpdates: {
        checkEnabled: false,
        checkIntervalMs: 7_200_000,
        autoApply: true,
        autoApplyKinds: ["skill"],
        skillAgents: ["universal", "codex"],
      },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.packageUpdates).toEqual({
      checkEnabled: false,
      checkIntervalMs: 7_200_000,
      autoApply: true,
      autoApplyKinds: ["skill"],
      skillAgents: ["universal", "codex"],
    })
    expect(snapshot.warning).toBeNull()
  })

  test("checkIntervalMs below floor is clamped with a warning", async () => {
    const filePath = await writeSettingsFile({
      packageUpdates: { checkIntervalMs: 1000 },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.packageUpdates.checkIntervalMs).toBe(PACKAGE_UPDATE_CHECK_INTERVAL_MIN_MS)
    expect(snapshot.warning).toContain("1h floor")
  })

  test("checkIntervalMs above ceiling is clamped with a warning", async () => {
    const filePath = await writeSettingsFile({
      packageUpdates: { checkIntervalMs: PACKAGE_UPDATE_CHECK_INTERVAL_MAX_MS + 1 },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.packageUpdates.checkIntervalMs).toBe(PACKAGE_UPDATE_CHECK_INTERVAL_MAX_MS)
    expect(snapshot.warning).toContain("30d ceiling")
  })

  test("unknown autoApplyKinds are dropped with a warning", async () => {
    const filePath = await writeSettingsFile({
      packageUpdates: { autoApplyKinds: ["skill", "unknown-kind"] },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.packageUpdates.autoApplyKinds).toEqual(["skill"])
    expect(snapshot.warning).toContain("unknown kind")
  })

  test("invalid skillAgents resets to defaults with a warning", async () => {
    const filePath = await writeSettingsFile({
      packageUpdates: { skillAgents: ["not-a-real-agent"] },
    })
    const snapshot = await readAppSettingsSnapshot(filePath)
    expect(snapshot.packageUpdates.skillAgents).toEqual(PACKAGE_UPDATE_SETTINGS_DEFAULTS.skillAgents)
    expect(snapshot.warning).toContain("skillAgents")
  })

  test("applyPatch clamps checkIntervalMs below floor rather than rejecting", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    const snapshot = await manager.writePatch({ packageUpdates: { checkIntervalMs: 999 } })
    expect(snapshot.packageUpdates.checkIntervalMs).toBe(PACKAGE_UPDATE_CHECK_INTERVAL_MIN_MS)
  })

  test("applyPatch drops unknown autoApplyKinds rather than rejecting", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    const snapshot = await manager.writePatch({ packageUpdates: { autoApplyKinds: ["bad-kind" as never, "skill"] } })
    expect(snapshot.packageUpdates.autoApplyKinds).toEqual(["skill"])
  })

  test("applyPatch rejects unknown skillAgents", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    await expect(manager.writePatch({ packageUpdates: { skillAgents: ["not-valid"] } })).rejects.toThrow(
      "Unknown skill agent alias"
    )
  })

  test("applyPatch merges partial packageUpdates onto existing snapshot", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    const snapshot = await manager.writePatch({ packageUpdates: { checkEnabled: false } })
    expect(snapshot.packageUpdates.checkEnabled).toBe(false)
    expect(snapshot.packageUpdates.checkIntervalMs).toBe(PACKAGE_UPDATE_SETTINGS_DEFAULTS.checkIntervalMs)
  })
})

describe("customBeacons", () => {
  const input = { label: "laptop", publicKey: "pk-1", os: "darwin" } as const

  async function freshManager() {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    return { manager, filePath }
  }

  test("createBeaconFromPairing appends a default-scope entry that survives a reload", async () => {
    const { manager, filePath } = await freshManager()
    const created = await manager.createBeaconFromPairing(input)
    expect(created.scope).toEqual(DEFAULT_BEACON_SCOPE)
    expect(created.enabled).toBe(true)
    expect(manager.getSnapshot().customBeacons).toEqual([created])
    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()
    expect(reloaded.getSnapshot().customBeacons).toEqual([created])
  })

  test("an update patch changes the label", async () => {
    const { manager } = await freshManager()
    const created = await manager.createBeaconFromPairing(input)
    await manager.writePatch({ customBeacons: { update: { id: created.id, patch: { label: "desktop" } } } })
    expect(manager.getSnapshot().customBeacons[0]?.label).toBe("desktop")
  })

  test("setEnabled and setScope change only the targeted beacon", async () => {
    const { manager } = await freshManager()
    const first = await manager.createBeaconFromPairing(input)
    const second = await manager.createBeaconFromPairing({ ...input, label: "server" })
    const scope = { ...DEFAULT_BEACON_SCOPE, exec: true }
    await manager.writePatch({ customBeacons: { setEnabled: { id: first.id, enabled: false } } })
    await manager.writePatch({ customBeacons: { setScope: { id: first.id, scope } } })
    const [updatedFirst, untouched] = manager.getSnapshot().customBeacons
    expect(updatedFirst?.enabled).toBe(false)
    expect(updatedFirst?.scope).toEqual(scope)
    expect(untouched).toEqual(second)
  })

  test("addTrustedScript records a hash once and removeTrustedScript removes it", async () => {
    const { manager } = await freshManager()
    const first = await manager.createBeaconFromPairing(input)
    const second = await manager.createBeaconFromPairing({ ...input, label: "server" })
    await manager.writePatch({ customBeacons: { addTrustedScript: { id: first.id, hash: "h1" } } })
    await manager.writePatch({ customBeacons: { addTrustedScript: { id: first.id, hash: "h1" } } })
    await manager.writePatch({ customBeacons: { addTrustedScript: { id: first.id, hash: "h2" } } })
    expect(manager.getSnapshot().customBeacons[0]?.scope.trustedScriptHashes).toEqual(["h1", "h2"])
    await manager.writePatch({ customBeacons: { removeTrustedScript: { id: first.id, hash: "h1" } } })
    expect(manager.getSnapshot().customBeacons[0]?.scope.trustedScriptHashes).toEqual(["h2"])
    expect(manager.getSnapshot().customBeacons[1]).toEqual(second)
  })

  test("a duplicate label is rejected", async () => {
    const { manager } = await freshManager()
    await manager.createBeaconFromPairing(input)
    await expect(manager.createBeaconFromPairing(input)).rejects.toMatchObject({
      validationError: { code: "INVALID_LABEL" },
    })
    expect(manager.getSnapshot().customBeacons).toHaveLength(1)
  })
})

describe("customProviders", () => {
  const GLM_KEY = "glm-secret-key-9f3a"
  const glmInput = {
    id: "glm",
    label: "GLM (Z.AI)",
    baseUrl: "https://api.z.ai/api/anthropic/",
    apiKey: GLM_KEY,
    models: [{ id: "glm-5.3", label: "GLM-5.3" }],
  }

  async function freshManager() {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    return { manager, filePath }
  }

  test("persists a created provider's key to the settings file but never exposes it in a snapshot", async () => {
    const { manager, filePath } = await freshManager()

    const written = await manager.writePatch({ customProviders: { create: glmInput } })

    const onDisk = JSON.parse(await readFile(filePath, "utf8")) as { customProviders: Array<{ apiKey: string; baseUrl: string }> }
    expect(onDisk.customProviders[0]?.apiKey).toBe(GLM_KEY)
    expect(onDisk.customProviders[0]?.baseUrl).toBe("https://api.z.ai/api/anthropic")
    expect(JSON.stringify(written)).not.toContain(GLM_KEY)
    expect(JSON.stringify(manager.getSnapshot())).not.toContain(GLM_KEY)
    expect(JSON.stringify(await readAppSettingsSnapshot(filePath))).not.toContain(GLM_KEY)
    expect(manager.getSnapshot().customProviders).toEqual([
      expect.objectContaining({ id: "glm", label: "GLM (Z.AI)", apiKeyHint: GLM_KEY.slice(-4) }),
    ])
  })

  test("hands the server the credential of a configured provider and nothing for an unknown one", async () => {
    const { manager } = await freshManager()
    await manager.writePatch({ customProviders: { create: glmInput } })

    expect(manager.getCustomProviderCredential("glm")).toEqual({
      label: "GLM (Z.AI)",
      baseUrl: "https://api.z.ai/api/anthropic",
      apiKey: GLM_KEY,
      contextWindow: null,
    })
    expect(manager.getCustomProviderCredential("kimi")).toBeNull()
  })

  test("an update without an API key keeps the stored one, and one with a key replaces it", async () => {
    const { manager } = await freshManager()
    await manager.writePatch({ customProviders: { create: glmInput } })

    await manager.writePatch({ customProviders: { update: { id: "glm", patch: { label: "GLM renamed" } } } })
    expect(manager.getCustomProviderCredential("glm")?.apiKey).toBe(GLM_KEY)
    expect(manager.getSnapshot().customProviders[0]?.label).toBe("GLM renamed")

    await manager.writePatch({ customProviders: { update: { id: "glm", patch: { apiKey: "rotated-key-0001" } } } })
    expect(manager.getCustomProviderCredential("glm")?.apiKey).toBe("rotated-key-0001")
  })

  test("a context window round-trips through create and update, reaches the credential, and null clears it", async () => {
    const { manager, filePath } = await freshManager()

    await manager.writePatch({ customProviders: { create: { ...glmInput, contextWindow: 65536 } } })
    expect(manager.getSnapshot().customProviders[0]?.contextWindow).toBe(65536)
    expect(manager.getCustomProviderCredential("glm")?.contextWindow).toBe(65536)
    expect(JSON.stringify(await readAppSettingsSnapshot(filePath))).toContain("65536")

    await manager.writePatch({ customProviders: { update: { id: "glm", patch: { label: "GLM renamed" } } } })
    expect(manager.getSnapshot().customProviders[0]?.contextWindow).toBe(65536)

    await manager.writePatch({ customProviders: { update: { id: "glm", patch: { contextWindow: 131072 } } } })
    expect(manager.getCustomProviderCredential("glm")?.contextWindow).toBe(131072)

    await manager.writePatch({ customProviders: { update: { id: "glm", patch: { contextWindow: null } } } })
    expect(manager.getSnapshot().customProviders[0]).not.toHaveProperty("contextWindow")
    expect(manager.getCustomProviderCredential("glm")?.contextWindow).toBeNull()
  })

  test("rejects a context window outside 4096 to 2,000,000 or a fractional one, and stores nothing", async () => {
    const { manager } = await freshManager()

    for (const contextWindow of [4095, 2_000_001, 65536.5]) {
      await expect(manager.writePatch({ customProviders: { create: { ...glmInput, contextWindow } } }))
        .rejects.toMatchObject({ validationError: { code: "INVALID_CONTEXT_WINDOW" } })
    }
    expect(manager.getSnapshot().customProviders).toEqual([])

    await manager.writePatch({ customProviders: { create: glmInput } })
    await expect(manager.writePatch({ customProviders: { update: { id: "glm", patch: { contextWindow: 10 } } } }))
      .rejects.toMatchObject({ validationError: { code: "INVALID_CONTEXT_WINDOW" } })
    expect(manager.getSnapshot().customProviders[0]).not.toHaveProperty("contextWindow")
  })

  test("rejects a base URL that is not http(s) and stores nothing", async () => {
    const { manager } = await freshManager()

    await expect(manager.writePatch({ customProviders: { create: { ...glmInput, baseUrl: "ftp://nope" } } }))
      .rejects.toMatchObject({ validationError: { code: "INVALID_BASE_URL" } })
    expect(manager.getSnapshot().customProviders).toEqual([])
  })

  test("deleting a provider drops its credential", async () => {
    const { manager } = await freshManager()
    await manager.writePatch({ customProviders: { create: glmInput } })

    await manager.writePatch({ customProviders: { delete: { id: "glm" } } })

    expect(manager.getCustomProviderCredential("glm")).toBeNull()
    expect(manager.getSnapshot().customProviders).toEqual([])
  })

  test("drops invalid stored entries on load with a warning and keeps the valid ones", async () => {
    const filePath = await writeSettingsFile({
      customProviders: [
        { ...glmInput, createdAt: 1, updatedAt: 1 },
        { id: "Bad Id", label: "x", baseUrl: "https://x.example", apiKey: "k", models: [{ id: "m", label: "" }] },
        { id: "nomodels", label: "No models", baseUrl: "https://x.example", apiKey: "k", models: [] },
      ],
    })

    const snapshot = await readAppSettingsSnapshot(filePath)

    expect(snapshot.customProviders.map((p) => p.id)).toEqual(["glm"])
    expect(snapshot.warning).toContain("customProviders: dropped")
  })
})

describe("customProviders contextWindow on load", () => {
  test("an invalid stored context window is dropped with a warning while the entry is kept", async () => {
    const filePath = await writeSettingsFile({
      customProviders: [
        {
          id: "ollama",
          label: "Ollama (local)",
          baseUrl: "http://localhost:11434",
          apiKey: "ollama",
          models: [{ id: "qwen3", label: "" }],
          contextWindow: 12,
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: "glm",
          label: "GLM",
          baseUrl: "https://api.z.ai/api/anthropic",
          apiKey: "glm-key-1234",
          models: [{ id: "glm-5.3", label: "" }],
          contextWindow: 65536,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    })

    const snapshot = await readAppSettingsSnapshot(filePath)

    expect(snapshot.customProviders.map((p) => [p.id, p.contextWindow])).toEqual([["ollama", undefined], ["glm", 65536]])
    expect(snapshot.warning).toContain("contextWindow")
  })
})

describe("openrouter and custom providers in persisted settings", () => {
  test("a default provider of openrouter or custom is kept instead of reset to last_used", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()

    await manager.writePatch({ defaultProvider: "openrouter" })
    expect(manager.getSnapshot().defaultProvider).toBe("openrouter")

    await manager.writePatch({ defaultProvider: "custom" })
    expect(manager.getSnapshot().defaultProvider).toBe("custom")
  })

  test("openrouter and custom subagents survive normalization with their model untouched", async () => {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    const base = { modelOptions: {}, systemPrompt: "Work.", contextScope: "previous-assistant-reply" as const }

    await manager.createSubagent({ ...base, name: "router", provider: "openrouter", model: "moonshotai/kimi-k2.5:nitro" })
    await manager.createSubagent({ ...base, name: "glm-worker", provider: "custom", model: "glm/glm-5.3" })

    const reloaded = trackManager(new AppSettingsManager(filePath))
    await reloaded.initialize()
    expect(reloaded.getSnapshot().subagents.map((s) => [s.name, s.provider, s.model])).toEqual([
      ["router", "openrouter", "moonshotai/kimi-k2.5:nitro"],
      ["glm-worker", "custom", "glm/glm-5.3"],
    ])
  })
})

describe("serviceBus", () => {
  const TOKEN = "bus-token-1234567890"

  async function freshManager() {
    const filePath = await createTempFilePath()
    const manager = trackManager(new AppSettingsManager(filePath))
    await manager.initialize()
    return { manager, filePath }
  }

  test("persists the token to the settings file but exposes only its hint, and hands the server the credential", async () => {
    const { manager, filePath } = await freshManager()

    const written = await manager.writePatch({ serviceBus: { enabled: true, token: TOKEN } })

    const onDisk = JSON.parse(await readFile(filePath, "utf8")) as { serviceBus: { token: string; enabled: boolean } }
    expect(onDisk.serviceBus.token).toBe(TOKEN)
    expect(JSON.stringify(written)).not.toContain(TOKEN)
    expect(JSON.stringify(await readAppSettingsSnapshot(filePath))).not.toContain(TOKEN)
    expect(manager.getSnapshot().serviceBus.tokenHint).toBe(TOKEN.slice(-4))
    expect(manager.getServiceBusCredential()).toBe(TOKEN)
  })

  test("a patch without a token keeps it, an empty token keeps it, and null clears it", async () => {
    const { manager } = await freshManager()
    await manager.writePatch({ serviceBus: { token: TOKEN } })

    await manager.writePatch({ serviceBus: { enabled: true } })
    await manager.writePatch({ serviceBus: { token: "" } })
    expect(manager.getServiceBusCredential()).toBe(TOKEN)

    await manager.writePatch({ serviceBus: { token: null } })
    expect(manager.getServiceBusCredential()).toBeNull()
    expect(manager.getSnapshot().serviceBus.tokenHint).toBeNull()
  })

  test("rejects an invalid stream value without changing the stored settings", async () => {
    const { manager } = await freshManager()
    await expect(manager.writePatch({ serviceBus: { stream: { replicas: 0 } } })).rejects.toThrow("Replicas")
    expect(manager.getSnapshot().serviceBus.stream.replicas).toBe(1)
  })
})

test("concurrent OAuth state writes for two MCP servers both persist, so a rotated refresh token is never lost", async () => {
  const filePath = await createTempFilePath()
  const mgr = trackManager(new AppSettingsManager(filePath))
  await mgr.initialize()
  await mgr.writePatch({ customMcpServers: { create: { name: "alpha", transport: "http", url: "https://alpha.test/mcp", headers: {} } } })
  await mgr.writePatch({ customMcpServers: { create: { name: "beta", transport: "http", url: "https://beta.test/mcp", headers: {} } } })
  const [alpha, beta] = mgr.getSnapshot().customMcpServers
  const authed = (refreshToken: string): McpOAuthState => ({
    enabled: true,
    status: "authenticated",
    tokens: { access_token: `AT-${refreshToken}`, refresh_token: refreshToken, token_type: "Bearer" },
  })

  await Promise.all([
    mgr.writePatch({ customMcpServers: { setOAuthState: { id: alpha!.id, oauth: authed("RT-alpha") } } }),
    mgr.writePatch({ customMcpServers: { setOAuthState: { id: beta!.id, oauth: authed("RT-beta") } } }),
  ])

  const reloaded = trackManager(new AppSettingsManager(filePath))
  await reloaded.initialize()
  const refreshTokens = reloaded.getSnapshot().customMcpServers.map((s) => (s.transport === "stdio" ? undefined : s.oauth?.tokens?.refresh_token))
  expect(refreshTokens).toEqual(["RT-alpha", "RT-beta"])
})
