import { describe, test, expect, vi } from "vite-plus/test"
import { startTurnForChat, type StartClaudeTurnArgs, type StartTurnDeps, type StartTurnForChatArgs } from "#server/claude-turn-starter.ts"
import { OAuthPoolUnavailableError } from "#server/oauth-errors.ts"
import { ClaudeSessionState, type ActiveTurn, type StartingTurn } from "#server/claude-session-state.ts"
import { PendingToolSlots } from "#server/pending-tool-slot.ts"
import type { ClaudeSessionHandle, HarnessTurn } from "#server/harness-types.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import { WORKSPACE_HARNESS, type HarnessProfile } from "#shared/harness-profile.ts"
import type { ProjectRecord } from "#server/events.ts"
import { CodexAppServerManager, type StartCodexSessionArgs } from "#server/codex-app-server.ts"
import { renderGenUIPromptSection } from "#shared/genui/index.ts"
import { CODEX_PLAN_PROGRESS_SECTION } from "#shared/kanna-system-prompt.ts"
import type { BeaconConfig } from "#shared/beacon-config.ts"
import { DEFAULT_BEACON_SCOPE } from "#shared/beacon-scope.ts"
import { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import { FakeAcpAgent } from "#server/test-helpers/fake-acp-process.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"


function makeSdkSession(handle: Partial<ClaudeSessionHandle>): ClaudeSessionState {
  return new ClaudeSessionState({
    id: "sess-1",
    chatId: "chat-1",
    session: {
      provider: "claude",
      stream: (async function* () {})(),
      interrupt: async () => {},
      close: () => {},
      closed: Promise.resolve(),
      sendPrompt: async () => {},
      setModel: async () => {},
      setPermissionMode: async () => {},
      ...handle,
    },
    localPath: "/tmp/project",
    additionalDirectories: [],
    model: "claude-opus-4-5",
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
    lastUsedAt: Date.now(),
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
  })
}

function makeFakeTurn(): HarnessTurn {
  return {
    provider: "codex",
    stream: { async *[Symbol.asyncIterator]() {} },
    interrupt: async () => {},
    close: () => {},
  }
}

function makeFakeChatRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "chat-1",
    projectId: "proj-1",
    provider: "codex" as const,
    title: "New Chat",
    sessionTokensByProvider: {},
    pendingForkSessionToken: null,
    ...overrides,
  }
}

function makeFakeProjectRecord() {
  return {
    id: "proj-1",
    localPath: "/tmp/project",
    title: "Test Project",
  }
}

function makeDeps(
  overrides: Partial<StartTurnDeps> = {},
  fixture: { chat?: ReturnType<typeof makeFakeChatRecord>; entries?: readonly TranscriptEntry[] } = {},
): StartTurnDeps {
  const activeTurns = new Map<string, ActiveTurn>()
  const startingTurns = new Map<string, StartingTurn>()
  const claudeSessions = new Map<string, ClaudeSessionState>()
  const drainingStreams = new Map<string, { turn: HarnessTurn }>()
  const mentionedSubagentIdsByChat = new Map<string, string[]>()

  const chat = fixture.chat ?? makeFakeChatRecord()
  const project = makeFakeProjectRecord()

  const fakeTurn = makeFakeTurn()

  const deps: StartTurnDeps = {
    activeTurns,
    startingTurns,
    claudeSessions,
    drainingStreams,
    mentionedSubagentIdsByChat,

    store: {
      requireChat: vi.fn(() => chat),
      getMessages: vi.fn(() => []),
      getRecentRawEntries: vi.fn(() => fixture.entries ?? []),
      getProject: vi.fn(() => project),
      appendMessage: vi.fn(async () => {}),
      setChatProvider: vi.fn(async () => {}),
      setPlanMode: vi.fn(async () => {}),
      renameChat: vi.fn(async () => {}),
      recordTurnStarted: vi.fn(async () => {}),
      recordTurnFailed: vi.fn(async () => {}),
      setPendingForkSessionToken: vi.fn(async () => {}),
    } as unknown as StartTurnDeps["store"],

    codexManager: {
      startSession: vi.fn(async () => null),
      startTurn: vi.fn(async () => fakeTurn),
    } as unknown as StartTurnDeps["codexManager"],

    antigravityManager: new AntigravityAcpManager(),

    subagentOrchestrator: {
      clearChatCancellation: vi.fn(() => {}),
    },

    clearDrainingStream: vi.fn(() => {}),
    emitStateChange: vi.fn(() => {}),
    getSubagents: vi.fn(() => []),
    getBeacons: () => [],
    isBeaconOnline: () => false,
    getAppSettingsSnapshot: vi.fn(() => ({ globalPromptAppend: undefined })),
    listSkills: vi.fn(() => []),
    generateTitleInBackground: vi.fn(async () => {}),
    pendingTools: new PendingToolSlots(),
    startClaudeTurn: vi.fn(async () => fakeTurn),
    findLastUserMessageId: vi.fn(() => null),
    runTurn: vi.fn(() => {}),

    ...overrides,
  }

  return deps
}

