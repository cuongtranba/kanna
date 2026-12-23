
import { describe, test, expect, beforeEach, afterEach } from "vite-plus/test"
import {
  resolveProvider,
  getProviderSettings,
  shouldInjectProactiveCompact,
  isProactiveCompactEnabled,
  enqueueMessage,
  dequeueAndStartQueuedMessage,
  maybeStartNextQueuedMessage,
  deliverPrompt,
  sendCommand,
  type SendCommandDeps,
} from "#server/claude-send-command.ts"
import type { CommandOrigin } from "#shared/command-origin.ts"
import type { QueuedChatMessage, ChatAttachment, CustomModelEntry, TranscriptEntry } from "#shared/types.ts"
import type { ChatProviderPreferences, ModelOptions } from "#shared/provider-model-types.ts"
import { FULL_ACCESS_HARNESS, type HarnessProfile } from "#shared/harness-profile.ts"
import type { StartTurnForChatArgs } from "#server/claude-turn-starter.ts"
import { ClaudeSessionState, type ActiveTurn } from "#server/claude-session-state.ts"
import { PendingToolSlots } from "#server/pending-tool-slot.ts"
import type { JsonValue } from "#shared/json.ts"
import { buildCodexCompactPrompt } from "#shared/builtin-commands.ts"


function makeQueuedMessage(overrides: Partial<QueuedChatMessage> = {}): QueuedChatMessage {
  return {
    id: "qm-1",
    content: "hello",
    attachments: [],
    createdAt: Date.now(),
    provider: undefined,
    model: undefined,
    ...overrides,
  }
}

const NO_ATTACHMENTS: ChatAttachment[] = []

const STUB_HANDLE = {
  provider: "claude" as const,
  stream: { [Symbol.asyncIterator]: () => ({ next: async () => ({ value: undefined, done: true }) }) } as any,
  getAccountInfo: async () => null,
  interrupt: async () => {},
  close: () => {},
  sendPrompt: async () => {},
  closed: Promise.resolve(),
  setModel: async () => {},
  setPermissionMode: async () => {},
}

function makeTestSession(overrides: Partial<ConstructorParameters<typeof ClaudeSessionState>[0]> = {}): ClaudeSessionState {
  return new ClaudeSessionState({
    id: "test-session",
    chatId: "chat-1",
    session: STUB_HANDLE,
    localPath: "/tmp/project",
    additionalDirectories: [],
    model: "claude-opus-4-1",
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
    backgroundTaskDeadlineAt: 0,
    backgroundTaskWakeCount: 0,
    backgroundTasksLevelSourced: false,
    selfWakeActive: false,
    recentToolDescriptions: new Map(),
    backgroundLaunchToolIds: new Set(),
    loopArmedAtSpawn: false,
    cancelledResultPending: 0,
    suppressSessionTokenPersist: false,
    backgroundTaskWakeSuppressed: false,
    ...overrides,
  })
}

type DepsOptions = {
  activeChatIds?: string[]
  startingChatIds?: string[]
  pendingToolChatIds?: string[]
  queuedMessages?: QueuedChatMessage[]
  chatProvider?: "claude" | "openrouter" | "codex" | "antigravity" | null
  chatModel?: string
  chatModelOptions?: ModelOptions
  projectHarness?: HarnessProfile
  providerDefaults?: ChatProviderPreferences
  setChatModelCalls?: Array<{ chatId: string; model: string; modelOptions?: ModelOptions }>
  chatCompactFailures?: number
  messages?: { chatId: string; count: number }[]
  stopLoopCalled?: string[]
  emitStateCalled?: string[]
  startTurnCalled?: StartTurnForChatArgs[]
  enqueuedMessages?: Array<{ chatId: string; content: string; origin?: CommandOrigin; clientSendId?: string }>
  removedMessages?: Array<{ chatId: string; id: string }>
  createdChats?: string[]
  analyticsEvents?: string[]
  session?: ClaudeSessionState | null
  customModels?: readonly CustomModelEntry[]
  clearedChatIds?: string[]
  turnReachesCommit?: boolean
  transcript?: TranscriptEntry[]
  cronCalls?: Array<{ chatId: string; ok: boolean }>
  localCommands?: Record<string, { prompt: string; kind: "skill" | "command" }>
  mcpCommands?: Record<string, string>
  expandCalls?: Array<{ chatId: string; content: string }>
  pendingTools?: PendingToolSlots
  activeTurns?: Map<string, ActiveTurn>
  appendedMessages?: TranscriptEntry[]
}

