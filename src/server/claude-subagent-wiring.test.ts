
import { afterEach, describe, expect, test } from "vite-plus/test"
import {
  buildClaudeSubagentStarter,
  buildSubagentProviderRunForChat,
  type SubagentWiringDeps,
  type BuildSubagentProviderRunForChatArgs,
} from "#server/claude-subagent-wiring.ts"
import { SubagentOrchestrator, type ProviderRunStart } from "#server/subagent-orchestrator.ts"
import { WORKSPACE_HARNESS, type HarnessProfile } from "#shared/harness-profile.ts"
import { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import type { Subagent } from "#shared/subagent-types.ts"
import type { ToolCallbackService } from "#server/tool-callback.ts"
import { buildKannaMcpTools, type KannaMcpDelegationContext } from "#server/kanna-mcp.ts"
import type { PeerChatOrigin } from "#shared/command-origin.ts"
import { PeerMessenger, type PeerChatInfo } from "#server/peer-messaging/peer-messenger.ts"
import { createTestEventStore, resetTestEventStorage } from "#server/storage/test-helpers.ts"
import { parseJsonObject, stringField } from "#shared/json.ts"


const NOOP_PROMISE = () => Promise.resolve(null as unknown as never)

function makeDeps(overrides: Partial<SubagentWiringDeps> = {}): SubagentWiringDeps {
  const pendingResolvers = new Map<
    string,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >()

  const fakeSession = { interrupt: () => {}, getAccountInfo: async () => null, close: () => {}, closed: Promise.resolve(), setModel: async () => {}, setPermissionMode: async () => {}, sendPrompt: NOOP_PROMISE, pushChannelPrompt: NOOP_PROMISE }

  return {
    store: {
      requireChat: (chatId) => ({
        id: chatId,
        projectId: "proj-1",
        provider: "claude",
        model: "claude-opus-4-5",
        effort: undefined,
        serviceTier: undefined,
        planMode: false,
        title: "Test chat",
        createdAt: 0,
        updatedAt: 0,
        tokenCount: 0,
        compactFailureCount: 0,
        policyOverride: undefined,
        stackProjectIds: [],
      } as never),
      getProject: (_id) => ({
        id: "proj-1",
        localPath: "/tmp/test-project",
        title: "Test Project",
        createdAt: 0,
        updatedAt: 0,
      } as never),
      getStack: () => null,
      appendSubagentEvent: async () => {},
      recordHarnessProblem: async () => {},
    },
    startClaudeSessionFn: async (_a) => fakeSession as never,
    subagentOrchestrator: {
      notifySubagentToolPending: () => {},
    } as never,
    codexManager: {} as never,
    antigravityManager: new AntigravityAcpManager(),
    oauthPool: null,
    subagentPendingResolvers: pendingResolvers as never,
    realpath: (p) => p,
    getEnabledCustomMcpServers: () => [],
    buildOAuthBearers: async () => ({ byServerId: new Map(), usableUntil: null }),
    resolveChatPolicy: () => ({ mode: "acceptEdits" } as never),
    emitStateChange: () => {},
    buildPoolUnavailableMessage: () => "no token available",
    getAppSettingsSnapshot: () => ({}),
    readLlmProvider: async () => ({ provider: "claude", apiKey: null } as never),
    getCustomProviderCredential: () => null,
    ...overrides,
  }
}

const BASE_SUBAGENT = {
  id: "subagent-1",
  name: "Test Agent",
  description: "A test agent",
  provider: "claude" as const,
  model: "claude-opus-4-5",
  modelOptions: { reasoningEffort: "low" as const, contextWindow: "200k" as const },
  systemPrompt: "You are a test agent",
  contextScope: "full-transcript" as const,
  triggerMode: "manual" as const,
  workingDir: undefined,
  allowedPaths: undefined,
  maxTurns: undefined,
  updatedAt: 0,
  createdAt: 0,
}

const BASE_ARGS: BuildSubagentProviderRunForChatArgs = {
  subagent: BASE_SUBAGENT,
  chatId: "chat-1",
  primer: null,
  userInstruction: "do something",
  runId: "run-1",
  abortSignal: new AbortController().signal,
  depth: 0,
  ancestorSubagentIds: [],
  parentUserMessageId: "msg-1",
}


const DELEGATION_CONTEXT: KannaMcpDelegationContext = {
  parentSubagentId: "subagent-1",
  parentRunId: "run-1",
  ancestorSubagentIds: ["subagent-1"],
  depth: 1,
  getParentUserMessageId: () => "msg-1",
  getMentionedSubagentIds: () => [],
}

describe("buildClaudeSubagentStarter", () => {
  test("returns a function", () => {
    const starter = buildClaudeSubagentStarter(makeDeps(), { chatId: "chat-1", delegationContext: DELEGATION_CONTEXT, beaconToolsAllowed: false })
    expect(typeof starter).toBe("function")
  })

  test("calls startClaudeSessionFn with merged mcpServers", async () => {
    let capturedArgs: unknown = null
    const deps = makeDeps({
      startClaudeSessionFn: async (a) => {
        capturedArgs = a
        return {} as never
      },
      getEnabledCustomMcpServers: () => [{ id: "s1", name: "server1", transport: "stdio", command: "npx", args: [], env: {}, disabled: false }] as never,
      buildOAuthBearers: async () => ({ byServerId: new Map([["s1", "bearer-token"]]), usableUntil: null }),
    })
    const starter = buildClaudeSubagentStarter(deps, { chatId: "chat-1", delegationContext: DELEGATION_CONTEXT, beaconToolsAllowed: false })
    await starter({
      projectId: "proj",
      localPath: "/tmp/x",
      model: "claude-opus-4-5",
      effort: undefined,
      planMode: false,
      sessionToken: null,
      forkSession: false,
      oauthToken: null,
      onToolRequest: async () => null,
    } as never)

    expect(capturedArgs).not.toBeNull()
    const args = capturedArgs as Record<string, unknown>
    expect(Array.isArray(args.customMcpServers)).toBe(true)
    expect((args.customMcpServers as unknown[]).length).toBe(1)
    expect(args.oauthBearers).toBeInstanceOf(Map)
  })

  test("a subagent session gets the configured auto-compact window", async () => {
    const forwarded: (number | undefined)[] = []
    const settings: { claudeAutoCompactWindow?: "auto" | number } = { claudeAutoCompactWindow: 600_000 }
    const deps = makeDeps({
      getAppSettingsSnapshot: () => settings,
      startClaudeSessionFn: async (a) => {
        forwarded.push(a.autoCompactWindow)
        return {} as never
      },
    })
    const starter = buildClaudeSubagentStarter(deps, { chatId: "chat-1", delegationContext: DELEGATION_CONTEXT, beaconToolsAllowed: false })
    const sessionArgs = {
      projectId: "proj",
      localPath: "/tmp/x",
      model: "claude-opus-4-5",
      planMode: false,
      sessionToken: null,
      forkSession: false,
      oauthToken: null,
      onToolRequest: async () => null,
    }
    await starter(sessionArgs)
    settings.claudeAutoCompactWindow = "auto"
    await starter(sessionArgs)

    expect(forwarded).toEqual([600_000, undefined])
  })

  const PARENT_TOOL_CALLBACK: ToolCallbackService = {
    submit: async () => ({ status: "answered", decision: { kind: "deny", reason: "unused" } }),
    answer: async () => {},
    cancel: async () => {},
    cancelAllForChat: async () => {},
    recoverOnStartup: async () => {},
  }

  async function startWith(beaconToolsAllowed: boolean) {
    const captured: Parameters<SubagentWiringDeps["startClaudeSessionFn"]>[0][] = []
    const starter = buildClaudeSubagentStarter(
      makeDeps({
        toolCallback: PARENT_TOOL_CALLBACK,
        startClaudeSessionFn: async (a) => {
          captured.push(a)
          return {} as never
        },
      }),
      { chatId: "chat-1", delegationContext: DELEGATION_CONTEXT, beaconToolsAllowed },
    )
    await starter({
      projectId: "proj",
      localPath: "/tmp/x",
      model: "claude-opus-4-5",
      effort: undefined,
      planMode: false,
      sessionToken: null,
      forkSession: false,
      oauthToken: null,
      onToolRequest: async () => null,
    } as never)
    return captured[0]
  }

  test("a subagent granted beacon tools receives the parent's tool callback so its beacon approvals reach the user", async () => {
    const args = await startWith(true)
    expect(args?.kannaMcp?.beaconToolsAllowed).toBe(true)
    expect(args?.toolCallback).toBe(PARENT_TOOL_CALLBACK)
  })

  test("a subagent not granted beacon tools gets neither the flag nor a tool callback", async () => {
    const args = await startWith(false)
    expect(args?.kannaMcp?.beaconToolsAllowed).toBe(false)
    expect(args?.toolCallback).toBeUndefined()
  })
})


describe("buildSubagentProviderRunForChat", () => {
  test("returns a ProviderRunStart with a start function", () => {
    const result: ProviderRunStart = buildSubagentProviderRunForChat(makeDeps(), BASE_ARGS)
    expect(typeof result.start).toBe("function")
  })

  test("throws when project is not found", () => {
    const deps = makeDeps({
      store: {
        requireChat: (_chatId) => ({ id: _chatId, projectId: "proj-missing" } as never),
        getProject: (_id) => undefined,
        getStack: () => null,
        appendSubagentEvent: async () => {},
        recordHarnessProblem: async () => {},
      },
    })
    expect(() => buildSubagentProviderRunForChat(deps, BASE_ARGS)).toThrow(
      "Project proj-missing not found for chat chat-1",
    )
  })
})


describe("a Claude subagent delegating to further subagents", () => {
  afterEach(resetTestEventStorage)

  async function runChain(chain: readonly string[], maxChainDepth?: number) {
    const [first, ...delegatedNext] = chain
    if (first === undefined) throw new Error("a chain needs a first subagent")
    const store = createTestEventStore()
    await store.initialize()
    const project = await store.openProject("/tmp/kanna-delegation-chain")
    const chat = await store.createChat(project.id)
    const started: string[] = []
    const refusals: string[] = []

    const orchestrator = new SubagentOrchestrator({
      store,
      maxChainDepth,
      appSettings: {
        getSnapshot: () => ({
          subagents: [...new Set(chain)].map((id): Subagent => ({ ...BASE_SUBAGENT, id, name: id, triggerMode: "auto" })),
        }),
      },
      startProviderRun: (run) => {
        started.push(run.subagent.id)
        return buildSubagentProviderRunForChat(makeDeps({
          store,
          subagentOrchestrator: orchestrator,
          startClaudeSessionFn: async (session) => {
            const next = delegatedNext.shift()
            if (next !== undefined) {
              const delegate = buildKannaMcpTools({
                ...session.kannaMcp, projectId: project.id, localPath: project.localPath, chatId: chat.id,
              }).find((tool) => tool.name === "delegate_subagent")
              if (!delegate) throw new Error("the session was started without delegate_subagent")
              const result = await delegate.handler({ subagent_id: next, prompt: "continue" }, undefined)
              const [content] = result.content
              const outcome = content?.type === "text" ? parseJsonObject(content.text) : null
              const refusal = outcome && stringField(outcome, "error_code")
              if (refusal) refusals.push(refusal)
            }
            return {
              provider: "claude",
              stream: (async function* () {})(),
              interrupt: async () => {},
              close: () => {},
              closed: Promise.resolve(),
              sendPrompt: async () => {},
              setModel: async () => {},
              setPermissionMode: async () => {},
            }
          },
        }), run)
      },
    })
    await orchestrator.delegateRun({
      chatId: chat.id,
      parentUserMessageId: "msg-1",
      parentRunId: null,
      parentSubagentId: null,
      ancestorSubagentIds: [],
      depth: 0,
      subagentId: first,
      prompt: "start",
      mentionedSubagentIds: [],
    })
    return { started, refusals }
  }

  test("each delegation goes one level deeper, so a chain past the depth limit is refused and never starts", async () => {
    expect(await runChain(["planner", "coder", "reviewer"])).toEqual({
      started: ["planner", "coder"],
      refusals: ["DEPTH_EXCEEDED"],
    })
  })

  test("a subagent cannot delegate back to one already in its chain, even with depth to spare", async () => {
    expect(await runChain(["planner", "coder", "planner"], 5)).toEqual({
      started: ["planner", "coder"],
      refusals: ["LOOP_DETECTED"],
    })
  })
})


describe("buildSubagentProviderRunForChat — authReady", () => {
  const authReadyFor = (deps: SubagentWiringDeps, provider: Subagent["provider"] = "claude") =>
    buildSubagentProviderRunForChat(deps, {
      ...BASE_ARGS,
      subagent: { ...BASE_SUBAGENT, provider },
    }).authReady()

  const poolWith = (hasAny: boolean, usable: boolean) =>
    ({
      hasAnyToken: () => hasAny,
      hasUsable: () => usable,
      pickActive: () => null,
      markUsed: () => {},
    }) as unknown as SubagentWiringDeps["oauthPool"]

  test("claude is ready with no pool configured — local CLI credentials", async () => {
    expect(await authReadyFor(makeDeps({ oauthPool: null }))).toBe(true)
  })

  test("claude is ready with an empty pool — matches the main-chat spawn gate", async () => {
    expect(await authReadyFor(makeDeps({ oauthPool: poolWith(false, false) }))).toBe(true)
  })

  test("claude is ready when the pool holds a usable token", async () => {
    expect(await authReadyFor(makeDeps({ oauthPool: poolWith(true, true) }))).toBe(true)
  })

  test("claude is NOT ready when tokens exist but none are usable", async () => {
    expect(await authReadyFor(makeDeps({ oauthPool: poolWith(true, false) }))).toBe(false)
  })

  test("readiness does not depend on a claudeAuth.authenticated settings flag", async () => {
    const deps = makeDeps({ oauthPool: poolWith(false, false), getAppSettingsSnapshot: () => ({}) })
    expect(await authReadyFor(deps)).toBe(true)
  })

  test("openrouter still gates on its own provider snapshot", async () => {
    const deps = makeDeps({
      readLlmProvider: async () => ({ provider: "openrouter", apiKey: "", enabled: true }) as never,
    })
    expect(await authReadyFor(deps, "openrouter")).toBe(false)
  })

  test("a custom subagent is ready only while its provider still holds an API key", async () => {
    const custom = (apiKey: string | null) => (id: string) =>
      id === "glm" && apiKey !== null ? { label: "GLM", baseUrl: "https://api.z.ai/api/anthropic", apiKey, contextWindow: null } : null
    const run = (getCustomProviderCredential: SubagentWiringDeps["getCustomProviderCredential"], model: string) =>
      buildSubagentProviderRunForChat(makeDeps({ getCustomProviderCredential }), {
        ...BASE_ARGS,
        subagent: { ...BASE_SUBAGENT, provider: "custom", model },
      }).authReady()

    expect(await run(custom("glm-key"), "glm/glm-5.3")).toBe(true)
    expect(await run(custom(null), "glm/glm-5.3")).toBe(false)
    expect(await run(custom("glm-key"), "glm-5.3")).toBe(false)
  })

  test("non-claude, non-openrouter providers are always ready", async () => {
    expect(await authReadyFor(makeDeps({ oauthPool: poolWith(true, false) }), "codex")).toBe(true)
  })
})

describe("buildSubagentProviderRunForChat — custom endpoint session", () => {
  const OLLAMA_CREDENTIAL = {
    label: "Ollama (local)",
    baseUrl: "http://localhost:11434",
    apiKey: "ollama",
    contextWindow: 65536,
  }

  async function startedWith(credential: typeof OLLAMA_CREDENTIAL | null, provider: "custom" | "claude", model: string) {
    const captured: Parameters<SubagentWiringDeps["startClaudeSessionFn"]>[0][] = []
    const deps = makeDeps({
      getCustomProviderCredential: () => credential,
      startClaudeSessionFn: async (a) => {
        captured.push(a)
        return {
          provider: "claude",
          stream: (async function* () {})(),
          interrupt: async () => {},
          close: () => {},
          closed: Promise.resolve(),
        } as never
      },
    })
    await buildSubagentProviderRunForChat(deps, {
      ...BASE_ARGS,
      subagent: { ...BASE_SUBAGENT, provider, model },
    }).start(() => {}, () => {})
    return captured[0]
  }

  test("a custom subagent starts on its endpoint with Claude model names mapped to its model and the endpoint's window", async () => {
    const started = await startedWith(OLLAMA_CREDENTIAL, "custom", "ollama/qwen3.6:35b-a3b-coding")

    expect(started?.model).toBe("qwen3.6:35b-a3b-coding")
    expect(started?.endpoint).toEqual({
      baseUrl: "http://localhost:11434",
      apiKey: "ollama",
      aliasModel: "qwen3.6:35b-a3b-coding",
      contextWindow: 65536,
    })
    expect(started?.contextWindowOverride).toBe(65536)
  })

  test("a Claude subagent starts with no endpoint and no window override", async () => {
    const started = await startedWith(null, "claude", "claude-opus-4-5")

    expect(started?.endpoint).toBeNull()
    expect(started?.contextWindowOverride).toBeUndefined()
  })
})


describe("a Claude subagent's boundary", () => {
  async function startedWith(opts: { harness?: HarnessProfile; allowedPaths?: string[] }) {
    const captured: Parameters<SubagentWiringDeps["startClaudeSessionFn"]>[0][] = []
    const base = makeDeps()
    const deps = makeDeps({
      store: {
        ...base.store,
        getProject: () => ({ id: "proj-1", localPath: "/tmp/test-project", title: "P", createdAt: 0, updatedAt: 0, harness: opts.harness } as never),
      },
      subagentOrchestrator: { notifySubagentToolPending: () => {} } as never,
      startClaudeSessionFn: async (a) => {
        captured.push(a)
        return { provider: "claude", stream: (async function* () {})(), interrupt: async () => {}, close: () => {}, closed: Promise.resolve() } as never
      },
    })
    await buildSubagentProviderRunForChat(deps, {
      ...BASE_ARGS,
      subagent: { ...BASE_SUBAGENT, allowedPaths: opts.allowedPaths },
    }).start(() => {}, () => {})
    return captured[0]
  }

  test("a subagent in a full-access project starts with no boundary", async () => {
    expect((await startedWith({}))?.boundary).toBeUndefined()
  })

  test("a subagent in a workspace project starts inside the project's workspace boundary", async () => {
    const started = await startedWith({ harness: WORKSPACE_HARNESS })

    expect(started?.boundary?.kind).toBe("workspace")
    expect(started?.boundary?.writeRoots).toContain("/tmp/test-project")
  })

  test("a path-confined subagent is bound to its paths for writes and reads, even in a full-access project, and gets no stack directories", async () => {
    const started = await startedWith({ allowedPaths: ["src"] })

    expect(started?.boundary?.writeRoots).toEqual(["/tmp/test-project/src"])
    expect(started?.boundary?.readRoots).toEqual(["/tmp/test-project/src"])
    expect(started?.restrictedAllowedPaths).toEqual(["/tmp/test-project/src"])
    expect(started?.additionalDirectories).toEqual([])
  })

  test("a path-confined subagent cannot delegate, so a child run cannot escape its paths", async () => {
    const confined = await startedWith({ allowedPaths: ["src"] })
    const free = await startedWith({})

    expect(confined?.kannaMcp?.subagentOrchestrator).toBeUndefined()
    expect(free?.kannaMcp?.subagentOrchestrator).toBeDefined()
  })
})


describe("the kanna tools a Claude subagent session receives", () => {
  const PARENT_CHAT = "chat-1"
  const peerChat = (chatId: string): PeerChatInfo => ({
    chatId, title: `Chat ${chatId}`, projectId: "proj-1", projectTitle: "Project", provider: "claude", peerInbound: null, archived: false, lastActiveAt: 0,
  })
  const sent: { chatId: string; content: string; origin: PeerChatOrigin }[] = []
  const messenger = new PeerMessenger({
    listChats: () => [peerChat(PARENT_CHAT), peerChat("chat-2")],
    getChat: (chatId) => peerChat(chatId),
    activeStatuses: () => new Map(),
    queuedMessages: () => [],
    globalInbound: () => "accept",
    enqueue: async (chatId, content, origin) => { sent.push({ chatId, content, origin }); return "q-1" },
    startNextQueued: async () => {},
    injectMidTurn: async () => false,
    after: () => () => {},
    now: () => 0,
    newId: () => "msg-1",
  })

  async function subagentTools() {
    const captured: Parameters<SubagentWiringDeps["startClaudeSessionFn"]>[0][] = []
    const starter = buildClaudeSubagentStarter(
      makeDeps({
        peerMessenger: messenger,
        startClaudeSessionFn: async (a) => {
          captured.push(a)
          return {} as never
        },
      }),
      {
        chatId: "chat-1",
        delegationContext: { ...DELEGATION_CONTEXT, parentRunId: "run-1", parentSubagentName: "reviewer" },
        beaconToolsAllowed: false,
      },
    )
    await starter({
      projectId: "proj", localPath: "/tmp/x", model: "claude-opus-4-5", effort: undefined, planMode: false,
      sessionToken: null, forkSession: false, oauthToken: null, chatId: PARENT_CHAT, onToolRequest: async () => null,
    } as never)
    const kannaMcp = captured[0]?.kannaMcp
    if (!kannaMcp) throw new Error("the session was started without kanna tools")
    return buildKannaMcpTools({ ...kannaMcp, projectId: "proj", localPath: "/tmp/x", chatId: PARENT_CHAT })
  }

  test("a subagent gets no Kanna task tools: it shares the parent chat's native task list instead", async () => {
    const names = (await subagentTools()).map((t) => t.name)
    expect(names.filter((name) => name.startsWith("task_"))).toEqual([])
  })

  test("a subagent can message other chats, and the message names the subagent run that sent it", async () => {
    const tools = await subagentTools()
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["list_peer_chats", "send_chat_message", "wait_for_chat_message"]))
    const send = tools.find((t) => t.name === "send_chat_message")
    if (!send) throw new Error("send_chat_message missing")
    await send.handler({ to: "chat-2", message: "can you review this" }, undefined)
    expect(sent).toEqual([{
      chatId: "chat-2",
      content: "can you review this",
      origin: expect.objectContaining({ fromChatId: PARENT_CHAT, fromRunId: "run-1", fromSubagentName: "reviewer" }),
    }])
  })
})
