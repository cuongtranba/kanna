

import { describe, test, expect } from "vite-plus/test"
import { FULL_ACCESS_HARNESS, WORKSPACE_HARNESS } from "#shared/harness-profile.ts"
import { harnessSpawnKey, workspaceBoundary } from "#server/harness-boundary.ts"
import { spawnClaudeTurn, type SpawnClaudeTurnArgs, type SpawnClaudeTurnDeps } from "#server/claude-session-spawner.ts"
import { OAuthPoolUnavailableError } from "#server/oauth-errors.ts"
import { POLICY_DEFAULT } from "#shared/permission-policy.ts"
import { ClaudeSessionState } from "#server/claude-session-state.ts"
import type { ActiveTurn } from "#server/claude-session-state.ts"
import type { ClaudeSessionHandle } from "#server/harness-types.ts"
import type { LlmProviderSnapshot } from "#shared/types.ts"
import type { CustomProviderCredential } from "#shared/custom-providers.ts"
import type { SdkEndpointEnv } from "#server/sdk-endpoint.ts"
import { MCP_SOURCE_AUTONOMY_DEFAULTS } from "#shared/inbox/autonomy.ts"
import type { McpPollSource } from "#shared/mcp-sources/types.ts"
import type { McpServerConfig } from "#shared/mcp-types.ts"


function makeFakeHandle(overrides: Partial<ClaudeSessionHandle> = {}): ClaudeSessionHandle {
  return {
    provider: "claude",
    stream: (async function* () {})(),
    interrupt: async () => {},
    close: () => {},
    closed: Promise.resolve(),
    sendPrompt: async () => {},
    setModel: async () => {},
    setPermissionMode: async () => {},
    pushChannelPrompt: undefined,
    ...overrides,
  }
}

const CUSTOM_CREDENTIALS: Record<string, CustomProviderCredential> = {
  glm: { label: "GLM (Z.AI)", baseUrl: "https://api.z.ai/api/anthropic", apiKey: "glm-key-1234", contextWindow: null },
  kimi: { label: "Kimi (Moonshot)", baseUrl: "https://api.moonshot.ai/anthropic", apiKey: "kimi-key-5678", contextWindow: null },
  ollama: { label: "Ollama (local)", baseUrl: "http://localhost:11434", apiKey: "ollama", contextWindow: 65536 },
}

function makeOpenRouterProvider(apiKey = "or-key"): LlmProviderSnapshot {
  return {
    provider: "openrouter",
    apiKey,
    model: "openai/gpt-4o",
    baseUrl: "https://openrouter.ai/api/v1",
    resolvedBaseUrl: "https://openrouter.ai/api/v1",
    enabled: true,
    warning: null,
    filePathDisplay: "",
  }
}

function makeSession(overrides: Partial<ConstructorParameters<typeof ClaudeSessionState>[0]> = {}): ClaudeSessionState {
  return new ClaudeSessionState({
    id: "sess-1",
    chatId: "chat-1",
    session: makeFakeHandle(),
    localPath: "/tmp/project",
    additionalDirectories: [],
    model: "claude-opus-4",
    effort: undefined,
    planMode: false,
    sessionToken: null,
    accountInfoLoaded: false,
    nextPromptSeq: 0,
    pendingPromptSeqs: [],
    activeTokenId: null,
    oauthKeyMasked: null,
    oauthLabel: null,
    endpointKeyMasked: null,
    endpointModel: null,
    lastUsedAt: 0,
    backgroundTasks: new Map(),
    selfWakeActive: false,
    recentToolDescriptions: new Map(),
    backgroundLaunchToolIds: new Set<string>(),
    backgroundTaskDeadlineAt: 0,
    backgroundTaskWakeCount: 0,
    backgroundTasksLevelSourced: false,
    loopArmedAtSpawn: false,
    harnessKey: harnessSpawnKey(FULL_ACCESS_HARNESS, undefined),
    cancelledResultPending: 0,
    suppressSessionTokenPersist: false,
    backgroundTaskWakeSuppressed: false,
    ...overrides,
  })
}

function makeArgs(overrides: Partial<SpawnClaudeTurnArgs> = {}): SpawnClaudeTurnArgs {
  return {
    chatId: "chat-1",
    projectId: "proj-1",
    localPath: "/tmp/project",
    model: "claude-opus-4",
    planMode: false,
    sessionToken: null,
    forkSession: false,
    onToolRequest: async () => null,
    provider: "claude",
    ...overrides,
  }
}