function makeDeps(opts: DepsOptions = {}): SendCommandDeps & { startTurnCalled: StartTurnForChatArgs[] } {
  const activeChatIds = new Set(opts.activeChatIds ?? [])
  const startingChatIds = new Set(opts.startingChatIds ?? [])
  const pendingToolChatIds = new Set(opts.pendingToolChatIds ?? [])
  const queuedMessages: QueuedChatMessage[] = opts.queuedMessages ?? []
  const stopLoopCalled = opts.stopLoopCalled ?? []
  const emitStateCalled = opts.emitStateCalled ?? []
  const startTurnCalled: StartTurnForChatArgs[] = opts.startTurnCalled ?? []
  const enqueuedMessages = opts.enqueuedMessages ?? []
  const removedMessages = opts.removedMessages ?? []
  const createdChats = opts.createdChats ?? []
  const analyticsEvents = opts.analyticsEvents ?? []
  const customModels = opts.customModels ?? []

  return {
    startTurnCalled,
    store: {
      createChat: async (projectId: string) => {
        const id = `chat-new-${projectId}`
        createdChats.push(id)
        return { id }
      },
      requireChat: (_chatId: string) => ({
        projectId: "proj-1",
        provider: opts.chatProvider ?? null,
        model: opts.chatModel,
        modelOptions: opts.chatModelOptions,
      }),
      getProject: (_projectId: string) => (opts.projectHarness ? { harness: opts.projectHarness } : undefined),
      setChatModel: async (chatId: string, model: string, modelOptions?: ModelOptions) => {
        opts.setChatModelCalls?.push({ chatId, model, modelOptions })
      },
      getChat: (_chatId: string) => ({
        compactFailureCount: opts.chatCompactFailures ?? 0,
      }),
      enqueueMessage: async (chatId: string, msg: Omit<QueuedChatMessage, "id" | "createdAt">) => {
        const queued: QueuedChatMessage = {
          id: `qm-enqueued-${enqueuedMessages.length}`,
          createdAt: Date.now(),
          content: msg.content,
          attachments: msg.attachments,
          provider: msg.provider,
          model: msg.model,
          modelOptions: msg.modelOptions,
          planMode: msg.planMode,
          autoContinue: msg.autoContinue,
          origin: msg.origin,
          clientSendId: msg.clientSendId,
        }
        enqueuedMessages.push({ chatId, content: msg.content, origin: msg.origin, clientSendId: msg.clientSendId })
        return queued
      },
      removeQueuedMessage: async (chatId: string, id: string) => {
        removedMessages.push({ chatId, id })
      },
      getQueuedMessages: (_chatId: string) => queuedMessages,
      getMessages: (_chatId: string) => opts.transcript ?? [],
      getRecentRawEntries: (_chatId: string, limit: number) => (opts.transcript ?? []).slice(-limit),
      getLatestContextWindowUsage: (_chatId: string) => null,
      appendMessage: async (_chatId: string, entry: TranscriptEntry) => { opts.appendedMessages?.push(entry) },
    },
    activeTurns: {
      has: (chatId: string) => activeChatIds.has(chatId) || (opts.activeTurns?.has(chatId) ?? false),
      get: (chatId: string) => opts.activeTurns?.get(chatId),
    },
    startingTurns: {
      has: (chatId: string) => startingChatIds.has(chatId),
    },
    pendingTools: opts.pendingTools ?? {
      has: (chatId: string) => pendingToolChatIds.has(chatId),
      get: (_chatId: string) => null,
      take: (_chatId: string, _toolUseId: string) => null,
    },
    claudeSessions: {
      get: (_chatId: string) => opts.session ?? undefined,
    },
    resolveBackgroundTaskMaxMs: () => 1_800_000,
    autoResumeByChat: {
      set: (_chatId: string, _value: boolean) => {},
    },
    analytics: {
      track: (event: string) => { analyticsEvents.push(event) },
    },
    getAppSettingsSnapshot: () => ({ customModels, providerDefaults: opts.providerDefaults }),
    stopLoop: async (chatId: string, reason: string) => {
      stopLoopCalled.push(`${chatId}:${reason}`)
    },
    emitStateChange: (chatId: string) => { emitStateCalled.push(chatId) },
    startTurnForChat: async (args: StartTurnForChatArgs) => {
      startTurnCalled.push(args)
      if (opts.turnReachesCommit ?? true) await args.onTurnRecorded?.()
    },
    clearChatContext: async (chatId: string) => { (opts.clearedChatIds ?? []).push(chatId) },
    runCronCommand: async (chatId: string, result: { ok: boolean }) => {
      (opts.cronCalls ?? []).push({ chatId, ok: result.ok })
      return null
    },
    expandSlashCommand: (chatId: string, content: string) => {
      opts.expandCalls?.push({ chatId, content })
      const name = /^\/([\w:./-]+)/.exec(content.trim())?.[1] ?? ""
      const hit = opts.localCommands?.[name]
      return hit ? { prompt: hit.prompt, name, kind: hit.kind } : null
    },
    expandMcpSkillCommand: (_chatId: string, content: string) => {
      const name = /^\/([\w:./-]+)/.exec(content.trim())?.[1] ?? ""
      const prompt = opts.mcpCommands?.[name]
      return prompt === undefined ? null : { prompt, name, kind: "skill" }
    },
  }
}


describe("resolveProvider", () => {
  test("returns command provider when set", () => {
    expect(resolveProvider({ provider: "codex" }, null)).toBe("codex")
  })

  test("falls back to chat provider when command has none", () => {
    expect(resolveProvider({}, "openrouter")).toBe("openrouter")
  })

  test("falls back to claude when both are null", () => {
    expect(resolveProvider({}, null)).toBe("claude")
  })

  test("command provider overrides chat provider", () => {
    expect(resolveProvider({ provider: "codex" }, "claude")).toBe("codex")
  })
})


describe("getProviderSettings", () => {
  test("claude provider returns model string", () => {
    const settings = getProviderSettings("claude", { model: "claude-opus-4-5" }, [])
    expect(typeof settings.model).toBe("string")
    expect(settings.model.length).toBeGreaterThan(0)
  })

  test("claude provider sets planMode false when not set", () => {
    const settings = getProviderSettings("claude", {}, [])
    expect(settings.planMode).toBe(false)
  })

  test("antigravity provider resolves its default model, effort and no fast tier", () => {
    const settings = getProviderSettings("antigravity", { modelOptions: { antigravity: { reasoningEffort: "high" } } }, [])
    expect(settings).toEqual({ model: "gemini-4-carbon", effort: "high", serviceTier: undefined, planMode: false })
  })

  test("openrouter provider uses model from options directly", () => {
    const settings = getProviderSettings("openrouter", { model: "anthropic/claude-3.5-sonnet" }, [])
    expect(settings.model).toBe("anthropic/claude-3.5-sonnet")
  })

  test("openrouter provider falls back to default model when blank", () => {
    const settings = getProviderSettings("openrouter", { model: "   " }, [])
    expect(typeof settings.model).toBe("string")
    expect(settings.model.length).toBeGreaterThan(0)
  })

  test("custom provider keeps a configured endpoint model and falls back to the first configured one otherwise", () => {
    const providers = [{
      id: "glm",
      label: "GLM",
      baseUrl: "https://api.z.ai/api/anthropic",
      apiKeyHint: null,
      models: [{ id: "glm-5.3", label: "" }, { id: "glm-5.3-flash", label: "" }],
      createdAt: 0,
      updatedAt: 0,
    }]

    expect(getProviderSettings("custom", { model: "glm/glm-5.3-flash" }, [], providers).model).toBe("glm/glm-5.3-flash")
    expect(getProviderSettings("custom", { model: "kimi/kimi-k3" }, [], providers).model).toBe("glm/glm-5.3")
    expect(getProviderSettings("custom", {}, [], providers).model).toBe("glm/glm-5.3")
  })

  test("custom provider refuses to start a turn when no endpoint is configured", () => {
    expect(() => getProviderSettings("custom", { model: "glm/glm-5.3" }, [], []))
      .toThrow("No custom endpoint is configured")
  })

  test("codex provider returns a model string", () => {
    const settings = getProviderSettings("codex", {}, [])
    expect(typeof settings.model).toBe("string")
  })

  test("codex provider runs a model from the live app-server list instead of the static default", () => {
    const live = { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }], defaultModel: "gpt-6.3-astra" }
    expect(getProviderSettings("codex", { model: "gpt-6.3-astra" }, [], [], live).model).toBe("gpt-6.3-astra")
    expect(getProviderSettings("codex", {}, [], [], live).model).toBe("gpt-6.3-astra")
  })
})