function makeArgs(overrides: Partial<StartTurnForChatArgs> = {}): StartTurnForChatArgs {
  return {
    chatId: "chat-1",
    provider: "codex",
    content: "hello world",
    attachments: [],
    model: "gpt-4o",
    planMode: false,
    appendUserPrompt: true,
    ...overrides,
  }
}


const projectWith = (harness?: HarnessProfile): ProjectRecord => ({
  id: "proj-1",
  localPath: "/tmp/project",
  title: "Test Project",
  createdAt: 0,
  updatedAt: 0,
  ...(harness ? { harness } : {}),
})

function depsIn(project: ProjectRecord, extra: Partial<StartTurnDeps> = {}) {
  const deps = makeDeps(extra)
  Object.assign(deps.store, { getProject: () => project })
  return deps
}

async function startedClaude(project: ProjectRecord) {
  const started: StartClaudeTurnArgs[] = []
  const deps = depsIn(project, {
    startClaudeTurn: async (args) => {
      started.push(args)
      deps.claudeSessions.set("chat-1", makeSdkSession({}))
      return makeFakeTurn()
    },
  })
  await startTurnForChat(deps, makeArgs({ provider: "claude", model: "claude-opus-4-5" }))
  return started[0]
}

describe("startTurnForChat", () => {
  test("1. closes a draining stream before starting a new turn", async () => {
    const deps = makeDeps()
    const closeFn = vi.fn(() => {})
    deps.drainingStreams.set("chat-1", { turn: { ...makeFakeTurn(), close: closeFn } })

    await startTurnForChat(deps, makeArgs())

    expect(closeFn).toHaveBeenCalledTimes(1)
    expect(deps.clearDrainingStream as ReturnType<typeof vi.fn>).toHaveBeenCalledWith("chat-1")
  })

  test("2. throws when chat is already running (activeTurns has the chatId)", async () => {
    const deps = makeDeps()
    deps.activeTurns.set("chat-1", {} as ActiveTurn)

    await expect(startTurnForChat(deps, makeArgs())).rejects.toThrow("Chat is already running")
  })

  test("3. clears cancellation on subagentOrchestrator at the start", async () => {
    const deps = makeDeps()
    await startTurnForChat(deps, makeArgs())
    expect((deps.subagentOrchestrator.clearChatCancellation as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith("chat-1")
  })

  test("4. appends user_prompt entry when appendUserPrompt is true", async () => {
    const deps = makeDeps()
    await startTurnForChat(deps, makeArgs({ appendUserPrompt: true }))
    expect(deps.store.appendMessage as ReturnType<typeof vi.fn>).toHaveBeenCalled()
  })

  test("a prompt started on behalf of an MCP client is stored with that origin", async () => {
    const deps = makeDeps()
    const origin = { kind: "remote_mcp", clientId: "client-1", via: "oauth", tool: "send_message", callId: "call-1" } as const

    await startTurnForChat(deps, makeArgs({ origin }))

    const stored = (deps.store.appendMessage as ReturnType<typeof vi.fn>).mock.calls
      .map((call: unknown[]) => call[1] as { kind?: string; origin?: unknown })
      .find((entry) => entry.kind === "user_prompt")
    expect(stored?.origin).toEqual(origin)
  })

  test("a prompt typed in the app is stored without an origin", async () => {
    const deps = makeDeps()

    await startTurnForChat(deps, makeArgs())

    const stored = (deps.store.appendMessage as ReturnType<typeof vi.fn>).mock.calls
      .map((call: unknown[]) => call[1] as { kind?: string; origin?: unknown })
      .find((entry) => entry.kind === "user_prompt")
    expect(stored && "origin" in stored).toBe(false)
  })

  test("5. does NOT append user_prompt entry when appendUserPrompt is false", async () => {
    const deps = makeDeps()
    await startTurnForChat(deps, makeArgs({ appendUserPrompt: false }))
    const appendCalls = (deps.store.appendMessage as ReturnType<typeof vi.fn>).mock.calls
    const userPromptCalls = appendCalls.filter(
      (call: unknown[]) => (call[1] as { kind?: string })?.kind === "user_prompt"
    )
    expect(userPromptCalls).toHaveLength(0)
  })

  test("6. calls recordTurnStarted with correct fields", async () => {
    const deps = makeDeps()
    await startTurnForChat(deps, makeArgs({ provider: "codex", model: "gpt-4o", planMode: true }))
    expect(deps.store.recordTurnStarted as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(
      "chat-1",
      expect.objectContaining({ provider: "codex", model: "gpt-4o", planMode: true })
    )
  })

  test("7. swallows OAuthPoolUnavailableError and persists a result error entry", async () => {
    const oauthError = new OAuthPoolUnavailableError("pool is full")
    const deps = makeDeps({
      startClaudeTurn: vi.fn(async () => { throw oauthError }),
    })
    const args = makeArgs({ provider: "claude", model: "claude-opus-4-5" })

    await expect(startTurnForChat(deps, args)).resolves.toBeUndefined()

    const appendCalls = (deps.store.appendMessage as ReturnType<typeof vi.fn>).mock.calls
    const resultEntries = appendCalls.filter(
      (call: unknown[]) => {
        const entry = call[1] as { kind?: string; isError?: boolean }
        return entry?.kind === "result" && entry?.isError === true
      }
    )
    expect(resultEntries.length).toBeGreaterThan(0)
  })

  test("8. rethrows non-OAuth errors after cleanup (recordTurnFailed, emitStateChange)", async () => {
    const boom = new Error("unexpected failure")
    const deps = makeDeps({
      startClaudeTurn: vi.fn(async () => { throw boom }),
    })
    const args = makeArgs({ provider: "claude", model: "claude-opus-4-5" })

    await expect(startTurnForChat(deps, args)).rejects.toThrow("unexpected failure")

    expect(deps.store.recordTurnFailed as ReturnType<typeof vi.fn>).toHaveBeenCalledWith("chat-1", "unexpected failure")
    expect(deps.emitStateChange as ReturnType<typeof vi.fn>).toHaveBeenCalledWith("chat-1", { immediate: true })
  })

  test("9. routes to codexManager.startTurn for non-claude providers", async () => {
    const deps = makeDeps()
    await startTurnForChat(deps, makeArgs({ provider: "codex", model: "gpt-4o" }))
    expect(deps.codexManager.startTurn as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1)
    expect(deps.startClaudeTurn as ReturnType<typeof vi.fn>).not.toHaveBeenCalled()
  })

  test("a Claude chat in a project with no profile starts with no boundary, as before", async () => {
    expect((await startedClaude(projectWith()))?.boundary).toBeUndefined()
  })

  test("a Claude chat in a new project starts inside the project's workspace boundary", async () => {
    const started = await startedClaude(projectWith(WORKSPACE_HARNESS))

    expect(started?.boundary?.kind).toBe("workspace")
    expect(started?.boundary?.writeRoots).toContain("/tmp/project")
    expect(started?.instructions?.harness?.boundary).toBe("workspace")
  })

  test("a Codex chat in a new project starts its session inside the workspace boundary, and with none otherwise", async () => {
    const sessions: StartCodexSessionArgs[] = []
    class RecordingCodex extends CodexAppServerManager {
      override async startSession(args: StartCodexSessionArgs) {
        sessions.push(args)
        return undefined
      }
      override async startTurn() {
        return makeFakeTurn()
      }
    }
    const codexManager = new RecordingCodex()

    await startTurnForChat(depsIn(projectWith(WORKSPACE_HARNESS), { codexManager }), makeArgs())
    await startTurnForChat(depsIn(projectWith(), { codexManager }), makeArgs())

    expect(sessions[0]?.boundary?.writeRoots).toContain("/tmp/project")
    expect(sessions[1]?.boundary).toBeUndefined()
  })

  test("an Antigravity chat in a workspace project is refused and the turn is recorded as failed, with a message saying why", async () => {
    const failures: string[] = []
    const deps = depsIn(projectWith(WORKSPACE_HARNESS))
    Object.assign(deps.store, { recordTurnFailed: async (_chatId: string, message: string) => { failures.push(message) } })

    await expect(startTurnForChat(deps, makeArgs({ provider: "antigravity", model: "gemini-4-carbon" }))).rejects.toThrow("Antigravity")

    expect(failures).toHaveLength(1)
    expect(failures[0]).toContain("Harness boundary")
  })

  test("names a chat whose only prior entry is a webhook delivery card", async () => {
    const deliveryCard: TranscriptEntry = {
      _id: "entry-1",
      createdAt: 1,
      kind: "webhook_delivery",
      hookId: "hook-1",
      hookName: "Issue assigned",
      mode: "spawn",
      deliveryId: "delivery-1",
    }
    const deps = makeDeps()
    const freshChat = deps.store.requireChat("chat-1")
    deps.store.requireChat = () => ({ ...freshChat, hasMessages: true })
    deps.store.getRecentRawEntries = () => [deliveryCard]

    await startTurnForChat(deps, makeArgs({ content: "fix the assigned bug" }))

    const renameCalls = (deps.store.renameChat as ReturnType<typeof vi.fn>).mock.calls
    expect(renameCalls).toHaveLength(1)
    expect(renameCalls[0][0]).toBe("chat-1")
    expect(renameCalls[0][1]).not.toBe("New Chat")
  })

  describe("9b. Codex developer_instructions carry the stack", () => {
    function depsForBindings(stackBindings?: unknown) {
      const deps = makeDeps()
      const chat = makeFakeChatRecord(stackBindings ? { stackBindings } : {})
      deps.store.requireChat = vi.fn(() => chat) as never
      return deps
    }

    function instructionsOfSession(deps: StartTurnDeps): string | undefined {
      const call = (deps.codexManager.startSession as ReturnType<typeof vi.fn>).mock.calls[0]
      return (call?.[0] as { developerInstructions?: string }).developerInstructions
    }

    test("names each bound project for a stack chat", async () => {
      const deps = depsForBindings([
        { projectId: "proj-1", worktreePath: "/work/be", role: "primary" },
        { projectId: "proj-1b", worktreePath: "/work/fe", role: "additional" },
      ])
      await startTurnForChat(deps, makeArgs({ provider: "codex" }))
      const instructions = instructionsOfSession(deps) ?? ""
      expect(instructions).toContain("## Stack projects")
      expect(instructions).toContain("/work/be")
      expect(instructions).toContain("/work/fe")
    })

    test("a solo chat gets the workspace block, the plan progress section, the generative UI section, and no stack block", async () => {
      const deps = depsForBindings()
      deps.getAppSettingsSnapshot = vi.fn(() => ({ globalPromptAppend: "Always TDD." })) as never
      await startTurnForChat(deps, makeArgs({ provider: "codex" }))
      expect(instructionsOfSession(deps)).toBe(`## Workspace instructions\n\nAlways TDD.\n\n${CODEX_PLAN_PROGRESS_SECTION}\n\n${renderGenUIPromptSection({ canValidate: false })}`)
    })
  })

  test("an Antigravity turn runs on the Antigravity runtime with the chat's instructions, model and effort", async () => {
    const agent: FakeAcpAgent = new FakeAcpAgent((request) => {
      if (agent.answerSetup(request)) return
      if (request.method === "session/prompt" && request.id !== null) {
        agent.respond(request.id, { stopReason: "end_turn" })
      }
    })
    const deps = makeDeps({
      antigravityManager: new AntigravityAcpManager({ spawnProcess: () => agent }),
      getAppSettingsSnapshot: () => ({ globalPromptAppend: "Be terse." }),
    })

    await startTurnForChat(deps, makeArgs({ provider: "antigravity", model: "gemini-3.8-flash", effort: "low", content: "hello world" }))

    await waitFor(() => agent.methods().includes("session/prompt"), 2000, "the prompt to reach the agent")
    const created = agent.requests.find((request) => request.method === "session/new")
    expect(JSON.stringify(created?.params)).toContain("Be terse.")
    expect(agent.setConfigCalls()).toEqual(["model=gemini-3.8-flash", "thought_level=low"])
    expect(deps.codexManager.startTurn as ReturnType<typeof vi.fn>).not.toHaveBeenCalled()
    expect(deps.activeTurns.get("chat-1")?.provider).toBe("antigravity")
  })

  test("10. routes to startClaudeTurn for claude provider", async () => {
    const deps = makeDeps()
    const fakeTurn = makeFakeTurn()
    deps.startClaudeTurn = vi.fn(async () => {
      deps.claudeSessions.set("chat-1", makeSdkSession({ sendPrompt: vi.fn(async () => {}), getAccountInfo: undefined }))
      return fakeTurn
    })

    await startTurnForChat(deps, makeArgs({ provider: "claude", model: "claude-opus-4-5" }))
    expect(deps.startClaudeTurn as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1)
    expect(deps.codexManager.startTurn as ReturnType<typeof vi.fn>).not.toHaveBeenCalled()
  })

  test("11. registers ActiveTurn in activeTurns map after turn starts", async () => {
    const deps = makeDeps()
    await startTurnForChat(deps, makeArgs({ provider: "codex" }))
    expect(deps.activeTurns.has("chat-1")).toBe(true)
    const active = deps.activeTurns.get("chat-1")
    expect(active?.provider).toBe("codex")
  })

  test("the active turn keeps the schedule id of the queued message that started it", async () => {
    const deps = makeDeps()
    await startTurnForChat(deps, makeArgs({ autoContinue: { scheduleId: "mcp-src-1-d1" } }))
    expect(deps.activeTurns.get("chat-1")?.scheduleId).toBe("mcp-src-1-d1")
  })

  test("12. calls runTurn for Codex (non-SDK-session) provider", async () => {
    const deps = makeDeps()
    await startTurnForChat(deps, makeArgs({ provider: "codex" }))
    expect(deps.runTurn as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1)
  })

  test("a codex /compact turn carries its compactionTurn tag when runTurn first sees it", async () => {
    const seen: Array<ActiveTurn["compactionTurn"]> = []
    const deps = makeDeps({ runTurn: (active) => { seen.push(active.compactionTurn) } })
    await startTurnForChat(deps, makeArgs({ provider: "codex", compactionTurn: "codex_summary" }))
    expect(seen).toEqual(["codex_summary"])
  })
})


function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => { resolve = res })
  return { promise, resolve }
}

describe("startTurnForChat — starting-turn marker", () => {
  test("registers a starting marker before the provider boot and clears it on success", async () => {
    const gate = deferred<HarnessTurn>()
    const deps = makeDeps({ codexManager: {
      startSession: vi.fn(async () => null),
      startTurn: vi.fn(() => gate.promise),
    } as unknown as StartTurnDeps["codexManager"] })

    const pending = startTurnForChat(deps, makeArgs({ provider: "codex" }))
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, 0))
    expect(deps.startingTurns.has("chat-1")).toBe(true)
    expect(deps.activeTurns.has("chat-1")).toBe(false)

    gate.resolve(makeFakeTurn())
    await pending

    expect(deps.startingTurns.has("chat-1")).toBe(false)
    expect(deps.activeTurns.has("chat-1")).toBe(true)
  })

  test("throws when a starting marker already exists (concurrent boot)", async () => {
    const deps = makeDeps()
    deps.startingTurns.set("chat-1", {
      chatId: "chat-1",
      provider: "codex",
      startedAt: Date.now(),
      cancelRequested: false,
    })

    await expect(startTurnForChat(deps, makeArgs())).rejects.toThrow("Chat is already running")
  })

  test("clears the marker when the boot throws", async () => {
    const deps = makeDeps({
      startClaudeTurn: vi.fn(async () => { throw new Error("spawn failed") }),
    })

    await expect(
      startTurnForChat(deps, makeArgs({ provider: "claude", model: "claude-opus-4-5" })),
    ).rejects.toThrow("spawn failed")

    expect(deps.startingTurns.has("chat-1")).toBe(false)
  })

  test("cancel during the boot tears the fresh turn down instead of registering it", async () => {
    const gate = deferred<HarnessTurn>()
    const interrupt = vi.fn(async () => {})
    const close = vi.fn(() => {})
    const deps = makeDeps({ codexManager: {
      startSession: vi.fn(async () => null),
      startTurn: vi.fn(() => gate.promise),
    } as unknown as StartTurnDeps["codexManager"] })

    const pending = startTurnForChat(deps, makeArgs({ provider: "codex" }))
    await new Promise((r) => setTimeout(r, 0))

    const starting = deps.startingTurns.get("chat-1")!
    starting.cancelRequested = true
    deps.startingTurns.delete("chat-1")

    gate.resolve({ ...makeFakeTurn(), interrupt, close })
    await pending

    expect(deps.activeTurns.has("chat-1")).toBe(false)
    expect(deps.runTurn as ReturnType<typeof vi.fn>).not.toHaveBeenCalled()
    expect(interrupt).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledTimes(1)
  })

  test("a cancelled boot does not clear a newer turn's marker", async () => {
    const gate = deferred<HarnessTurn>()
    const deps = makeDeps({ codexManager: {
      startSession: vi.fn(async () => null),
      startTurn: vi.fn(() => gate.promise),
    } as unknown as StartTurnDeps["codexManager"] })

    const pending = startTurnForChat(deps, makeArgs({ provider: "codex" }))
    await new Promise((r) => setTimeout(r, 0))

    const first = deps.startingTurns.get("chat-1")!
    first.cancelRequested = true
    deps.startingTurns.delete("chat-1")
    const second: StartingTurn = {
      chatId: "chat-1",
      provider: "codex",
      startedAt: Date.now(),
      cancelRequested: false,
    }
    deps.startingTurns.set("chat-1", second)

    gate.resolve(makeFakeTurn())
    await pending

    expect(deps.startingTurns.get("chat-1")).toBe(second)
  })

  test("onToolRequest parks in the slot — never a ghost turn — when the prior turn already finalized", async () => {
    let captured: ((request: { tool: unknown }) => Promise<unknown>) | null = null

    const deps = makeDeps({
      startClaudeTurn: vi.fn(async (args: { onToolRequest: (r: { tool: unknown }) => Promise<unknown> }) => {
        captured = args.onToolRequest
        return makeFakeTurn()
      }) as unknown as StartTurnDeps["startClaudeTurn"],
    })
    deps.claudeSessions.set("chat-1", makeSdkSession({ sendPrompt: async () => {} }))

    await startTurnForChat(deps, makeArgs({ provider: "claude", model: "claude-opus-4-5" }))
    expect(captured).not.toBeNull()

    deps.activeTurns.delete("chat-1")

    const tool = {
      kind: "tool",
      toolKind: "ask_user_question",
      toolName: "ask_user_question",
      toolId: "toolu_x",
      input: { questions: [] },
    }
    void captured!({ tool })

    expect(deps.pendingTools.get("chat-1")?.toolUseId).toBe("toolu_x")
    expect(deps.activeTurns.has("chat-1")).toBe(false)
  })

  test("onToolRequest during a live turn parks in the slot and flips the turn to waiting_for_user", async () => {
    let captured: ((request: { tool: unknown }) => Promise<unknown>) | null = null

    const deps = makeDeps({
      startClaudeTurn: vi.fn(async (args: { onToolRequest: (r: { tool: unknown }) => Promise<unknown> }) => {
        captured = args.onToolRequest
        return makeFakeTurn()
      }) as unknown as StartTurnDeps["startClaudeTurn"],
    })
    deps.claudeSessions.set("chat-1", makeSdkSession({ sendPrompt: async () => {} }))

    await startTurnForChat(deps, makeArgs({ provider: "claude", model: "claude-opus-4-5" }))
    expect(captured).not.toBeNull()
    const active = deps.activeTurns.get("chat-1")
    expect(active).toBeDefined()

    const tool = {
      kind: "tool",
      toolKind: "ask_user_question",
      toolName: "ask_user_question",
      toolId: "toolu_live",
      input: { questions: [] },
    }
    void captured!({ tool })

    expect(deps.pendingTools.get("chat-1")?.toolUseId).toBe("toolu_live")
    expect(active?.status).toBe("waiting_for_user")
    expect(active?.waitStartedAt).not.toBeNull()
  })
})