function makeDeps(overrides: Partial<SpawnClaudeTurnDeps> = {}): SpawnClaudeTurnDeps {
  const claudeSessions = new Map<string, ClaudeSessionState>()
  const activeTurns = new Map<string, ActiveTurn>()
  const mentionedSubagentIdsByChat = new Map<string, string[]>()

  const fakeHandle = makeFakeHandle()

  return {
    claudeSessions,
    activeTurns,
    mentionedSubagentIdsByChat,
    oauthPool: null,
    startClaudeSessionFn: async () => fakeHandle,
    subagentOrchestrator: {} as SpawnClaudeTurnDeps["subagentOrchestrator"],
    toolCallback: null,
    tunnelGateway: null,
    isLoopArmed: () => null,
    closeClaudeSession: () => {},
    enforceClaudeSessionBudget: () => {},
    readLlmProvider: async () => { throw new Error("readLlmProvider called unexpectedly") },
    getCustomProviderCredential: (id) => CUSTOM_CREDENTIALS[id] ?? null,
    buildPoolUnavailableMessage: () => "pool unavailable",
    store: { recordHarnessProblem: async () => {} },
    listOpenRouterModelsFn: null,
    getSubagents: () => [],
    getAppSettingsSnapshot: () => ({}),
    getEnabledCustomMcpServers: () => [],
    buildOAuthBearers: async () => ({ byServerId: new Map(), usableUntil: null }),
    setupLoop: async () => ({ ok: false as const, errors: [] }),
    stopLoop: async () => {},
    resumeLoop: async () => ({ resumed: false, reason: "no_previous_loop" } as const),
    armCron: async () => ({ jobId: "cron-test" }),
    resolveChatPolicy: () => POLICY_DEFAULT,
    getCostBaselineUsd: () => undefined,
    runClaudeSession: () => {},
    emitStateChange: () => {},
    onCompaction: () => {},
    ...overrides,
  }
}