describe("shouldInjectProactiveCompact", () => {
  const originalFlag = process.env.KANNA_PROACTIVE_COMPACT
  afterEach(() => {
    if (originalFlag === undefined) delete process.env.KANNA_PROACTIVE_COMPACT
    else process.env.KANNA_PROACTIVE_COMPACT = originalFlag
  })

  test("returns false for slash commands", () => {
    const deps = makeDeps()
    expect(shouldInjectProactiveCompact(deps, "chat-1", "/compact")).toBe(false)
    expect(shouldInjectProactiveCompact(deps, "chat-1", "  /clear")).toBe(false)
  })

  test("returns false when getMessages returns empty (no usage data)", () => {
    const deps = makeDeps({ chatCompactFailures: 0 })
    expect(shouldInjectProactiveCompact(deps, "chat-1", "hello")).toBe(false)
  })

  test("returns false when failure count is at or above threshold", () => {
    const deps = makeDeps({ chatCompactFailures: 5 })
    expect(shouldInjectProactiveCompact(deps, "chat-1", "hello")).toBe(false)
  })

  test("stays off by default so the Claude Code CLI owns compaction", () => {
    const deps = makeDeps({ chatCompactFailures: 0 })
    deps.store.getLatestContextWindowUsage = () => ({
      usedTokens: 190_000,
      maxTokens: 200_000,
      compactsAutomatically: false,
    })

    expect(isProactiveCompactEnabled({})).toBe(false)
    expect(shouldInjectProactiveCompact(deps, "chat-1", "hello")).toBe(false)
  })

  test("KANNA_PROACTIVE_COMPACT=enabled turns Kanna's own injection back on", () => {
    expect(isProactiveCompactEnabled({ KANNA_PROACTIVE_COMPACT: "enabled" })).toBe(true)
    expect(isProactiveCompactEnabled({ KANNA_PROACTIVE_COMPACT: "disabled" })).toBe(false)
  })

  test("prefers store.getLatestContextWindowUsage over a full getMessages read", () => {
    process.env.KANNA_PROACTIVE_COMPACT = "enabled"
    const deps = makeDeps({ chatCompactFailures: 0 })
    deps.store.getLatestContextWindowUsage = () => ({
      usedTokens: 190_000,
      maxTokens: 200_000,
      compactsAutomatically: false,
    })
    deps.store.getMessages = () => { throw new Error("must not read the whole transcript") }

    expect(shouldInjectProactiveCompact(deps, "chat-1", "hello")).toBe(true)
  })

  test("a null from store.getLatestContextWindowUsage does NOT fall through to getMessages", () => {
    const deps = makeDeps({ chatCompactFailures: 0 })
    deps.store.getLatestContextWindowUsage = () => null
    deps.store.getMessages = () => { throw new Error("must not fall through on a null usage") }

    expect(shouldInjectProactiveCompact(deps, "chat-1", "hello")).toBe(false)
  })
})


describe("enqueueMessage", () => {
  test("calls store.enqueueMessage with the right content", async () => {
    const enqueuedMessages: Array<{ chatId: string; content: string }> = []
    const deps = makeDeps({ enqueuedMessages })
    await enqueueMessage(deps, "chat-1", "test content", NO_ATTACHMENTS)
    expect(enqueuedMessages).toEqual([{ chatId: "chat-1", content: "test content" }])
  })

  test("emits state change after enqueue", async () => {
    const emitStateCalled: string[] = []
    const deps = makeDeps({ emitStateCalled })
    await enqueueMessage(deps, "chat-1", "msg", NO_ATTACHMENTS)
    expect(emitStateCalled).toContain("chat-1")
  })

  test("returns the queued message with an id", async () => {
    const deps = makeDeps()
    const result = await enqueueMessage(deps, "chat-1", "content", NO_ATTACHMENTS)
    expect(result.id).toMatch(/^qm-enqueued-/)
    expect(result.content).toBe("content")
  })

  test("passes provider and model from options", async () => {
    const enqueuedMessages: Array<{ chatId: string; content: string }> = []
    const deps = makeDeps({ enqueuedMessages })
    await enqueueMessage(deps, "chat-1", "msg", NO_ATTACHMENTS, {
      provider: "claude",
      model: "claude-opus-4-5",
    })
    expect(enqueuedMessages[0]).toEqual({ chatId: "chat-1", content: "msg" })
  })
})


describe("dequeueAndStartQueuedMessage", () => {
  test("removes the message once the turn reaches its durable commit point", async () => {
    const removedMessages: Array<{ chatId: string; id: string }> = []
    const deps = makeDeps({ removedMessages })
    const msg = makeQueuedMessage({ id: "qm-abc" })
    await dequeueAndStartQueuedMessage(deps, "chat-1", msg)
    expect(removedMessages).toEqual([{ chatId: "chat-1", id: "qm-abc" }])
  })

  test("keeps the message queued when the turn dies before recording", async () => {
    const removedMessages: Array<{ chatId: string; id: string }> = []
    const deps = makeDeps({ removedMessages, turnReachesCommit: false })
    await dequeueAndStartQueuedMessage(deps, "chat-1", makeQueuedMessage({ id: "qm-abc" }))
    expect(removedMessages).toEqual([])
  })

  test("does not re-append a prompt a crashed turn already wrote", async () => {
    const queued = makeQueuedMessage({
      content: "orchestrator wake",
      autoContinue: { scheduleId: "sched-9" },
    })
    const deps = makeDeps({
      chatProvider: "claude",
      transcript: [
        { _id: "e1", createdAt: 1, kind: "context_cleared" },
        {
          _id: "e2",
          createdAt: 2,
          kind: "user_prompt",
          content: "orchestrator wake",
          attachments: [],
          autoContinue: { scheduleId: "sched-9" },
        },
      ] as TranscriptEntry[],
    })
    await dequeueAndStartQueuedMessage(deps, "chat-1", queued, { replay: true })
    expect(deps.startTurnCalled[0]?.appendUserPrompt).toBe(false)
  })

  test("detects an already-appended prompt from the transcript tail, never the whole transcript", async () => {
    const deps = makeDeps({
      chatProvider: "claude",
      transcript: [
        { _id: "e1", createdAt: 1, kind: "context_cleared" },
        { _id: "e2", createdAt: 2, kind: "user_prompt", content: "hello", attachments: [] },
      ] as TranscriptEntry[],
    })
    deps.store.getMessages = () => { throw new Error("must not read the whole transcript") }
    await dequeueAndStartQueuedMessage(deps, "chat-1", makeQueuedMessage({ content: "hello" }), { replay: true })
    expect(deps.startTurnCalled[0]?.appendUserPrompt).toBe(false)
  })

  test("appends the prompt when the trailing entry is not that prompt", async () => {
    const deps = makeDeps({
      chatProvider: "claude",
      transcript: [
        { _id: "e1", createdAt: 1, kind: "context_cleared" },
      ] as TranscriptEntry[],
    })
    await dequeueAndStartQueuedMessage(deps, "chat-1", makeQueuedMessage({ content: "hello" }), { replay: true })
    expect(deps.startTurnCalled[0]?.appendUserPrompt).toBe(true)
  })

  test("keeps the message queued when starting the turn throws", async () => {
    const removedMessages: Array<{ chatId: string; id: string }> = []
    const deps = makeDeps({ removedMessages })
    deps.startTurnForChat = async () => { throw new Error("spawn failed") }
    await expect(
      dequeueAndStartQueuedMessage(deps, "chat-1", makeQueuedMessage({ id: "qm-abc" })),
    ).rejects.toThrow("spawn failed")
    expect(removedMessages).toEqual([])
  })

  test("calls startTurnForChat with resolved provider", async () => {
    const deps = makeDeps({ chatProvider: "claude" })
    const msg = makeQueuedMessage({ content: "user message" })
    await dequeueAndStartQueuedMessage(deps, "chat-1", msg)
    expect(deps.startTurnCalled.length).toBe(1)
    expect(deps.startTurnCalled[0]?.provider).toBe("claude")
    expect(deps.startTurnCalled[0]?.content).toBe("user message")
  })

  test("wraps content in steered format when steered=true", async () => {
    const deps = makeDeps({ chatProvider: "claude" })
    const msg = makeQueuedMessage({ content: "original" })
    await dequeueAndStartQueuedMessage(deps, "chat-1", msg, { steered: true })
    const startedContent = deps.startTurnCalled[0]?.content ?? ""
    expect(startedContent).not.toBe("original")
    expect(startedContent.length).toBeGreaterThan(0)
  })

  test("suppresses user_prompt entry for rate-limit fallback", async () => {
    const deps = makeDeps({ chatProvider: "claude" })
    const msg = makeQueuedMessage({
      content: "continue",
      autoContinue: { scheduleId: "sched-1" },
    })
    await dequeueAndStartQueuedMessage(deps, "chat-1", msg)
    expect(deps.startTurnCalled[0]?.appendUserPrompt).toBe(false)
  })

  test("appends user_prompt for non-rate-limit message", async () => {
    const deps = makeDeps({ chatProvider: "claude" })
    const msg = makeQueuedMessage({ content: "hello" })
    await dequeueAndStartQueuedMessage(deps, "chat-1", msg)
    expect(deps.startTurnCalled[0]?.appendUserPrompt).toBe(true)
  })
})