describe("history primer loading", () => {
  const primerEntries: TranscriptEntry[] = [
    { _id: "u-1", kind: "user_prompt", createdAt: 100, content: "hello" } as TranscriptEntry,
    { _id: "a-1", kind: "assistant_text", createdAt: 200, text: "world" } as TranscriptEntry,
  ]

  test("uses getRecentRawEntries instead of getMessages when injecting primer", async () => {
    const getMessagesMock = vi.fn(() => primerEntries)
    const getRecentRawEntriesMock = vi.fn((_chatId: string, _limit: number) => primerEntries as readonly TranscriptEntry[])
    const fakeTurn = makeFakeTurn()

    const establishedChat = makeFakeChatRecord({
      title: "Established Chat",
      hasMessages: true,
      sessionTokensByProvider: {},
    })

    const deps = makeDeps({
      store: {
        requireChat: vi.fn(() => establishedChat),
        getMessages: getMessagesMock,
        getRecentRawEntries: getRecentRawEntriesMock,
        getProject: vi.fn(() => makeFakeProjectRecord()),
        appendMessage: vi.fn(async () => {}),
        setChatProvider: vi.fn(async () => {}),
        setPlanMode: vi.fn(async () => {}),
        renameChat: vi.fn(async () => {}),
        recordTurnStarted: vi.fn(async () => {}),
        recordTurnFailed: vi.fn(async () => {}),
        setPendingForkSessionToken: vi.fn(async () => {}),
      } as unknown as StartTurnDeps["store"],
      codexManager: {
        startSession: vi.fn(async () => null),
        startTurn: vi.fn(async () => fakeTurn),
      } as unknown as StartTurnDeps["codexManager"],
    })

    await startTurnForChat(deps, makeArgs({ provider: "codex" }))

    expect(getRecentRawEntriesMock.mock.calls.length).toBeGreaterThan(0)
    expect(getMessagesMock.mock.calls.length).toBe(0)
  })

  test("passes a positive tail limit to getRecentRawEntries for primer", async () => {
    const capturedLimits: number[] = []
    const getRecentRawEntriesMock = vi.fn((_chatId: string, limit: number) => {
      capturedLimits.push(limit)
      return primerEntries as readonly TranscriptEntry[]
    })
    const fakeTurn = makeFakeTurn()

    const establishedChat = makeFakeChatRecord({
      title: "Established Chat",
      hasMessages: true,
      sessionTokensByProvider: {},
    })

    const deps = makeDeps({
      store: {
        requireChat: vi.fn(() => establishedChat),
        getMessages: vi.fn(() => []),
        getRecentRawEntries: getRecentRawEntriesMock,
        getProject: vi.fn(() => makeFakeProjectRecord()),
        appendMessage: vi.fn(async () => {}),
        setChatProvider: vi.fn(async () => {}),
        setPlanMode: vi.fn(async () => {}),
        renameChat: vi.fn(async () => {}),
        recordTurnStarted: vi.fn(async () => {}),
        recordTurnFailed: vi.fn(async () => {}),
        setPendingForkSessionToken: vi.fn(async () => {}),
      } as unknown as StartTurnDeps["store"],
      codexManager: {
        startSession: vi.fn(async () => null),
        startTurn: vi.fn(async () => fakeTurn),
      } as unknown as StartTurnDeps["codexManager"],
    })

    await startTurnForChat(deps, makeArgs({ provider: "codex" }))

    expect(capturedLimits.length).toBeGreaterThan(0)
    expect(capturedLimits[0]).toBeGreaterThanOrEqual(500)
  })
})