describe("spawnClaudeTurn", () => {
  describe("fresh session spawn", () => {
    test("creates and registers a new ClaudeSessionState when no session exists", async () => {
      const deps = makeDeps()
      const args = makeArgs()

      const turn = await spawnClaudeTurn(deps, args)

      expect(deps.claudeSessions.size).toBe(1)
      const session = deps.claudeSessions.get("chat-1")
      expect(session).toBeDefined()
      expect(session?.chatId).toBe("chat-1")
      expect(session?.localPath).toBe("/tmp/project")
      expect(session?.model).toBe("claude-opus-4")
      expect(turn.provider).toBe("claude")
    })

    test("starts an openrouter session through the SDK with the stored API key", async () => {
      let forwarded: SdkEndpointEnv | null | undefined
      const deps = makeDeps({
        startClaudeSessionFn: async (a) => { forwarded = a.endpoint; return makeFakeHandle() },
        readLlmProvider: async () => makeOpenRouterProvider("or-key"),
      })

      await spawnClaudeTurn(deps, makeArgs({ provider: "openrouter", model: "moonshotai/kimi-k2.5" }))

      expect(forwarded).toEqual({ baseUrl: "https://openrouter.ai/api", apiKey: "or-key", aliasModel: null, contextWindow: null })
      expect(deps.claudeSessions.get("chat-1")?.endpointKey).toBe("openrouter")
    })

    test("starts a custom endpoint session on the SDK with the vendor model, the endpoint credentials and no OAuth token", async () => {
      let started: { model: string; endpoint: SdkEndpointEnv | null | undefined; oauthToken: string | null } | undefined
      let poolAsked = false
      const deps = makeDeps({
        oauthPool: {
          pickActive: () => { poolAsked = true; return { id: "t1", token: "oauth", label: "pool" } },
          hasAnyToken: () => true,
          markUsed: () => {},
          release: () => {},
        },
        startClaudeSessionFn: async (a) => {
          started = { model: a.model, endpoint: a.endpoint, oauthToken: a.oauthToken }
          return makeFakeHandle()
        },
      })

      await spawnClaudeTurn(deps, makeArgs({ provider: "custom", model: "glm/glm-5.3" }))

      expect(started).toEqual({
        model: "glm-5.3",
        endpoint: { baseUrl: "https://api.z.ai/api/anthropic", apiKey: "glm-key-1234", aliasModel: "glm-5.3", contextWindow: null },
        oauthToken: null,
      })
      expect(poolAsked).toBe(false)
      const session = deps.claudeSessions.get("chat-1")
      expect(session?.model).toBe("glm/glm-5.3")
      expect(session?.endpointKey).toBe("custom:glm")
      expect(session?.endpointLabel).toBe("GLM (Z.AI)")
    })

    test("a custom endpoint with a context window hands the same window to the SDK env and to Kanna's own meter", async () => {
      let started: { model: string; endpoint: SdkEndpointEnv | null | undefined; contextWindowOverride: number | undefined } | undefined
      const deps = makeDeps({
        startClaudeSessionFn: async (a) => {
          started = { model: a.model, endpoint: a.endpoint, contextWindowOverride: a.contextWindowOverride }
          return makeFakeHandle()
        },
      })

      await spawnClaudeTurn(deps, makeArgs({ provider: "custom", model: "ollama/qwen3.6:35b-a3b-coding" }))

      expect(started).toEqual({
        model: "qwen3.6:35b-a3b-coding",
        endpoint: {
          baseUrl: "http://localhost:11434",
          apiKey: "ollama",
          aliasModel: "qwen3.6:35b-a3b-coding",
          contextWindow: 65536,
        },
        contextWindowOverride: 65536,
      })
    })

    test("a custom endpoint without a context window leaves Kanna's meter to its default", async () => {
      let override: number | undefined | null = null
      const deps = makeDeps({ startClaudeSessionFn: async (a) => { override = a.contextWindowOverride; return makeFakeHandle() } })

      await spawnClaudeTurn(deps, makeArgs({ provider: "custom", model: "glm/glm-5.3" }))

      expect(override).toBeUndefined()
    })

    test("a vendor model id containing a slash reaches the SDK intact", async () => {
      let model: string | undefined
      const deps = makeDeps({ startClaudeSessionFn: async (a) => { model = a.model; return makeFakeHandle() } })

      await spawnClaudeTurn(deps, makeArgs({ provider: "custom", model: "glm/acme/glm-5.3:fast" }))

      expect(model).toBe("acme/glm-5.3:fast")
    })

    test("refuses a custom model that is not qualified with its provider", async () => {
      await expect(spawnClaudeTurn(makeDeps(), makeArgs({ provider: "custom", model: "glm-5.3" })))
        .rejects.toThrow("is not a custom endpoint model")
    })

    test("refuses a custom model whose provider was removed, naming it", async () => {
      const deps = makeDeps({ getCustomProviderCredential: () => null })

      await expect(spawnClaudeTurn(deps, makeArgs({ provider: "custom", model: "glm/glm-5.3" })))
        .rejects.toThrow("Custom provider 'glm' was removed — pick another model")
    })

    test("fires runClaudeSession in fire-and-forget manner", async () => {
      let sessionPassed: ClaudeSessionState | undefined
      const deps = makeDeps({
        runClaudeSession: (session) => { sessionPassed = session },
      })

      await spawnClaudeTurn(deps, makeArgs())

      expect(sessionPassed).toBeDefined()
      expect(sessionPassed?.chatId).toBe("chat-1")
    })

    test("calls enforceClaudeSessionBudget with chatId", async () => {
      const calls: Array<string | undefined> = []
      const deps = makeDeps({
        enforceClaudeSessionBudget: (chatId) => { calls.push(chatId) },
      })

      await spawnClaudeTurn(deps, makeArgs())

      expect(calls.length).toBeGreaterThanOrEqual(1)
      expect(calls[0]).toBe("chat-1")
    })
  })

  describe("session reuse", () => {
    test("reuses existing session when localPath and effort are the same", async () => {
      const deps = makeDeps()
      const existingSession = makeSession({ lastUsedAt: 100 })
      deps.claudeSessions.set("chat-1", existingSession)

      let sdkCalled = false
      deps.startClaudeSessionFn = async () => { sdkCalled = true; return makeFakeHandle() }

      await spawnClaudeTurn(deps, makeArgs())

      expect(sdkCalled).toBe(false)
      expect(existingSession.lastUsedAt).toBeGreaterThan(100)
    })

    test("calls setModel on reuse when model changes", async () => {
      let modelSet: string | undefined
      const fakeHandle = makeFakeHandle({
        setModel: async (model) => { modelSet = model },
      })
      const deps = makeDeps()
      const existingSession = makeSession({ session: fakeHandle, model: "claude-opus-4" })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ model: "claude-sonnet-4" }))

      expect(modelSet).toBe("claude-sonnet-4")
      expect(existingSession.model).toBe("claude-sonnet-4")
    })

    test("respawns on a model switch within one custom endpoint so background tasks follow the new model", async () => {
      const started: (string | null | undefined)[] = []
      let modelSet = false
      const deps = makeDeps({
        startClaudeSessionFn: async (a) => {
          started.push(a.endpoint?.aliasModel)
          return makeFakeHandle({ setModel: async () => { modelSet = true } })
        },
      })

      await spawnClaudeTurn(deps, makeArgs({ provider: "custom", model: "ollama/qwen3.6:35b-a3b-coding" }))
      await spawnClaudeTurn(deps, makeArgs({ provider: "custom", model: "ollama/qwen3.6:27b-coding" }))

      expect(started).toEqual(["qwen3.6:35b-a3b-coding", "qwen3.6:27b-coding"])
      expect(modelSet).toBe(false)
    })

    test("respawns a warm custom session after its endpoint is edited, and reuses it otherwise", async () => {
      const credentials = { ...CUSTOM_CREDENTIALS }
      let starts = 0
      const deps = makeDeps({
        getCustomProviderCredential: (id) => credentials[id] ?? null,
        startClaudeSessionFn: async () => { starts += 1; return makeFakeHandle() },
      })
      const args = makeArgs({ provider: "custom", model: "ollama/qwen3.6:35b-a3b-coding" })

      await spawnClaudeTurn(deps, args)
      await spawnClaudeTurn(deps, args)
      expect(starts).toBe(1)

      credentials.ollama = { ...CUSTOM_CREDENTIALS.ollama!, contextWindow: 131072 }
      await spawnClaudeTurn(deps, args)
      expect(starts).toBe(2)
    })

    test("respawns instead of switching model when the new model belongs to another custom endpoint", async () => {
      let closedSession: ClaudeSessionState | undefined
      let modelSet = false
      let started: { model: string; baseUrl: string | undefined } | undefined
      const deps = makeDeps({
        closeClaudeSession: (_, session) => { closedSession = session },
        startClaudeSessionFn: async (a) => {
          started = { model: a.model, baseUrl: a.endpoint?.baseUrl }
          return makeFakeHandle()
        },
      })
      const existingSession = makeSession({
        session: makeFakeHandle({ setModel: async () => { modelSet = true } }),
        model: "glm/glm-5.3",
        endpointKey: "custom:glm",
      })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ provider: "custom", model: "kimi/kimi-k3" }))

      expect(closedSession).toBe(existingSession)
      expect(modelSet).toBe(false)
      expect(started).toEqual({ model: "kimi-k3", baseUrl: "https://api.moonshot.ai/anthropic" })
      expect(deps.claudeSessions.get("chat-1")?.endpointKey).toBe("custom:kimi")
    })

    test("changes effort in place on a reused session, keeping its process and background tasks", async () => {
      const effortsSet: (string | undefined)[] = []
      let closed = false
      let started = false
      const deps = makeDeps({
        closeClaudeSession: () => { closed = true },
        startClaudeSessionFn: async () => { started = true; return makeFakeHandle() },
      })
      const existingSession = makeSession({
        session: makeFakeHandle({ setEffort: async (effort) => { effortsSet.push(effort) } }),
        effort: "high",
      })
      existingSession.backgroundTasks.set("bg-1", { taskType: "local_bash", description: "sleep 100", startedAt: 0, outputPath: null })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ effort: "low" }))

      expect(effortsSet).toEqual(["low"])
      expect(closed).toBe(false)
      expect(started).toBe(false)
      expect(deps.claudeSessions.get("chat-1")).toBe(existingSession)
      expect(existingSession.effort).toBe("low")
      expect(existingSession.backgroundTasks.size).toBe(1)
    })

    test("clearing effort back to the model default is set in place, not respawned", async () => {
      const effortsSet: (string | undefined)[] = []
      let started = false
      const deps = makeDeps({ startClaudeSessionFn: async () => { started = true; return makeFakeHandle() } })
      const existingSession = makeSession({
        session: makeFakeHandle({ setEffort: async (effort) => { effortsSet.push(effort) } }),
        effort: "high",
      })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ effort: undefined }))

      expect(effortsSet).toEqual([undefined])
      expect(started).toBe(false)
      expect(existingSession.effort).toBeUndefined()
    })

    test("sets the model before the effort, so the effort is checked against the new model", async () => {
      const calls: string[] = []
      const deps = makeDeps()
      const existingSession = makeSession({
        session: makeFakeHandle({
          setModel: async (model) => { calls.push(`model:${model}`) },
          setEffort: async (effort) => { calls.push(`effort:${effort}`) },
        }),
        effort: "high",
      })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ model: "claude-sonnet-4", effort: "max" }))

      expect(calls).toEqual(["model:claude-sonnet-4", "effort:max"])
    })

    test("respawns with the new effort when the session rejects an in-place effort change", async () => {
      let closedSession: ClaudeSessionState | undefined
      const startedEfforts: (string | undefined)[] = []
      const deps = makeDeps({
        closeClaudeSession: (_, session) => { closedSession = session },
        startClaudeSessionFn: async (a) => { startedEfforts.push(a.effort); return makeFakeHandle() },
      })
      const existingSession = makeSession({
        session: makeFakeHandle({ setEffort: async () => { throw new Error("flag settings layer would be discarded") } }),
        effort: "high",
      })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ effort: "low" }))

      expect(closedSession).toBe(existingSession)
      expect(startedEfforts).toEqual(["low"])
      expect(deps.claudeSessions.get("chat-1")?.effort).toBe("low")
    })

    test("respawns with the new effort when the session cannot change effort in place", async () => {
      let closedSession: ClaudeSessionState | undefined
      const startedEfforts: (string | undefined)[] = []
      const deps = makeDeps({
        closeClaudeSession: (_, session) => { closedSession = session },
        startClaudeSessionFn: async (a) => { startedEfforts.push(a.effort); return makeFakeHandle() },
      })
      const existingSession = makeSession({ effort: "high" })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ effort: "low" }))

      expect(closedSession).toBe(existingSession)
      expect(startedEfforts).toEqual(["low"])
    })

    test("calls setPermissionMode on reuse when planMode changes", async () => {
      let planModeSet: boolean | undefined
      const fakeHandle = makeFakeHandle({
        setPermissionMode: async (pm) => { planModeSet = pm },
      })
      const deps = makeDeps()
      const existingSession = makeSession({ session: fakeHandle, planMode: false })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ planMode: true }))

      expect(planModeSet).toBe(true)
      expect(existingSession.planMode).toBe(true)
    })
  })

  describe("session eviction", () => {
    test("a /clear deferred while the session was busy takes effect on the next turn: the old session closes and a new one starts", async () => {
      const closed: ClaudeSessionState[] = []
      const deps = makeDeps({ closeClaudeSession: (_, session) => { closed.push(session) } })
      const existingSession = makeSession()
      existingSession.contextClearPending = true
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs())

      expect(closed).toEqual([existingSession])
      expect(deps.claudeSessions.get("chat-1")).not.toBe(existingSession)
    })

    test("evicts existing session and spawns fresh one when localPath changes", async () => {
      let closedSession: ClaudeSessionState | undefined
      const deps = makeDeps({
        closeClaudeSession: (_, session) => { closedSession = session },
      })
      const existingSession = makeSession({ localPath: "/tmp/project" })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ localPath: "/tmp/other" }))

      expect(closedSession).toBe(existingSession)
      const newSession = deps.claudeSessions.get("chat-1")
      expect(newSession?.localPath).toBe("/tmp/other")
    })

    test("evicts existing session when forkSession is true", async () => {
      let closedSession: ClaudeSessionState | undefined
      const deps = makeDeps({
        closeClaudeSession: (_, session) => { closedSession = session },
      })
      const existingSession = makeSession()
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs({ forkSession: true }))

      expect(closedSession).toBe(existingSession)
    })

    test("evicts existing session when loop armed state flips from false to true", async () => {
      let closedSession: ClaudeSessionState | undefined
      const deps = makeDeps({
        closeClaudeSession: (_, session) => { closedSession = session },
        isLoopArmed: () => ({ subagentId: "sa-1", prompt: "loop", armedAt: 0, scheduleId: "s", consecutiveFailures: 0, verifyCommand: null, workdirAbs: null, trackingFileRel: null, parallelism: 1, timeBudgetMinutes: null }),
      })
      const existingSession = makeSession({ loopArmedAtSpawn: false })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs())

      expect(closedSession).toBe(existingSession)
      const newSession = deps.claudeSessions.get("chat-1")
      expect(newSession?.loopArmedAtSpawn).toBe(true)
    })

    test("respawns a warm session when its project's boundary changes, so the old session's access cannot outlive the new setting", async () => {
      let closedSession: ClaudeSessionState | undefined
      const deps = makeDeps({
        closeClaudeSession: (_, session) => { closedSession = session },
      })
      const existingSession = makeSession()
      deps.claudeSessions.set("chat-1", existingSession)

      const boundary = workspaceBoundary(WORKSPACE_HARNESS, { projectRoot: "/tmp/project", cwd: "/tmp/project", additionalDirectories: [] }) ?? undefined
      await spawnClaudeTurn(deps, makeArgs({ boundary, instructions: { harness: WORKSPACE_HARNESS } }))

      expect(closedSession).toBe(existingSession)
    })

    test("keeps a warm session when only a project default such as the model changes, since nothing about the session depends on it", async () => {
      let closedSession: ClaudeSessionState | undefined
      const deps = makeDeps({
        closeClaudeSession: (_, session) => { closedSession = session },
      })
      deps.claudeSessions.set("chat-1", makeSession())

      await spawnClaudeTurn(deps, makeArgs({ instructions: { harness: { ...FULL_ACCESS_HARNESS, defaults: { claude: { model: "claude-sonnet-5-5" } } } } }))

      expect(closedSession).toBeUndefined()
    })

    test("refreshes expired MCP bearers in place on a reused session instead of respawning it", async () => {
      const bearersSet: ReadonlyMap<string, string>[] = []
      let closed = false
      let started = false
      const freshUntil = Date.now() + 840_000
      const deps = makeDeps({
        closeClaudeSession: () => { closed = true },
        startClaudeSessionFn: async () => { started = true; return makeFakeHandle() },
        buildOAuthBearers: async () => ({ byServerId: new Map([["srv", "fresh"]]), usableUntil: freshUntil }),
      })
      const existingSession = makeSession({
        session: makeFakeHandle({ setMcpBearers: async (bearers) => { bearersSet.push(bearers) } }),
        mcpBearersUsableUntil: Date.now() - 1,
      })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs())

      expect(bearersSet).toEqual([new Map([["srv", "fresh"]])])
      expect(closed).toBe(false)
      expect(started).toBe(false)
      expect(deps.claudeSessions.get("chat-1")).toBe(existingSession)
      expect(existingSession.mcpBearersUsableUntil).toBe(freshUntil)
    })

    test("refreshes expired MCP bearers in place while the session holds background work, so its MCP calls stop failing", async () => {
      const bearersSet: ReadonlyMap<string, string>[] = []
      let closed = false
      const deps = makeDeps({
        closeClaudeSession: () => { closed = true },
        buildOAuthBearers: async () => ({ byServerId: new Map([["srv", "fresh"]]), usableUntil: Date.now() + 840_000 }),
      })
      const existingSession = makeSession({
        session: makeFakeHandle({ setMcpBearers: async (bearers) => { bearersSet.push(bearers) } }),
        mcpBearersUsableUntil: Date.now() - 1,
        backgroundTasks: new Map([["task-1", { taskType: null, description: null, startedAt: 0, outputPath: null }]]),
        backgroundTasksLevelSourced: true,
      })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs())

      expect(bearersSet).toHaveLength(1)
      expect(closed).toBe(false)
      expect(existingSession.mcpBearersUsableUntil).toBeGreaterThan(Date.now())
    })

    test("respawns an idle session when the in-place bearer refresh fails, so the new process gets a fresh token", async () => {
      let closedSession: ClaudeSessionState | undefined
      const deps = makeDeps({
        closeClaudeSession: (_, session) => { closedSession = session },
        buildOAuthBearers: async () => ({ byServerId: new Map([["srv", "fresh"]]), usableUntil: Date.now() + 840_000 }),
      })
      const existingSession = makeSession({
        session: makeFakeHandle({ setMcpBearers: async () => { throw new Error("Claude Code could not reconnect srv") } }),
        mcpBearersUsableUntil: Date.now() - 1,
      })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs())

      expect(closedSession).toBe(existingSession)
      expect(deps.claudeSessions.get("chat-1")?.mcpBearersUsableUntil).toBeGreaterThan(Date.now())
    })

    test("respawns an idle session whose handle cannot change MCP servers in place", async () => {
      let closedSession: ClaudeSessionState | undefined
      const deps = makeDeps({ closeClaudeSession: (_, session) => { closedSession = session } })
      const existingSession = makeSession({ mcpBearersUsableUntil: Date.now() - 1 })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs())

      expect(closedSession).toBe(existingSession)
    })

    test("keeps a session holding background work when the in-place bearer refresh fails, since a respawn would kill that work", async () => {
      let closedSession: ClaudeSessionState | undefined
      const expiredAt = Date.now() - 1
      const deps = makeDeps({ closeClaudeSession: (_, session) => { closedSession = session } })
      const existingSession = makeSession({
        session: makeFakeHandle({ setMcpBearers: async () => { throw new Error("Claude Code could not reconnect srv") } }),
        mcpBearersUsableUntil: expiredAt,
        backgroundTasks: new Map([["task-1", { taskType: null, description: null, startedAt: 0, outputPath: null }]]),
        backgroundTasksLevelSourced: true,
      })
      deps.claudeSessions.set("chat-1", existingSession)

      await spawnClaudeTurn(deps, makeArgs())

      expect(closedSession).toBeUndefined()
      expect(existingSession.mcpBearersUsableUntil).toBe(expiredAt)
    })

    test("keeps a session whose bearers are still usable, without touching its MCP servers", async () => {
      let closedSession: ClaudeSessionState | undefined
      let bearersSet = 0
      const deps = makeDeps({ closeClaudeSession: (_, session) => { closedSession = session } })
      deps.claudeSessions.set("chat-1", makeSession({
        session: makeFakeHandle({ setMcpBearers: async () => { bearersSet += 1 } }),
        mcpBearersUsableUntil: Date.now() + 60_000,
      }))

      await spawnClaudeTurn(deps, makeArgs())

      expect(closedSession).toBeUndefined()
      expect(bearersSet).toBe(0)
    })
  })

  describe("OAuth pool handling", () => {
    test("throws OAuthPoolUnavailableError when pool has tokens but none available", async () => {
      const deps = makeDeps({
        oauthPool: {
          pickActive: () => null,
          hasAnyToken: () => true,
          markUsed: () => {},
          release: () => {},
        },
      })

      await expect(spawnClaudeTurn(deps, makeArgs({ provider: "claude" }))).rejects.toThrow(
        OAuthPoolUnavailableError,
      )
    })

    test("releases OAuth token when session spawn fails", async () => {
      let released = false
      const deps = makeDeps({
        oauthPool: {
          pickActive: () => ({ id: "tok-1", token: "tok-value", label: "test" }),
          hasAnyToken: () => true,
          markUsed: () => {},
          release: () => { released = true },
        },
        startClaudeSessionFn: async () => { throw new Error("spawn failed") },
      })

      await expect(spawnClaudeTurn(deps, makeArgs())).rejects.toThrow("spawn failed")
      expect(released).toBe(true)
    })

    test("marks the picked token as used and keeps only its masked key on the session", async () => {
      let markedId: string | undefined
      const deps = makeDeps({
        oauthPool: {
          pickActive: () => ({ id: "tok-abc", token: "sk-ant-oat01-abcdefghijklmnop1234", label: "my-token" }),
          hasAnyToken: () => true,
          markUsed: (id) => { markedId = id },
          release: () => {},
        },
      })

      await spawnClaudeTurn(deps, makeArgs({ provider: "claude" }))

      expect(markedId).toBe("tok-abc")
      const session = deps.claudeSessions.get("chat-1")
      expect(session?.activeTokenId).toBe("tok-abc")
      expect(session?.oauthLabel).toBe("my-token")
      expect(session?.oauthKeyMasked).toBe("sk-ant-oat01...1234")
    })
  })

  describe("return value", () => {
    test("returned HarnessTurn has an empty stream, leaving the session's events to its own runner", async () => {
      const deps = makeDeps({
        startClaudeSessionFn: async () => makeFakeHandle({
          stream: (async function* () { yield { type: "session_token" as const, sessionToken: "tok-1" } })(),
        }),
      })
      const turn = await spawnClaudeTurn(deps, makeArgs())
      const events: unknown[] = []
      for await (const e of turn.stream) {
        events.push(e)
      }
      expect(events).toHaveLength(0)
    })
  })
})