describe("maybeStartNextQueuedMessage", () => {
  test("returns false and does nothing when a turn is active", async () => {
    const deps = makeDeps({ activeChatIds: ["chat-1"], queuedMessages: [makeQueuedMessage()] })
    const result = await maybeStartNextQueuedMessage(deps, "chat-1")
    expect(result).toBe(false)
    expect(deps.startTurnCalled.length).toBe(0)
  })

  test("returns false when no queued messages", async () => {
    const deps = makeDeps({ queuedMessages: [] })
    const result = await maybeStartNextQueuedMessage(deps, "chat-1")
    expect(result).toBe(false)
  })

  test("returns false while a turn is still booting", async () => {
    const deps = makeDeps({ startingChatIds: ["chat-1"], queuedMessages: [makeQueuedMessage()] })
    const result = await maybeStartNextQueuedMessage(deps, "chat-1")
    expect(result).toBe(false)
    expect(deps.startTurnCalled.length).toBe(0)
  })

  test("dequeues and starts when idle and messages exist", async () => {
    const queuedMessages = [makeQueuedMessage({ content: "queued msg" })]
    const deps = makeDeps({ queuedMessages })
    const result = await maybeStartNextQueuedMessage(deps, "chat-1")
    expect(result).toBe(true)
    expect(deps.startTurnCalled.length).toBe(1)
    expect(deps.startTurnCalled[0]?.content).toBe("queued msg")
  })
})


describe("deliverPrompt", () => {
  function depsThatQueue(opts: DepsOptions) {
    const queuedMessages: QueuedChatMessage[] = []
    const base = makeDeps({ ...opts, queuedMessages })
    const deps: SendCommandDeps & { startTurnCalled: StartTurnForChatArgs[] } = {
      ...base,
      store: {
        ...base.store,
        enqueueMessage: async (_chatId, message) => {
          const queued = makeQueuedMessage({ content: message.content })
          queuedMessages.push(queued)
          return queued
        },
      },
    }
    return { deps, queuedMessages }
  }

  test("queues the prompt and starts its turn when the chat is idle", async () => {
    const { deps } = depsThatQueue({})
    const queued = await deliverPrompt(deps, "chat-1", "wake up", [], { autoContinue: { scheduleId: "s-1" } })
    expect(queued.content).toBe("wake up")
    expect(deps.startTurnCalled).toHaveLength(1)
    expect(deps.startTurnCalled[0]?.content).toBe("wake up")
  })

  test("leaves the prompt queued while the chat is busy", async () => {
    const { deps, queuedMessages } = depsThatQueue({ activeChatIds: ["chat-1"] })
    await deliverPrompt(deps, "chat-1", "wake up", [])
    expect(queuedMessages).toHaveLength(1)
    expect(deps.startTurnCalled).toHaveLength(0)
  })
})