describe("forked chat primer", () => {
  const sourceTranscript: TranscriptEntry[] = [
    { _id: "u-1", kind: "user_prompt", createdAt: 100, content: "SOURCE-QUESTION" },
    { _id: "a-1", kind: "assistant_text", createdAt: 200, text: "SOURCE-ANSWER" },
  ]

  function forkedChat(overrides: Record<string, unknown>) {
    return makeFakeChatRecord({ title: "Fork of Source", hasMessages: true, sessionTokensByProvider: {}, ...overrides })
  }

  function firstCallArg(fn: unknown): Record<string, unknown> {
    return (fn as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] ?? {}
  }

  test("a forked Codex chat sends only the new message, because thread/fork already carries the history", async () => {
    const chat = forkedChat({ pendingForkSessionToken: { provider: "codex", token: "thread-source" } })
    const deps = makeDeps({}, { chat, entries: sourceTranscript })

    await startTurnForChat(deps, makeArgs({ provider: "codex", content: "NEW-QUESTION" }))

    expect(firstCallArg(deps.codexManager.startSession).pendingForkSessionToken).toBe("thread-source")
    expect(firstCallArg(deps.codexManager.startTurn).content).toBe("NEW-QUESTION")
  })

  test.each(["claude", "openrouter", "custom"] as const)(
    "a forked %s chat sends only the new message, because the SDK fork already carries the history",
    async (provider) => {
      const chat = forkedChat({ provider, pendingForkSessionToken: { provider, token: "sess-source" } })
      const claudeStarts: StartClaudeTurnArgs[] = []
      const sentPrompts: string[] = []
      const deps = makeDeps({}, { chat, entries: sourceTranscript })
      deps.startClaudeTurn = async (startArgs) => {
        claudeStarts.push(startArgs)
        deps.claudeSessions.set("chat-1", makeSdkSession({
          sendPrompt: async (content: string) => { sentPrompts.push(content) },
          getAccountInfo: undefined,
        }))
        return makeFakeTurn()
      }

      await startTurnForChat(deps, makeArgs({ provider, model: "claude-opus-4-5", content: "NEW-QUESTION" }))

      expect(claudeStarts.map((start) => [start.sessionToken, start.forkSession])).toEqual([["sess-source", true]])
      expect(sentPrompts).toEqual(["NEW-QUESTION"])
    },
  )

  async function forkedAntigravityPrompt(forks: boolean): Promise<{ agent: FakeAcpAgent; prompt: string }> {
    const agent: FakeAcpAgent = new FakeAcpAgent((request) => {
      if (agent.answerSetup(request)) return
      if (request.method === "session/prompt" && request.id !== null) {
        agent.respond(request.id, { stopReason: "end_turn" })
      }
    })
    if (forks) agent.agentCapabilities = { sessionCapabilities: { fork: {} } }
    const chat = forkedChat({ provider: "antigravity", pendingForkSessionToken: { provider: "antigravity", token: "agy-source" } })
    const deps = makeDeps(
      { antigravityManager: new AntigravityAcpManager({ spawnProcess: () => agent }) },
      { chat, entries: sourceTranscript },
    )

    await startTurnForChat(deps, makeArgs({ provider: "antigravity", model: "gemini-3.8-flash", content: "NEW-QUESTION" }))

    await waitFor(() => agent.methods().includes("session/prompt"), 2000, "the prompt to reach the agent")
    const prompt = JSON.stringify(agent.requests.find((request) => request.method === "session/prompt")?.params)
    return { agent, prompt }
  }

  test("a forked Antigravity chat sends only the new message when agy forks the source conversation", async () => {
    const { agent, prompt } = await forkedAntigravityPrompt(true)

    expect(agent.methods()).toContain("session/fork")
    expect(agent.methods()).not.toContain("session/new")
    expect(prompt).not.toContain("BEGIN PRIOR CONVERSATION")
    expect(prompt).toContain("NEW-QUESTION")
  })

  test("a forked Antigravity chat gets the primer when agy cannot fork and starts a fresh session", async () => {
    const { agent, prompt } = await forkedAntigravityPrompt(false)

    expect(agent.methods()).toContain("session/new")
    expect(prompt).toContain("BEGIN PRIOR CONVERSATION")
    expect(prompt).toContain("SOURCE-ANSWER")
    expect(prompt).toContain("NEW-QUESTION")
  })

  test("a chat forked from another provider still primes the provider it switched to", async () => {
    const chat = forkedChat({ pendingForkSessionToken: { provider: "claude", token: "sess-source" } })
    const deps = makeDeps({}, { chat, entries: sourceTranscript })

    await startTurnForChat(deps, makeArgs({ provider: "codex", content: "NEW-QUESTION" }))

    expect(firstCallArg(deps.codexManager.startSession).pendingForkSessionToken).toBeNull()
    expect(String(firstCallArg(deps.codexManager.startTurn).content)).toContain("BEGIN PRIOR CONVERSATION")
  })

  test("a chat with history but no session token and no fork still gets the primer", async () => {
    const chat = forkedChat({ title: "Established Chat" })
    const deps = makeDeps({}, { chat, entries: sourceTranscript })

    await startTurnForChat(deps, makeArgs({ provider: "codex", content: "NEW-QUESTION" }))

    const content = String(firstCallArg(deps.codexManager.startTurn).content)
    expect(content).toContain("BEGIN PRIOR CONVERSATION")
    expect(content).toContain("SOURCE-ANSWER")
    expect(content.endsWith("NEW-QUESTION")).toBe(true)
  })
})