describe("cost baseline wiring", () => {
  test("resuming a session hands the stored SDK running total to the new process", async () => {
    let baseline: number | undefined = -1
    const deps = makeDeps({
      getCostBaselineUsd: () => 0.42,
      startClaudeSessionFn: async (a) => {
        baseline = a.costBaselineUsd
        return makeFakeHandle()
      },
    })

    await spawnClaudeTurn(deps, makeArgs({ sessionToken: "sess-prior" }))

    expect(baseline).toBe(0.42)
  })

  test("a fresh session starts its running total from zero", async () => {
    let baseline: number | undefined = -1
    const deps = makeDeps({
      getCostBaselineUsd: () => 0.42,
      startClaudeSessionFn: async (a) => {
        baseline = a.costBaselineUsd
        return makeFakeHandle()
      },
    })

    await spawnClaudeTurn(deps, makeArgs({ sessionToken: null }))

    expect(baseline).toBeUndefined()
  })
})

describe("compaction observer wiring", () => {
  test("forwards onCompaction so the compaction hooks can be registered", async () => {
    let forwarded: unknown = "unset"
    const deps = makeDeps({
      startClaudeSessionFn: async (a) => {
        forwarded = a.onCompaction
        return makeFakeHandle()
      },
    })

    await spawnClaudeTurn(deps, makeArgs())

    expect(typeof forwarded).toBe("function")
  })
})