describe("sendCommand", () => {
  let stopLoopCalled: string[]
  let analyticsEvents: string[]
  let deps: SendCommandDeps & { startTurnCalled: StartTurnForChatArgs[] }

  beforeEach(() => {
    stopLoopCalled = []
    analyticsEvents = []
    deps = makeDeps({ stopLoopCalled, analyticsEvents, chatProvider: "claude" })
  })

  test("throws when no chatId and no projectId", async () => {
    await expect(sendCommand(deps, {
      type: "chat.send",
      content: "hello",
      chatId: undefined,
      projectId: undefined,
    } as Parameters<typeof sendCommand>[1])).rejects.toThrow("Missing projectId")
  })

  test("creates a new chat when chatId is absent", async () => {
    const createdChats: string[] = []
    const d = makeDeps({ createdChats, analyticsEvents })
    const result = await sendCommand(d, {
      type: "chat.send",
      content: "hi",
      chatId: undefined,
      projectId: "proj-1",
    } as Parameters<typeof sendCommand>[1])
    expect(createdChats.length).toBe(1)
    expect(result.chatId).toMatch(/^chat-new-/)
  })

  test("calls stopLoop with user_send before processing", async () => {
    await sendCommand(deps, {
      type: "chat.send",
      content: "hi",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])
    expect(stopLoopCalled).toContain("chat-1:user_send")
  })

  test("enqueues message and returns queued:true when turn is active", async () => {
    const d = makeDeps({
      activeChatIds: ["chat-1"],
      chatProvider: "claude",
      analyticsEvents,
    })
    const result = await sendCommand(d, {
      type: "chat.send",
      content: "queued message",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])
    expect(result.queued).toBe(true)
    expect(result.queuedMessageId).toMatch(/^qm-enqueued-/)
  })

  test("enqueues rather than spawning a concurrent turn while one is booting", async () => {
    const d = makeDeps({
      startingChatIds: ["chat-1"],
      chatProvider: "claude",
      analyticsEvents,
    })
    const result = await sendCommand(d, {
      type: "chat.send",
      content: "second message",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])
    expect(result.queued).toBe(true)
    expect(d.startTurnCalled.length).toBe(0)
  })

  describe("origin", () => {
    const ORIGIN: CommandOrigin = { kind: "remote_mcp", clientId: "client-1", clientName: "ChatGPT", via: "oauth", tool: "send_message", callId: "call-1" }

    test("a message sent to an idle chat starts its turn labelled with where it came from", async () => {
      await sendCommand(deps, { type: "chat.send", content: "start now", chatId: "chat-1", origin: ORIGIN })
      expect(deps.startTurnCalled[0]?.origin).toEqual(ORIGIN)
    })

    test("a message sent to a busy chat is queued with its origin, and the origin survives the dequeue", async () => {
      const enqueuedMessages: Array<{ chatId: string; content: string; origin?: CommandOrigin }> = []
      const busy = makeDeps({ activeChatIds: ["chat-1"], chatProvider: "claude", enqueuedMessages })
      await sendCommand(busy, { type: "chat.send", content: "later", chatId: "chat-1", origin: ORIGIN })
      expect(enqueuedMessages[0]?.origin).toEqual(ORIGIN)

      const idle = makeDeps({ chatProvider: "claude" })
      await dequeueAndStartQueuedMessage(idle, "chat-1", makeQueuedMessage({ content: "later", origin: ORIGIN }))
      expect(idle.startTurnCalled[0]?.origin).toEqual(ORIGIN)
    })

    test("the browser's send id reaches the prompt it starts, and a queued message keeps it through the dequeue, so a reload can tell that exact send was recorded", async () => {
      await sendCommand(deps, { type: "chat.send", content: "same words", chatId: "chat-1", clientSendId: "send-a" })
      expect(deps.startTurnCalled[0]?.clientSendId).toBe("send-a")

      const enqueuedMessages: Array<{ chatId: string; content: string; origin?: CommandOrigin; clientSendId?: string }> = []
      const busy = makeDeps({ activeChatIds: ["chat-1"], chatProvider: "claude", enqueuedMessages })
      await sendCommand(busy, { type: "chat.send", content: "same words", chatId: "chat-1", clientSendId: "send-b" })
      expect(enqueuedMessages[0]?.clientSendId).toBe("send-b")

      const idle = makeDeps({ chatProvider: "claude" })
      await dequeueAndStartQueuedMessage(idle, "chat-1", makeQueuedMessage({ content: "same words", clientSendId: "send-b" }))
      expect(idle.startTurnCalled[0]?.clientSendId).toBe("send-b")
    })

    test("a message typed in the app carries no origin", async () => {
      await sendCommand(deps, { type: "chat.send", content: "start now", chatId: "chat-1" })
      expect(deps.startTurnCalled[0]?.origin).toBeUndefined()
    })
  })

  test("starts a turn directly when idle", async () => {
    const result = await sendCommand(deps, {
      type: "chat.send",
      content: "start now",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])
    expect(result.queued).toBeUndefined()
    expect(deps.startTurnCalled.length).toBe(1)
    expect(deps.startTurnCalled[0]?.content).toBe("start now")
  })

  test("re-arms (not clears) background task keep-alive on user send", async () => {
    const session = makeTestSession({
      backgroundTasks: new Map([["task-1", { taskType: null, description: null, startedAt: 0, outputPath: null }]]),
      backgroundTaskDeadlineAt: 9999,
      backgroundTaskWakeCount: 2,
      selfWakeActive: false,
      backgroundTaskWakeSuppressed: false,
    })
    const d = makeDeps({ session })
    const before = Date.now()
    await sendCommand(d, {
      type: "chat.send",
      content: "hi",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])
    expect(session.backgroundTasks.size).toBe(1)
    expect(session.backgroundTaskDeadlineAt).toBeGreaterThanOrEqual(before + 1_800_000)
    expect(session.backgroundTaskWakeCount).toBe(0)
  })

  test("clears backgroundTaskWakeSuppressed so a user re-engage after Stop unlocks self-wakes (issue #819)", async () => {
    const session = makeTestSession({ backgroundTaskWakeSuppressed: true })
    const d = makeDeps({ session })
    await sendCommand(d, {
      type: "chat.send",
      content: "hi",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])
    expect(session.backgroundTaskWakeSuppressed).toBe(false)
  })

  test("queues instead of starting a turn while the CLI still holds an injected peer message", async () => {
    const session = makeTestSession()
    session.injectedPromptIds.add("0b5f4f0e-0000-4000-8000-000000000001")
    const d = makeDeps({ session })
    const result = await sendCommand(d, {
      type: "chat.send",
      content: "while the cli is about to run the peer message",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])
    expect(result.queued).toBe(true)
    expect(d.startTurnCalled).toEqual([])
  })

  test("tracks message_sent analytics", async () => {
    await sendCommand(deps, {
      type: "chat.send",
      content: "track me",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])
    expect(analyticsEvents).toContain("message_sent")
  })
})