describe("@project mentions", () => {
  function makeMentionDeps() {
    const chat = makeFakeChatRecord({ provider: "claude", title: "Existing" })
    const projects = [
      { id: "proj-1", localPath: "/tmp/project", title: "Test Project" },
      { id: "proj-2", localPath: "/tmp", title: "Peer" },
    ]
    const attachChatProjects = vi.fn(async (_chatId: string, bindings: readonly unknown[]) => {
      Object.assign(chat, { stackBindings: bindings })
    })
    const claudeSessions = new Map<string, ClaudeSessionState>()
    const startClaudeTurn = vi.fn(async (_spawn: StartClaudeTurnArgs) => {
      claudeSessions.set("chat-1", makeSdkSession({ sendPrompt: async () => {} }))
      return makeFakeTurn()
    })
    const deps = makeDeps({
      claudeSessions,
      store: {
        requireChat: vi.fn(() => chat),
        getMessages: vi.fn(() => []),
        getRecentRawEntries: vi.fn(() => [] as readonly TranscriptEntry[]),
        getProject: vi.fn((id: string) => projects.find((p) => p.id === id)),
        listProjects: vi.fn(() => projects),
        attachChatProjects,
        appendMessage: vi.fn(async () => {}),
        setChatProvider: vi.fn(async () => {}),
        setPlanMode: vi.fn(async () => {}),
        renameChat: vi.fn(async () => {}),
        recordTurnStarted: vi.fn(async () => {}),
        recordTurnFailed: vi.fn(async () => {}),
        setPendingForkSessionToken: vi.fn(async () => {}),
      } as unknown as StartTurnDeps["store"],
      startClaudeTurn,
    })
    return { deps, attachChatProjects, startClaudeTurn }
  }

  test("attaches the mentioned project as an additional binding", async () => {
    const { deps, attachChatProjects } = makeMentionDeps()

    await startTurnForChat(deps, makeArgs({
      provider: "claude",
      model: "claude-opus-4-5",
      content: "compare this with @project/tmp",
    }))

    expect(attachChatProjects).toHaveBeenCalledTimes(1)
    expect(attachChatProjects.mock.calls[0]![1]).toEqual([
      { projectId: "proj-1", worktreePath: "/tmp/project", role: "primary" },
      { projectId: "proj-2", worktreePath: "/tmp", role: "additional" },
    ])
  })

  test("grants the mentioned root to the spawned session without moving cwd", async () => {
    const { deps, startClaudeTurn } = makeMentionDeps()

    await startTurnForChat(deps, makeArgs({
      provider: "claude",
      model: "claude-opus-4-5",
      content: "compare this with @project/tmp",
    }))

    const spawnArgs = startClaudeTurn.mock.calls[0]![0]
    expect(spawnArgs.localPath).toBe("/tmp/project")
    expect(spawnArgs.additionalDirectories).toEqual(["/tmp"])
    expect(spawnArgs.stackProjects).toEqual([
      { projectId: "proj-1", projectTitle: "Test Project", worktreePath: "/tmp/project", role: "primary", projectStatus: "active" },
      { projectId: "proj-2", projectTitle: "Peer", worktreePath: "/tmp", role: "additional", projectStatus: "active" },
    ])
  })

  test("touches nothing when the message names no project", async () => {
    const { deps, attachChatProjects, startClaudeTurn } = makeMentionDeps()

    await startTurnForChat(deps, makeArgs({
      provider: "claude",
      model: "claude-opus-4-5",
      content: "just a normal message",
    }))

    expect(attachChatProjects).not.toHaveBeenCalled()
    expect(startClaudeTurn.mock.calls[0]![0].additionalDirectories).toEqual([])
  })
})