describe("inbox handler tool policy", () => {
  const REPLY = { tool: "zalo_send_message", args: {}, resultIdPath: "" }

  function pollSource(serverId: string, reply: typeof REPLY | null): McpPollSource {
    return {
      id: `src-${serverId}`,
      name: serverId,
      serverId,
      enabled: true,
      threadKeyPath: "",
      senderPath: "",
      textPath: "",
      handler: { mode: "notify", chatId: "c1", template: "t", replyHint: "", pushEnabled: true },
      reply,
      autonomy: MCP_SOURCE_AUTONOMY_DEFAULTS,
      mode: "poll",
      tool: "list",
      args: {},
      cursorArg: "since",
      cursorPath: "cursor",
      itemsPath: "items",
      itemKeyPath: null,
      intervalMs: 5000,
      createdAt: 1,
      updatedAt: 1,
    }
  }

  function httpServer(id: string, name: string): McpServerConfig {
    return { id, name, enabled: true, createdAt: "", updatedAt: "", lastTest: { status: "untested" }, transport: "http", url: "http://127.0.0.1/mcp", headers: {} }
  }

  function activeTurn(scheduleId: string | undefined): ActiveTurn {
    return {
      chatId: "chat-1",
      provider: "claude",
      turn: { provider: "claude", stream: (async function* () {})(), getAccountInfo: async () => null, interrupt: async () => {}, close: () => {} },
      startedAt: 0,
      model: "claude-opus-4",
      planMode: false,
      status: "running",
      postToolFollowUp: null,
      hasFinalResult: false,
      cancelRequested: false,
      cancelRecorded: false,
      waitStartedAt: null,
      userMessageId: null,
      scheduleId,
    }
  }

  test("the session policy reads the turn running on the chat right now, because sessions are reused", async () => {
    let policyOf: (() => { replyServerNames: readonly string[] } | null) | undefined
    const deps = makeDeps({
      startClaudeSessionFn: async (a) => { policyOf = a.inboxToolPolicy; return makeFakeHandle() },
      getAppSettingsSnapshot: () => ({
        mcpSources: [pollSource("srv-zalo", REPLY), pollSource("srv-feed", null)],
        customMcpServers: [httpServer("srv-zalo", "zalo-mcp"), httpServer("srv-feed", "feed")],
      }),
    })

    await spawnClaudeTurn(deps, makeArgs())
    expect(policyOf?.()).toBeNull()

    deps.activeTurns.set("chat-1", activeTurn("mcp-src-1-d1"))
    expect(policyOf?.()).toEqual({ replyServerNames: ["zalo-mcp"] })

    deps.activeTurns.set("chat-1", activeTurn("inbox-reply-thread-1-1"))
    expect(policyOf?.()).toBeNull()
  })
})