describe("builtin /clear", () => {
  test("on an idle chat clears context and starts no turn", async () => {
    const clearedChatIds: string[] = []
    const deps = makeDeps({ chatProvider: "claude", clearedChatIds })

    const result = await sendCommand(deps, {
      type: "chat.send",
      content: "/clear",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(clearedChatIds).toEqual(["chat-1"])
    expect(deps.startTurnCalled).toEqual([])
    expect(result).toEqual({ chatId: "chat-1" })
  })

  test("while a turn is running it queues like any other message", async () => {
    const clearedChatIds: string[] = []
    const enqueuedMessages: Array<{ chatId: string; content: string }> = []
    const deps = makeDeps({
      chatProvider: "claude",
      activeChatIds: ["chat-1"],
      clearedChatIds,
      enqueuedMessages,
    })

    const result = await sendCommand(deps, {
      type: "chat.send",
      content: "/clear",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(enqueuedMessages).toEqual([{ chatId: "chat-1", content: "/clear" }])
    expect(clearedChatIds).toEqual([])
    expect(result.queued).toBe(true)
  })

  test("a queued /clear executes on drain without starting a turn", async () => {
    const clearedChatIds: string[] = []
    const removedMessages: Array<{ chatId: string; id: string }> = []
    const deps = makeDeps({ chatProvider: "claude", clearedChatIds, removedMessages })

    await dequeueAndStartQueuedMessage(deps, "chat-1", makeQueuedMessage({ content: "/clear" }))

    expect(removedMessages).toEqual([{ chatId: "chat-1", id: "qm-1" }])
    expect(clearedChatIds).toEqual(["chat-1"])
    expect(deps.startTurnCalled).toEqual([])
  })

  test("a queued /clear then drains the next queued message", async () => {
    const clearedChatIds: string[] = []
    const nextMessage = makeQueuedMessage({ id: "qm-2", content: "real work" })
    const deps = makeDeps({
      chatProvider: "claude",
      clearedChatIds,
      queuedMessages: [nextMessage],
    })

    await dequeueAndStartQueuedMessage(deps, "chat-1", makeQueuedMessage({ content: "/clear" }))

    expect(clearedChatIds).toEqual(["chat-1"])
    expect(deps.startTurnCalled).toHaveLength(1)
    expect(deps.startTurnCalled[0].content).toBe("real work")
  })

  test("a steered /clear falls through as ordinary text", async () => {
    const clearedChatIds: string[] = []
    const deps = makeDeps({ chatProvider: "claude", clearedChatIds })

    await dequeueAndStartQueuedMessage(
      deps,
      "chat-1",
      makeQueuedMessage({ content: "/clear" }),
      { steered: true },
    )

    expect(clearedChatIds).toEqual([])
    expect(deps.startTurnCalled).toHaveLength(1)
  })
})

describe("builtin /cron", () => {
  test("on an idle chat dispatches to runCronCommand and starts no turn", async () => {
    const cronCalls: Array<{ chatId: string; ok: boolean }> = []
    const deps = makeDeps({ chatProvider: "claude", cronCalls })

    const result = await sendCommand(deps, {
      type: "chat.send",
      content: "/cron check ci inline every 5m",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(cronCalls).toEqual([{ chatId: "chat-1", ok: true }])
    expect(deps.startTurnCalled).toEqual([])
    expect(result).toEqual({ chatId: "chat-1" })
  })

  test("an INVALID /cron line still dispatches (never reaches the model as a prompt)", async () => {
    const cronCalls: Array<{ chatId: string; ok: boolean }> = []
    const deps = makeDeps({ chatProvider: "claude", cronCalls })

    await sendCommand(deps, {
      type: "chat.send",
      content: "/cron total nonsense",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(cronCalls).toEqual([{ chatId: "chat-1", ok: false }])
    expect(deps.startTurnCalled).toEqual([])
  })

  test("while a turn is running it queues like any other message", async () => {
    const cronCalls: Array<{ chatId: string; ok: boolean }> = []
    const enqueuedMessages: Array<{ chatId: string; content: string }> = []
    const deps = makeDeps({
      chatProvider: "claude",
      activeChatIds: ["chat-1"],
      cronCalls,
      enqueuedMessages,
    })

    const result = await sendCommand(deps, {
      type: "chat.send",
      content: "/cron list",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(enqueuedMessages).toEqual([{ chatId: "chat-1", content: "/cron list" }])
    expect(cronCalls).toEqual([])
    expect(result.queued).toBe(true)
  })

  test("a queued /cron releases its queued message on commit", async () => {
    const cronCalls: Array<{ chatId: string; ok: boolean }> = []
    const removedMessages: Array<{ chatId: string; id: string }> = []
    const deps = makeDeps({ chatProvider: "claude", cronCalls, removedMessages })

    await dequeueAndStartQueuedMessage(deps, "chat-1", makeQueuedMessage({ content: "/cron list" }))

    expect(removedMessages).toEqual([{ chatId: "chat-1", id: "qm-1" }])
    expect(cronCalls).toEqual([{ chatId: "chat-1", ok: true }])
    expect(deps.startTurnCalled).toEqual([])
  })
})

describe("builtin /compact", () => {
  test("on claude passes the CLI command through verbatim", async () => {
    const deps = makeDeps({ chatProvider: "claude" })

    await sendCommand(deps, {
      type: "chat.send",
      content: "/compact focus on auth",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(deps.startTurnCalled).toHaveLength(1)
    expect(deps.startTurnCalled[0].content).toBe("/compact focus on auth")
    expect(deps.startTurnCalled[0].appendUserPrompt).toBe(false)
    expect(deps.startTurnCalled[0].compactionTurn).toBe("user")
  })

  test("with no instructions sends the bare command", async () => {
    const deps = makeDeps({ chatProvider: "claude" })

    await sendCommand(deps, {
      type: "chat.send",
      content: "/compact",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(deps.startTurnCalled[0].content).toBe("/compact")
  })

  test("on openrouter takes the same CLI passthrough", async () => {
    const deps = makeDeps({ chatProvider: "openrouter" })

    await sendCommand(deps, {
      type: "chat.send",
      content: "/compact",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(deps.startTurnCalled[0].content).toBe("/compact")
    expect(deps.startTurnCalled[0].compactionTurn).toBe("user")
  })

  test("on antigravity passes the agent's native command through", async () => {
    const deps = makeDeps({ chatProvider: "antigravity" })

    await sendCommand(deps, {
      type: "chat.send",
      content: "/compact",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(deps.startTurnCalled[0].content).toBe("/compact")
    expect(deps.startTurnCalled[0].compactionTurn).toBe("user")
  })

  test("on codex starts a Kanna summarize turn", async () => {
    const deps = makeDeps({ chatProvider: "codex" })

    await sendCommand(deps, {
      type: "chat.send",
      content: "/compact focus on auth",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(deps.startTurnCalled).toHaveLength(1)
    expect(deps.startTurnCalled[0].content).toBe(buildCodexCompactPrompt("focus on auth"))
    expect(deps.startTurnCalled[0].appendUserPrompt).toBe(false)
    expect(deps.startTurnCalled[0].planMode).toBe(false)
    expect(deps.startTurnCalled[0].compactionTurn).toBe("codex_summary")
  })
})

describe("non-builtin slash commands", () => {
  test("an unknown slash command is still sent as ordinary prompt text", async () => {
    const clearedChatIds: string[] = []
    const deps = makeDeps({ chatProvider: "claude", clearedChatIds })

    await sendCommand(deps, {
      type: "chat.send",
      content: "/deploy staging",
      chatId: "chat-1",
    } as Parameters<typeof sendCommand>[1])

    expect(clearedChatIds).toEqual([])
    expect(deps.startTurnCalled).toHaveLength(1)
    expect(deps.startTurnCalled[0].content).toBe("/deploy staging")
    expect(deps.startTurnCalled[0].appendUserPrompt).toBe(true)
  })
})


const LOCAL = {
  "kanna-test": { prompt: "Run the gates.", kind: "skill" as const },
  review: { prompt: "Review the diff.", kind: "command" as const },
}

describe("sendCommand — local slash commands", () => {
  test("codex runs the skill's instructions, not the line the user typed", async () => {
    const deps = makeDeps({ chatProvider: "codex", localCommands: LOCAL })
    await sendCommand(deps, {
      type: "chat.send",
      chatId: "chat-1",
      content: "/kanna-test src",
      provider: "codex",
    } as never)

    expect(deps.startTurnCalled).toHaveLength(1)
    expect(deps.startTurnCalled[0]!.promptOverride).toBe("Run the gates.")
  })

  test("the transcript keeps the typed line and records what expanded", async () => {
    const deps = makeDeps({ chatProvider: "codex", localCommands: LOCAL })
    await sendCommand(deps, {
      type: "chat.send",
      chatId: "chat-1",
      content: "/kanna-test src",
      provider: "codex",
    } as never)

    const args = deps.startTurnCalled[0]!
    expect(args.content).toBe("/kanna-test src")
    expect(args.appendUserPrompt).toBe(true)
    expect(args.expandedCommand).toEqual({ name: "kanna-test", kind: "skill" })
  })

  test("claude is left alone — its own CLI expands the command", async () => {
    const expandCalls: Array<{ chatId: string; content: string }> = []
    const deps = makeDeps({ chatProvider: "claude", localCommands: LOCAL, expandCalls })
    await sendCommand(deps, {
      type: "chat.send",
      chatId: "chat-1",
      content: "/kanna-test src",
      provider: "claude",
    } as never)

    expect(expandCalls).toHaveLength(0)
    expect(deps.startTurnCalled[0]!.promptOverride).toBeUndefined()
    expect(deps.startTurnCalled[0]!.content).toBe("/kanna-test src")
  })

  test("a claude chat still expands an MCP skill, since its CLI has never heard of /server:name", async () => {
    const deps = makeDeps({ chatProvider: "claude", mcpCommands: { "acme:billing": "Call read_skill for acme." } })
    await sendCommand(deps, {
      type: "chat.send",
      chatId: "chat-1",
      content: "/acme:billing refund 12",
      provider: "claude",
    } as never)

    const args = deps.startTurnCalled[0]!
    expect(args.promptOverride).toBe("Call read_skill for acme.")
    expect(args.content).toBe("/acme:billing refund 12")
    expect(args.expandedCommand).toEqual({ name: "acme:billing", kind: "skill" })
  })

  test("openrouter is left alone too — same SDK, same catalog", async () => {
    const expandCalls: Array<{ chatId: string; content: string }> = []
    const deps = makeDeps({ chatProvider: "openrouter", localCommands: LOCAL, expandCalls })
    await sendCommand(deps, {
      type: "chat.send",
      chatId: "chat-1",
      content: "/review",
      provider: "openrouter",
    } as never)

    expect(expandCalls).toHaveLength(0)
    expect(deps.startTurnCalled[0]!.promptOverride).toBeUndefined()
  })

  test("a name the catalog does not know is sent verbatim", async () => {
    const deps = makeDeps({ chatProvider: "codex", localCommands: LOCAL })
    await sendCommand(deps, {
      type: "chat.send",
      chatId: "chat-1",
      content: "/nope arg",
      provider: "codex",
    } as never)

    expect(deps.startTurnCalled[0]!.promptOverride).toBeUndefined()
    expect(deps.startTurnCalled[0]!.content).toBe("/nope arg")
  })

  test("a builtin still wins over a catalog entry of the same name", async () => {
    const clearedChatIds: string[] = []
    const deps = makeDeps({
      chatProvider: "codex",
      clearedChatIds,
      localCommands: { clear: { prompt: "not this", kind: "command" } },
    })
    await sendCommand(deps, {
      type: "chat.send",
      chatId: "chat-1",
      content: "/clear",
      provider: "codex",
    } as never)

    expect(clearedChatIds).toEqual(["chat-1"])
    expect(deps.startTurnCalled).toHaveLength(0)
  })

  test("a slash command typed while the chat is busy queues instead of expanding", async () => {
    const enqueuedMessages: Array<{ chatId: string; content: string }> = []
    const deps = makeDeps({
      chatProvider: "codex",
      activeChatIds: ["chat-1"],
      enqueuedMessages,
      localCommands: LOCAL,
    })
    const result = await sendCommand(deps, {
      type: "chat.send",
      chatId: "chat-1",
      content: "/kanna-test",
      provider: "codex",
    } as never)

    expect(result.queued).toBe(true)
    expect(enqueuedMessages).toEqual([{ chatId: "chat-1", content: "/kanna-test" }])
    expect(deps.startTurnCalled).toHaveLength(0)
  })
})

describe("dequeueAndStartQueuedMessage — local slash commands", () => {
  test("a queued slash command expands when it drains", async () => {
    const deps = makeDeps({ chatProvider: "codex", localCommands: LOCAL })
    await dequeueAndStartQueuedMessage(
      deps,
      "chat-1",
      makeQueuedMessage({ content: "/review", provider: "codex" }),
    )
    expect(deps.startTurnCalled[0]!.promptOverride).toBe("Review the diff.")
  })

  test("a steered slash command falls through as text", async () => {
    const expandCalls: Array<{ chatId: string; content: string }> = []
    const deps = makeDeps({ chatProvider: "codex", localCommands: LOCAL, expandCalls })
    await dequeueAndStartQueuedMessage(
      deps,
      "chat-1",
      makeQueuedMessage({ content: "/review", provider: "codex" }),
      { steered: true },
    )
    expect(expandCalls).toHaveLength(0)
    expect(deps.startTurnCalled[0]!.promptOverride).toBeUndefined()
  })
})

describe("model resolution for server-originated turns", () => {
  const CLAUDE_DEFAULTS: ChatProviderPreferences = {
    claude: { model: "claude-opus-5", modelOptions: { reasoningEffort: "high", contextWindow: "1m" }, planMode: false },
    codex: { model: "gpt-5.5", modelOptions: { reasoningEffort: "high", fastMode: false }, planMode: false },
    antigravity: { model: "gemini-4-carbon", modelOptions: { reasoningEffort: "medium" }, planMode: false },
    openrouter: { model: "moonshotai/kimi-k2.5", modelOptions: {}, planMode: false },
    custom: { model: "", modelOptions: {}, planMode: false },
  }

  test("a cron turn runs the chat's model instead of the catalog default", async () => {
    const deps = makeDeps({
      chatProvider: "claude",
      chatModel: "claude-opus-4-8",
      chatModelOptions: { claude: { reasoningEffort: "high", contextWindow: "1m" } },
    })
    await dequeueAndStartQueuedMessage(
      deps,
      "chat-1",
      makeQueuedMessage({ cronRun: { jobId: "j", runId: "r", originChatId: "chat-1" } }),
    )
    expect(deps.startTurnCalled[0]!.model).toBe("claude-opus-4-8[1m]")
  })

  test("a cron turn falls back to the configured provider default when the chat has no model", async () => {
    const deps = makeDeps({ chatProvider: "claude", providerDefaults: CLAUDE_DEFAULTS })
    await dequeueAndStartQueuedMessage(
      deps,
      "chat-1",
      makeQueuedMessage({ cronRun: { jobId: "j", runId: "r", originChatId: "chat-1" } }),
    )
    expect(deps.startTurnCalled[0]!.model).toBe("claude-opus-5[1m]")
  })

  test("a cron turn in a project with default models starts on the project's model and effort, ahead of the global default", async () => {
    const projectHarness = { ...FULL_ACCESS_HARNESS, defaults: { claude: { model: "claude-sonnet-5-5", effort: "low" } } }
    const deps = makeDeps({ chatProvider: "claude", providerDefaults: CLAUDE_DEFAULTS, projectHarness })
    await dequeueAndStartQueuedMessage(
      deps,
      "chat-1",
      makeQueuedMessage({ cronRun: { jobId: "j", runId: "r", originChatId: "chat-1" } }),
    )
    expect(deps.startTurnCalled[0]!.model).toBe("claude-sonnet-5-5")
    expect(deps.startTurnCalled[0]!.effort).toBe("low")
  })

  test("the chat's own model still wins over the project's default", async () => {
    const projectHarness = { ...FULL_ACCESS_HARNESS, defaults: { claude: { model: "claude-sonnet-5-5" } } }
    const deps = makeDeps({
      chatProvider: "claude",
      chatModel: "claude-opus-4-8",
      chatModelOptions: { claude: { reasoningEffort: "high", contextWindow: "1m" } },
      projectHarness,
    })
    await dequeueAndStartQueuedMessage(deps, "chat-1", makeQueuedMessage({}))
    expect(deps.startTurnCalled[0]!.model).toBe("claude-opus-4-8[1m]")
  })

  test("an explicit model on the queued message still wins over the chat's model", async () => {
    const deps = makeDeps({
      chatProvider: "claude",
      chatModel: "claude-opus-4-8",
      chatModelOptions: { claude: { reasoningEffort: "high", contextWindow: "1m" } },
      providerDefaults: CLAUDE_DEFAULTS,
    })
    await dequeueAndStartQueuedMessage(
      deps,
      "chat-1",
      makeQueuedMessage({ model: "claude-haiku-4-5-20251001" }),
    )
    expect(deps.startTurnCalled[0]!.model).toBe("claude-haiku-4-5-20251001")
  })

  test("a send records its model on the chat so later server-originated turns can find it", async () => {
    const setChatModelCalls: Array<{ chatId: string; model: string; modelOptions?: ModelOptions }> = []
    const deps = makeDeps({ chatProvider: "claude", setChatModelCalls })
    await sendCommand(deps, {
      type: "chat.send",
      chatId: "chat-1",
      content: "hi",
      model: "claude-opus-4-8",
      modelOptions: { claude: { reasoningEffort: "high", contextWindow: "1m" } },
    })
    expect(setChatModelCalls).toEqual([{
      chatId: "chat-1",
      model: "claude-opus-4-8",
      modelOptions: { claude: { reasoningEffort: "high", contextWindow: "1m" } },
    }])
  })

  test("a server-originated turn does not overwrite the chat's recorded model", async () => {
    const setChatModelCalls: Array<{ chatId: string; model: string; modelOptions?: ModelOptions }> = []
    const deps = makeDeps({ chatProvider: "claude", chatModel: "claude-opus-4-8", setChatModelCalls })
    await dequeueAndStartQueuedMessage(
      deps,
      "chat-1",
      makeQueuedMessage({ autoContinue: { scheduleId: "s-1" } }),
    )
    expect(setChatModelCalls).toEqual([])
  })
})


describe("a chat reply to a parked AskUserQuestion", () => {
  const QUESTION = "Which database should we use?"
  const UNANSWERED_CAPABILITY = "ask_user_question_unanswered_v1"
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

  function activeTurnFor(session: ClaudeSessionState): ActiveTurn {
    return {
      chatId: "chat-1",
      provider: "claude",
      turn: STUB_HANDLE,
      startedAt: 0,
      sessionId: session.id,
      model: session.model,
      planMode: false,
      status: "waiting_for_user",
      postToolFollowUp: null,
      hasFinalResult: false,
      cancelRequested: false,
      cancelRecorded: false,
      waitStartedAt: 0,
      userMessageId: null,
    }
  }

  function world(options: { capabilities?: string[]; toolKind?: "ask_user_question" | "exit_plan_mode"; injectAccepts?: boolean } = {}) {
    const injected: Array<{ promptId: string; content: string }> = []
    const session = makeTestSession({
      session: {
        ...STUB_HANDLE,
        injectPrompt: (promptId: string, content: string) => {
          injected.push({ promptId, content })
          return options.injectAccepts ?? true
        },
      },
    })
    session.noteCliCapabilities(options.capabilities ?? [UNANSWERED_CAPABILITY])
    const pendingTools = new PendingToolSlots()
    const resolved: JsonValue[] = []
    const toolKind = options.toolKind ?? "ask_user_question"
    pendingTools.park("chat-1", {
      toolUseId: "toolu_q",
      provider: "claude",
      tool: toolKind === "ask_user_question"
        ? {
            kind: "tool",
            toolKind,
            toolName: "AskUserQuestion",
            toolId: "toolu_q",
            input: { questions: [{ question: QUESTION, options: [], multiSelect: false }] },
          }
        : {
            kind: "tool",
            toolKind,
            toolName: "ExitPlanMode",
            toolId: "toolu_q",
            input: { plan: "the plan" },
          },
      parkedAt: 0,
      resolve: (result) => { resolved.push(result) },
    })
    const enqueuedMessages: Array<{ chatId: string; content: string }> = []
    const appendedMessages: TranscriptEntry[] = []
    const deps = makeDeps({
      chatProvider: "claude",
      session,
      pendingTools,
      activeTurns: new Map([["chat-1", activeTurnFor(session)]]),
      enqueuedMessages,
      appendedMessages,
    })
    return { deps, pendingTools, resolved, injected, enqueuedMessages, appendedMessages }
  }

  test("answers the question as replied_in_chat and delivers the message into the live turn", async () => {
    const w = world()

    const result = await sendCommand(w.deps, { type: "chat.send", chatId: "chat-1", content: "Use Postgres" })

    expect(result).toEqual({ chatId: "chat-1" })
    expect(w.enqueuedMessages).toEqual([])
    expect(w.injected).toHaveLength(1)
    expect(w.injected[0]?.content).toBe("Use Postgres")
    expect(w.injected[0]?.promptId).toMatch(UUID)
    expect(w.pendingTools.has("chat-1")).toBe(false)
    expect(w.resolved).toHaveLength(1)
    expect(w.resolved[0]).toMatchObject({
      annotations: { [QUESTION]: { unanswered: "replied_in_chat" } },
    })
    expect(w.resolved[0]).toHaveProperty(["answers", QUESTION, 0], expect.stringMatching(/\S/))
    expect(w.appendedMessages.map((entry) => entry.kind)).toEqual(["tool_result", "user_prompt"])
    expect(w.appendedMessages[1]).toMatchObject({ kind: "user_prompt", content: "Use Postgres" })
  })

  test("queues the message and leaves the question parked when the session lacks the capability", async () => {
    const w = world({ capabilities: [] })

    const result = await sendCommand(w.deps, { type: "chat.send", chatId: "chat-1", content: "Use Postgres" })

    expect(result).toMatchObject({ chatId: "chat-1", queued: true })
    expect(w.enqueuedMessages.map((message) => message.content)).toEqual(["Use Postgres"])
    expect(w.injected).toEqual([])
    expect(w.pendingTools.has("chat-1")).toBe(true)
    expect(w.resolved).toEqual([])
  })

  test("queues the message and leaves a parked plan approval untouched", async () => {
    const w = world({ toolKind: "exit_plan_mode" })

    const result = await sendCommand(w.deps, { type: "chat.send", chatId: "chat-1", content: "Looks good" })

    expect(result).toMatchObject({ chatId: "chat-1", queued: true })
    expect(w.enqueuedMessages.map((message) => message.content)).toEqual(["Looks good"])
    expect(w.injected).toEqual([])
    expect(w.pendingTools.has("chat-1")).toBe(true)
    expect(w.resolved).toEqual([])
  })

  test("queues the message and leaves the question parked when the session refuses the injection", async () => {
    const w = world({ injectAccepts: false })

    const result = await sendCommand(w.deps, { type: "chat.send", chatId: "chat-1", content: "Use Postgres" })

    expect(result).toMatchObject({ chatId: "chat-1", queued: true })
    expect(w.enqueuedMessages.map((message) => message.content)).toEqual(["Use Postgres"])
    expect(w.pendingTools.has("chat-1")).toBe(true)
    expect(w.resolved).toEqual([])
    expect(w.appendedMessages).toEqual([])
  })

  test("queues a slash command instead of answering the question with it", async () => {
    const w = world()

    const result = await sendCommand(w.deps, { type: "chat.send", chatId: "chat-1", content: "/compact" })

    expect(result).toMatchObject({ chatId: "chat-1", queued: true })
    expect(w.injected).toEqual([])
    expect(w.pendingTools.has("chat-1")).toBe(true)
  })
})