describe("@beacon mentions", () => {
  const beacon: BeaconConfig = {
    id: "beacon-1",
    label: "MacBook-Pro.local",
    alias: "office-mac",
    publicKey: "pk",
    os: "darwin",
    scope: DEFAULT_BEACON_SCOPE,
    enabled: true,
    createdAt: "2026-10-13T00:00:00.000Z",
    updatedAt: "2026-10-13T00:00:00.000Z",
  }

  function makeBeaconDeps() {
    const chat = makeFakeChatRecord({ provider: "claude", title: "Existing" })
    const project = makeFakeProjectRecord()
    const appended: Array<{ kind?: string; content?: string }> = []
    const sentPrompts: string[] = []
    const claudeSessions = new Map<string, ClaudeSessionState>()
    const deps = makeDeps({
      claudeSessions,
      getBeacons: () => [beacon],
      isBeaconOnline: () => true,
      store: {
        requireChat: () => chat,
        getMessages: () => [],
        getRecentRawEntries: () => [] as readonly TranscriptEntry[],
        getProject: () => project,
        appendMessage: async (_chatId: string, entry: { kind?: string; content?: string }) => {
          appended.push(entry)
        },
        setChatProvider: async () => {},
        setPlanMode: async () => {},
        renameChat: async () => {},
        recordTurnStarted: async () => {},
        recordTurnFailed: async () => {},
        setPendingForkSessionToken: async () => {},
      } as unknown as StartTurnDeps["store"],
      startClaudeTurn: async () => {
        claudeSessions.set("chat-1", makeSdkSession({ sendPrompt: async (prompt: string) => { sentPrompts.push(prompt) } }))
        return makeFakeTurn()
      },
    })
    return { deps, appended, sentPrompts }
  }

  test("a resolved mention gives the provider the beacon id while the stored prompt stays as typed", async () => {
    const { deps, appended, sentPrompts } = makeBeaconDeps()
    const typed = "run uname on @beacon/office-mac"

    await startTurnForChat(deps, makeArgs({ provider: "claude", model: "claude-opus-4-5", content: typed }))

    expect(sentPrompts[0]).toContain("beaconId beacon-1")
    expect(appended.find((entry) => entry.kind === "user_prompt")?.content).toBe(typed)
  })

  test("an unknown handle adds nothing to the provider prompt", async () => {
    const { deps, sentPrompts } = makeBeaconDeps()

    await startTurnForChat(deps, makeArgs({ provider: "claude", model: "claude-opus-4-5", content: "ping @beacon/ghost" }))

    expect(sentPrompts[0]).toBe("ping @beacon/ghost")
  })

  test("a provider without beacon tools never receives the beacon block", async () => {
    const { deps } = makeBeaconDeps()
    const startTurn = deps.codexManager.startTurn as ReturnType<typeof vi.fn>

    await startTurnForChat(deps, makeArgs({ provider: "codex", model: "gpt-4o", content: "run it on @beacon/office-mac" }))

    expect(JSON.stringify(startTurn.mock.calls[0])).not.toContain("beaconId")
  })
})