describe("delegation provenance", () => {
  test("a session in a live self-wake with no active turn still has a parent to delegate under", async () => {
    let context: NonNullable<Parameters<SpawnClaudeTurnDeps["startClaudeSessionFn"]>[0]["kannaMcp"]>["delegationContext"]
    const deps = makeDeps({
      startClaudeSessionFn: async (a) => {
        context = a.kannaMcp?.delegationContext
        return makeFakeHandle()
      },
    })
    await spawnClaudeTurn(deps, makeArgs())
    const session = deps.claudeSessions.get("chat-1")
    if (!session) throw new Error("session was not registered")
    expect(context?.getParentUserMessageId()).toBeNull()

    session.selfWakeActive = true

    expect(context?.getParentUserMessageId()).toBe(`self-wake:${session.id}`)
  })
})

describe("Code Mode setting wiring", () => {
  test("a spawn forwards the claudeCodeMode setting and defaults to on when the snapshot has none", async () => {
    const forwarded: boolean[] = []
    const settings: { claudeCodeMode?: boolean } = {}
    const deps = makeDeps({
      getAppSettingsSnapshot: () => settings,
      startClaudeSessionFn: async (a) => { forwarded.push(a.codeMode); return makeFakeHandle() },
    })

    await spawnClaudeTurn(deps, makeArgs({ chatId: "chat-default" }))
    settings.claudeCodeMode = false
    await spawnClaudeTurn(deps, makeArgs({ chatId: "chat-off" }))

    expect(forwarded).toEqual([true, false])
  })

  test("a spawn forwards a configured auto-compact window and sends none for auto", async () => {
    const forwarded: (number | undefined)[] = []
    const settings: { claudeAutoCompactWindow?: "auto" | number } = {}
    const deps = makeDeps({
      getAppSettingsSnapshot: () => settings,
      startClaudeSessionFn: async (a) => { forwarded.push(a.autoCompactWindow); return makeFakeHandle() },
    })

    await spawnClaudeTurn(deps, makeArgs({ chatId: "chat-unset" }))
    settings.claudeAutoCompactWindow = "auto"
    await spawnClaudeTurn(deps, makeArgs({ chatId: "chat-auto" }))
    settings.claudeAutoCompactWindow = 600_000
    await spawnClaudeTurn(deps, makeArgs({ chatId: "chat-600k" }))

    expect(forwarded).toEqual([undefined, undefined, 600_000])
  })

  test("toggling the setting does not respawn a live session", async () => {
    let starts = 0
    const settings: { claudeCodeMode?: boolean } = { claudeCodeMode: true }
    const deps = makeDeps({
      getAppSettingsSnapshot: () => settings,
      startClaudeSessionFn: async () => { starts += 1; return makeFakeHandle() },
    })
    const args = makeArgs()

    await spawnClaudeTurn(deps, args)
    settings.claudeCodeMode = false
    await spawnClaudeTurn(deps, args)

    expect(starts).toBe(1)
  })
})
