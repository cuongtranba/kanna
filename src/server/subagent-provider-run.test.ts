import { describe, expect, test } from "vite-plus/test"
import type { JsonValue } from "#shared/json.ts"
import type { ClaudeModelOptions, CustomModelEntry, Subagent, TranscriptEntry } from "#shared/types.ts"
import type { PeerChatOrigin } from "#shared/command-origin.ts"
import type { HarnessEvent, HarnessTurn, HarnessToolRequest } from "#server/harness-types.ts"
import { RunInjection, type UndeliveredPeerMessage } from "#server/subagent-run-injection.ts"
import type { StartCodexSessionArgs, CodexSessionScope } from "#server/codex-app-server.ts"
import { buildSubagentProviderRun, composeInitialPrompt, composeSubagentSystemPrompt, drainOneTurn, type BuildSubagentProviderRunArgs } from "#server/subagent-provider-run.ts"
import { CodexAppServerManager, type StartCodexTurnArgs } from "#server/codex-app-server.ts"
import { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import { FakeAcpAgent } from "#server/test-helpers/fake-acp-process.ts"
import { REPORT_PROBLEM_TOOL_NAME } from "#shared/harness-problem.ts"


function makeSubagent(over: Partial<Subagent> = {}): Subagent {
  const modelOptions: ClaudeModelOptions = { reasoningEffort: "medium", contextWindow: "1m" }
  return {
    id: over.id ?? "sa-1",
    name: over.name ?? "alpha",
    provider: over.provider ?? "claude",
    model: over.model ?? "claude-opus-4-7",
    modelOptions: over.modelOptions ?? modelOptions,
    systemPrompt: over.systemPrompt ?? "You are alpha.",
    contextScope: over.contextScope ?? "previous-assistant-reply",
    triggerMode: over.triggerMode ?? "auto",
    createdAt: over.createdAt ?? 1,
    updatedAt: over.updatedAt ?? 1,
    ...(over.description !== undefined ? { description: over.description } : {}),
  }
}

function makeHarnessTurn(events: HarnessEvent[]): HarnessTurn {
  return {
    provider: "claude",
    stream: (async function* () {
      for (const ev of events) yield ev
    })(),
    interrupt: async () => {},
    close: () => {},
  }
}

function makeTextEvent(text: string): HarnessEvent {
  const entry: TranscriptEntry = {
    _id: "entry-1",
    createdAt: Date.now(),
    kind: "assistant_text",
    text,
  } as TranscriptEntry
  return { type: "transcript", entry }
}

function makeResultEvent(costUsd?: number): HarnessEvent {
  const entry: TranscriptEntry = {
    _id: "entry-result",
    createdAt: Date.now(),
    kind: "result",
    subtype: "success",
    isError: false,
    durationMs: 100,
    result: "done",
    costUsd,
    usage: {
      inputTokens: 10,
      outputTokens: 5,
      cachedInputTokens: 2,
    },
  } as TranscriptEntry
  return { type: "transcript", entry }
}


const noopOnToolRequest = async (_req: HarnessToolRequest): Promise<JsonValue> => null

function makeArgs(over: Partial<BuildSubagentProviderRunArgs> = {}): BuildSubagentProviderRunArgs {
  return {
    subagent: makeSubagent(),
    chatId: "chat-1",
    primer: "some primer",
    userInstruction: null,
    runId: "run-abc",
    abortSignal: new AbortController().signal,
    cwd: "/tmp/project",
    additionalDirectories: [],
    startClaudeSession: async () => {
      throw new Error("startClaudeSession not configured in this test")
    },
    codexManager: {
      startSession: async () => {},
      startTurn: async () => {
        throw new Error("startTurn not configured in this test")
      },
      stopSession: () => {},
    } as unknown as BuildSubagentProviderRunArgs["codexManager"],
    antigravityManager: new AntigravityAcpManager(),
    onToolRequest: noopOnToolRequest,
    authReady: async () => true,
    pickOauthToken: () => null,
    projectId: "proj-1",
    ...over,
  }
}


const HAIKU_WITH_1M: CustomModelEntry = {
  id: "claude-haiku-5-5",
  label: "Claude Haiku 5.5",
  provider: "claude",
  contextWindowOptions: [{ id: "200k", label: "200k" }, { id: "1m", label: "1M" }],
  createdAt: 1,
  updatedAt: 1,
}

async function modelPassedToSession(args: BuildSubagentProviderRunArgs): Promise<string | undefined> {
  let model: string | undefined
  const run = buildSubagentProviderRun({
    ...args,
    startClaudeSession: async (sessionArgs) => {
      model = sessionArgs.model
      return {
        provider: "claude" as const,
        stream: makeHarnessTurn([]).stream,
        interrupt: async () => {},
        close: () => {},
        closed: Promise.resolve(),
        sendPrompt: async () => {},
        setModel: async () => {},
        setPermissionMode: async () => {},
      }
    },
  })
  await run.start(() => {}, () => {})
  return model
}

describe("composeInitialPrompt", () => {
  const subagent = makeSubagent({ name: "reviewer" })

  test("instruction + primer → instruction rendered above primer", () => {
    const prompt = composeInitialPrompt(subagent, "Previous reply text", "review my code")
    expect(prompt).toBe("Previous reply text\n\nUser asked: review my code")
  })

  test("instruction only → no primer block", () => {
    const prompt = composeInitialPrompt(subagent, null, "review my code")
    expect(prompt).toBe("User asked: review my code")
  })

  test("primer only → preserved (legacy behaviour)", () => {
    const prompt = composeInitialPrompt(subagent, "Previous reply text", null)
    expect(prompt).toBe("Previous reply text")
  })

  test("neither → fallback hint mentions subagent name", () => {
    const prompt = composeInitialPrompt(subagent, null, null)
    expect(prompt).toContain("@agent/reviewer")
  })

  test("whitespace-only instruction treated as missing", () => {
    const prompt = composeInitialPrompt(subagent, "primer", "   \n\t  ")
    expect(prompt).toBe("primer")
  })
})


describe("background subagent runs", () => {
  async function initialPromptOf(args: BuildSubagentProviderRunArgs, opts: { background?: boolean; stallLimitMs?: number }): Promise<string | undefined> {
    let prompt: string | undefined
    const run = buildSubagentProviderRun({
      ...args,
      startClaudeSession: async (sessionArgs) => {
        prompt = sessionArgs.initialPrompt
        return {
          provider: "claude" as const,
          stream: makeHarnessTurn([]).stream,
          interrupt: async () => {},
          close: () => {},
          closed: Promise.resolve(),
          sendPrompt: async () => {},
          setModel: async () => {},
          setPermissionMode: async () => {},
        }
      },
    })
    await run.start(() => {}, () => {}, opts)
    return prompt
  }

  test("a background run is told it is unattended and to call report_problem; a foreground run is not", async () => {
    const args = makeArgs({ primer: null, userInstruction: "audit the logs" })

    const background = await initialPromptOf(args, { background: true })
    const foreground = await initialPromptOf(args, {})

    expect(background).toContain("User asked: audit the logs")
    expect(background).toContain("unattended")
    expect(background).toContain(REPORT_PROBLEM_TOOL_NAME)
    expect(foreground).toBe("User asked: audit the logs")
  })

  test("a subagent is told how long it may go without activity before Kanna stops it", async () => {
    const args = makeArgs({ primer: null, userInstruction: "audit the logs" })

    const prompt = await initialPromptOf(args, { stallLimitMs: 120_000 })

    expect(prompt).toContain("about 2 minutes without any output or tool activity")
    expect(prompt).toContain("User asked: audit the logs")
  })

  test("a sub-two-minute limit is stated in seconds", async () => {
    const prompt = await initialPromptOf(makeArgs({ primer: null, userInstruction: "x" }), { stallLimitMs: 90_000 })

    expect(prompt).toContain("about 90 seconds without any output or tool activity")
  })
})

describe("composeSubagentSystemPrompt", () => {
  test("returns the subagent prompt unchanged when no global text", () => {
    expect(composeSubagentSystemPrompt("You are alpha.")).toBe("You are alpha.")
  })

  test("returns the subagent prompt unchanged when global text is whitespace", () => {
    expect(composeSubagentSystemPrompt("You are alpha.", { globalPromptAppend: "   \n  " }))
      .toBe("You are alpha.")
  })

  test("appends a Workspace instructions block after the subagent prompt", () => {
    const out = composeSubagentSystemPrompt("You are alpha.", { globalPromptAppend: "Always TDD." })
    expect(out).toBe("You are alpha.\n\n## Workspace instructions\n\nAlways TDD.")
  })

  test("emits only the workspace block when subagent prompt is empty", () => {
    const out = composeSubagentSystemPrompt("", { globalPromptAppend: "Always TDD." })
    expect(out).toBe("## Workspace instructions\n\nAlways TDD.")
  })

  test("appends a Stack projects block after the instruction blocks", () => {
    const out = composeSubagentSystemPrompt("You are alpha.", {
      globalPromptAppend: "Always TDD.",
      stackProjects: [
        { projectId: "p1", projectTitle: "Backend API", worktreePath: "/be", role: "primary", projectStatus: "active" },
        { projectId: "p2", projectTitle: "Web Client", worktreePath: "/fe", role: "additional", projectStatus: "active" },
      ],
    })
    const instrIdx = out.indexOf("## Workspace instructions")
    const stackIdx = out.indexOf("## Stack projects")
    expect(out.startsWith("You are alpha.")).toBe(true)
    expect(stackIdx).toBeGreaterThan(instrIdx)
    expect(out).toContain("- Backend API [primary]: /be")
    expect(out).toContain("- Web Client [additional]: /fe")
  })

  test("omits the Stack projects block when stackProjects empty", () => {
    const out = composeSubagentSystemPrompt("You are alpha.", { stackProjects: [] })
    expect(out).toBe("You are alpha.")
    expect(out).not.toContain("## Stack projects")
  })

  test("carries the stack and per-project instruction blocks", () => {
    const out = composeSubagentSystemPrompt("You are alpha.", {
      stackInstructions: "api is upstream of web",
      projectInstructions: [
        { projectId: "p1", projectTitle: "Backend API", instructions: "never edit generated/" },
      ],
    })
    expect(out).toContain("## Stack instructions")
    expect(out).toContain("api is upstream of web")
    expect(out).toContain("## Project instructions \u2014 Backend API")
    expect(out).toContain("never edit generated/")
  })
})


describe("buildSubagentProviderRun – Claude", () => {
  test("forwards assistant_text chunks and result entry to onChunk + onEntry", async () => {
    const chunks: string[] = []
    const entries: TranscriptEntry[] = []

    const events: HarnessEvent[] = [
      makeTextEvent("Hello "),
      makeTextEvent("world"),
      makeResultEvent(0.001),
    ]

    let sessionClosed = false
    const args = makeArgs({
      startClaudeSession: async () => ({
        provider: "claude" as const,
        stream: makeHarnessTurn(events).stream,
        interrupt: async () => {},
        close: () => { sessionClosed = true },
        sendPrompt: async () => {},
        closed: Promise.resolve(),
        setModel: async () => {},
        setPermissionMode: async () => {},
      }),
    })

    const run = buildSubagentProviderRun(args)
    const result = await run.start(
      (chunk) => chunks.push(chunk),
      (entry) => entries.push(entry),
    )

    expect(result.text).toBe("Hello world")
    expect(chunks).toEqual(["Hello ", "world"])
    expect(entries).toHaveLength(3)
    expect(result.usage?.inputTokens).toBe(10)
    expect(result.usage?.outputTokens).toBe(5)
    expect(result.usage?.costUsd).toBe(0.001)
    expect(sessionClosed).toBe(true)
  })

  test("a Claude subagent's role and workspace instructions are appended to the claude_code preset, not a replacement for it", async () => {
    let captured: { systemPromptAppend?: string } | undefined
    const args = makeArgs({
      globalPromptAppend: "Always TDD.",
      startClaudeSession: async (sessionArgs) => {
        captured = sessionArgs
        return {
          provider: "claude" as const,
          stream: makeHarnessTurn([]).stream,
          interrupt: async () => {},
          close: () => {},
          closed: Promise.resolve(),
          sendPrompt: async () => {},
          setModel: async () => {},
          setPermissionMode: async () => {},
        }
      },
    })
    const run = buildSubagentProviderRun(args)
    await run.start(() => {}, () => {})
    expect(captured?.systemPromptAppend).toBe("You are alpha.\n\n## Workspace instructions\n\nAlways TDD.")
  })

  test("runs a Claude subagent at the 1M context window it is configured for", async () => {
    const model = await modelPassedToSession(makeArgs({
      subagent: makeSubagent({ model: "claude-haiku-5-5" }),
      customModels: [HAIKU_WITH_1M],
    }))
    expect(model).toBe("claude-haiku-5-5[1m]")
  })

  test("keeps the bare model id when the model does not offer the 1M window", async () => {
    const model = await modelPassedToSession(makeArgs({
      subagent: makeSubagent({ model: "claude-haiku-5-5" }),
      customModels: [{ ...HAIKU_WITH_1M, contextWindowOptions: [{ id: "200k", label: "200k" }] }],
    }))
    expect(model).toBe("claude-haiku-5-5")
  })

  test("appends just the role when there are no workspace instructions", async () => {
    let captured: { systemPromptAppend?: string } | undefined
    const args = makeArgs({
      startClaudeSession: async (sessionArgs) => {
        captured = sessionArgs
        return {
          provider: "claude" as const,
          stream: makeHarnessTurn([]).stream,
          interrupt: async () => {},
          close: () => {},
          closed: Promise.resolve(),
          sendPrompt: async () => {},
          setModel: async () => {},
          setPermissionMode: async () => {},
        }
      },
    })
    const run = buildSubagentProviderRun(args)
    await run.start(() => {}, () => {})
    expect(captured?.systemPromptAppend).toBe("You are alpha.")
  })

  test("authReady=false causes authReady() to return false (orchestrator gates)", async () => {
    const args = makeArgs({
      authReady: async () => false,
    })

    const run = buildSubagentProviderRun(args)
    const ready = await run.authReady()
    expect(ready).toBe(false)
  })

  test("session.close() runs even if stream throws", async () => {
    let sessionClosed = false

    const args = makeArgs({
      startClaudeSession: async () => ({
        provider: "claude" as const,
        stream: (async function* () {
          yield makeTextEvent("partial")
          throw new Error("stream exploded")
        })(),
        interrupt: async () => {},
        close: () => { sessionClosed = true },
        sendPrompt: async () => {},
        closed: Promise.resolve(),
        setModel: async () => {},
        setPermissionMode: async () => {},
      }),
    })

    const run = buildSubagentProviderRun(args)
    let err: unknown = null
    try {
      await run.start(() => {}, () => {})
    } catch (e) { err = e }
    expect((err as Error)?.message).toBe("stream exploded")

    expect(sessionClosed).toBe(true)
  })

  test("forwards onToolRequest into Claude session args", async () => {
    const receivedToolRequests: HarnessToolRequest[] = []
    let capturedOnToolRequest: ((req: HarnessToolRequest) => Promise<JsonValue>) | null = null

    const toolRequest: HarnessToolRequest = {
      tool: {
        kind: "tool",
        toolKind: "ask_user_question",
        toolId: "tool-1",
        toolName: "AskUserQuestion",
        input: { questions: [{ question: "Are you sure?" }] },
      },
    }

    const args = makeArgs({
      onToolRequest: async (req) => {
        receivedToolRequests.push(req)
        return "yes"
      },
      startClaudeSession: async (sessionArgs) => {
        capturedOnToolRequest = sessionArgs.onToolRequest
        return {
          provider: "claude" as const,
          stream: makeHarnessTurn([]).stream,
          interrupt: async () => {},
          close: () => {},
          closed: Promise.resolve(),
          sendPrompt: async () => {},
          setModel: async () => {},
          setPermissionMode: async () => {},
        }
      },
    })

    const run = buildSubagentProviderRun(args)
    await run.start(() => {}, () => {})

    expect(capturedOnToolRequest).not.toBeNull()
    await capturedOnToolRequest!(toolRequest)
    expect(receivedToolRequests).toHaveLength(1)
    expect(receivedToolRequests[0]).toBe(toolRequest)
  })
})


describe("buildSubagentProviderRun – Codex", () => {
  test("starts and stops sub:runId-keyed codex session", async () => {
    const calls: string[] = []
    let startedScope: string | undefined

    const codexTurnEvents: HarnessEvent[] = [
      makeTextEvent("codex reply"),
    ]

    const args = makeArgs({
      subagent: makeSubagent({ provider: "codex", model: "o4-mini" }),
      runId: "run-xyz",
      codexManager: {
        startSession: async (a: StartCodexSessionArgs) => {
          calls.push("startSession")
          startedScope = a.scope as string
        },
        startTurn: async () => {
          calls.push("startTurn")
          return makeHarnessTurn(codexTurnEvents)
        },
        stopSession: (_chatId: string, scope: CodexSessionScope) => {
          calls.push(`stopSession:${scope}`)
        },
      } as unknown as BuildSubagentProviderRunArgs["codexManager"],
    })

    const run = buildSubagentProviderRun(args)
    const result = await run.start(() => {}, () => {})

    expect(result.text).toBe("codex reply")
    expect(startedScope).toBe("sub:run-xyz")
    expect(calls).toEqual(["startSession", "startTurn", "stopSession:sub:run-xyz"])
  })

  test("passes globalPromptAppend through as developerInstructions on startSession", async () => {
    let captured: StartCodexSessionArgs | undefined
    const args = makeArgs({
      subagent: makeSubagent({ provider: "codex", model: "gpt-5.5" }),
      runId: "run-di",
      globalPromptAppend: "Be terse.",
      codexManager: {
        startSession: async (sessionArgs: StartCodexSessionArgs) => {
          captured = sessionArgs
        },
        startTurn: async (_turnArgs: StartCodexTurnArgs) => {
          return makeHarnessTurn([makeTextEvent("ok")])
        },
        stopSession: () => {},
      } as unknown as BuildSubagentProviderRunArgs["codexManager"],
    })
    const run = buildSubagentProviderRun(args)
    await run.start(() => {}, () => {})
    expect(captured?.developerInstructions).toBe("You are alpha.\n\n## Workspace instructions\n\nBe terse.")
  })

  test("a codex subagent's own system prompt leads its developerInstructions instead of being dropped", async () => {
    let captured: StartCodexSessionArgs | undefined
    class CapturingCodex extends CodexAppServerManager {
      override async startSession(sessionArgs: StartCodexSessionArgs): Promise<string | undefined> {
        captured = sessionArgs
        return undefined
      }
      override async startTurn(): Promise<HarnessTurn> {
        return makeHarnessTurn([makeTextEvent("ok")])
      }
      override stopSession(): void {}
    }
    const args = makeArgs({
      subagent: makeSubagent({ provider: "codex", model: "gpt-5.5", systemPrompt: "You are the researcher." }),
      runId: "run-role",
      globalPromptAppend: "Be terse.",
      codexManager: new CapturingCodex(),
    })
    const run = buildSubagentProviderRun(args)
    await run.start(() => {}, () => {})
    expect(captured?.developerInstructions?.startsWith("You are the researcher.\n\n## Workspace instructions")).toBe(true)
  })

  test("a codex subagent with no other instructions gets just its system prompt as developerInstructions", async () => {
    let captured: StartCodexSessionArgs | undefined
    const args = makeArgs({
      subagent: makeSubagent({ provider: "codex", model: "gpt-5.5" }),
      runId: "run-no-di",
      codexManager: {
        startSession: async (sessionArgs: StartCodexSessionArgs) => {
          captured = sessionArgs
        },
        startTurn: async (_turnArgs: StartCodexTurnArgs) => {
          return makeHarnessTurn([makeTextEvent("ok")])
        },
        stopSession: () => {},
      } as unknown as BuildSubagentProviderRunArgs["codexManager"],
    })
    const run = buildSubagentProviderRun(args)
    await run.start(() => {}, () => {})
    expect(captured?.developerInstructions).toBe("You are alpha.")
  })

  test("stopSession runs even when startTurn throws", async () => {
    const calls: string[] = []

    const args = makeArgs({
      subagent: makeSubagent({ provider: "codex", model: "o4-mini" }),
      runId: "run-fail",
      codexManager: {
        startSession: async () => { calls.push("startSession") },
        startTurn: async () => {
          calls.push("startTurn")
          throw new Error("codex start turn failed")
        },
        stopSession: (_chatId: string, scope: CodexSessionScope) => {
          calls.push(`stopSession:${scope}`)
        },
      } as unknown as BuildSubagentProviderRunArgs["codexManager"],
    })

    const run = buildSubagentProviderRun(args)
    let err: unknown = null
    try {
      await run.start(() => {}, () => {})
    } catch (e) { err = e }
    expect((err as Error)?.message).toBe("codex start turn failed")

    expect(calls).toEqual(["startSession", "startTurn", "stopSession:sub:run-fail"])
  })

  test("a turn that dies on a provider error fails with the provider's message instead of completing with partial text", async () => {
    const capacityError: TranscriptEntry = {
      _id: "entry-capacity",
      createdAt: Date.now(),
      kind: "result",
      subtype: "error",
      isError: true,
      durationMs: 0,
      result: "Selected model is at capacity. Please try a different model.",
    }
    class CapacityFailingCodex extends CodexAppServerManager {
      override async startSession(): Promise<string | undefined> { return undefined }
      override async startTurn(): Promise<HarnessTurn> {
        return makeHarnessTurn([makeTextEvent("partial findings"), { type: "transcript", entry: capacityError }])
      }
      override stopSession(): void {}
    }
    const args = makeArgs({
      subagent: makeSubagent({ provider: "codex", model: "gpt-5.5" }),
      codexManager: new CapacityFailingCodex(),
    })

    const run = buildSubagentProviderRun(args)

    await expect(run.start(() => {}, () => {})).rejects.toThrow("Selected model is at capacity. Please try a different model.")
  })
})


describe("buildSubagentProviderRun – keep-alive Claude", () => {
  test("keep-alive claude run returns a live source that drives turn 2", async () => {
    const queue: Array<{ resolve: (r: IteratorResult<HarnessEvent>) => void }> = []
    const pending: HarnessEvent[] = []
    const done = false

    async function nextFromQueue(): Promise<IteratorResult<HarnessEvent>> {
      if (pending.length > 0) {
        return { value: pending.shift()!, done: false }
      }
      if (done) return { value: undefined as never, done: true }
      return new Promise<IteratorResult<HarnessEvent>>((resolve) => {
        queue.push({ resolve })
      })
    }

    function pushEvent(ev: HarnessEvent) {
      if (queue.length > 0) {
        queue.shift()!.resolve({ value: ev, done: false })
      } else {
        pending.push(ev)
      }
    }

    const feedableStream: AsyncIterable<HarnessEvent> = {
      [Symbol.asyncIterator]() {
        return { next: nextFromQueue }
      },
    }

    const pushed: string[] = []
    let closed = false

    const args = makeArgs({
      startClaudeSession: async () => ({
        provider: "claude" as const,
        stream: feedableStream,
        interrupt: async () => {},
        close: () => { closed = true },
        sendPrompt: async () => {},
        closed: Promise.resolve(),
        setModel: async () => {},
        setPermissionMode: async () => {},
        pushChannelPrompt: async (text: string) => {
          pushed.push(text)
          pushEvent(makeTextEvent(`r:${text}`))
          pushEvent(makeResultEvent())
        },
      }),
    })

    pushEvent(makeTextEvent("t1"))
    pushEvent(makeResultEvent())

    const run = buildSubagentProviderRun(args)
    const first = await run.start(() => {}, () => {}, { keepAlive: true })

    expect(first.text).toBe("t1")
    expect(first.live).toBeDefined()

    const second = await first.live!.runTurn("hi", () => {}, () => {})
    expect(pushed).toEqual(["hi"])
    expect(second.text).toBe("r:hi")

    await first.live!.close()
    expect(closed).toBe(true)
  })

  test("keepAlive:true is forwarded to startClaudeSession", async () => {
    const capturedKeepAlive: Array<boolean | undefined> = []

    const args = makeArgs({
      startClaudeSession: async (sessionArgs) => {
        capturedKeepAlive.push(sessionArgs.keepAlive)
        return {
          provider: "claude" as const,
          stream: makeHarnessTurn([makeTextEvent("t1"), makeResultEvent()]).stream,
          interrupt: async () => {},
          close: () => {},
          closed: Promise.resolve(),
          sendPrompt: async () => {},
          setModel: async () => {},
          setPermissionMode: async () => {},
          pushChannelPrompt: async (_text: string) => {},
        }
      },
    })

    const run = buildSubagentProviderRun(args)
    await run.start(() => {}, () => {}, { keepAlive: true })
    expect(capturedKeepAlive[0]).toBe(true)
  })

  test("keep-alive without pushChannelPrompt fails closed and closes session", async () => {
    let sessionClosed = false

    const args = makeArgs({
      startClaudeSession: async () => ({
        provider: "claude" as const,
        stream: makeHarnessTurn([makeTextEvent("t1"), makeResultEvent()]).stream,
        interrupt: async () => {},
        close: () => { sessionClosed = true },
        sendPrompt: async () => {},
        closed: Promise.resolve(),
        setModel: async () => {},
        setPermissionMode: async () => {},
      }),
    })

    const run = buildSubagentProviderRun(args)
    let err: unknown = null
    try {
      await run.start(() => {}, () => {}, { keepAlive: true })
    } catch (e) {
      err = e
    }
    expect((err as Error)?.message).toContain("pushChannelPrompt missing")
    expect(sessionClosed).toBe(true)
  })

  test("keepAlive:false preserves one-shot semantics (session closed after run)", async () => {
    let sessionClosed = false

    const args = makeArgs({
      startClaudeSession: async () => ({
        provider: "claude" as const,
        stream: makeHarnessTurn([makeTextEvent("one-shot"), makeResultEvent()]).stream,
        interrupt: async () => {},
        close: () => { sessionClosed = true },
        sendPrompt: async () => {},
        closed: Promise.resolve(),
        setModel: async () => {},
        setPermissionMode: async () => {},
      }),
    })

    const run = buildSubagentProviderRun(args)
    const result = await run.start(() => {}, () => {}, { keepAlive: false })
    expect(result.text).toBe("one-shot")
    expect(result.live).toBeUndefined()
    expect(sessionClosed).toBe(true)
  })
})


describe("drainOneTurn", () => {
  function makeIterator(events: HarnessEvent[]): AsyncIterator<HarnessEvent> {
    let i = 0
    return {
      async next() {
        if (i < events.length) return { value: events[i++] as HarnessEvent, done: false }
        return { value: undefined as never, done: true }
      },
    }
  }

  test("returns text at first result and leaves iterator open", async () => {
    const events: HarnessEvent[] = [
      {
        type: "transcript",
        entry: { _id: "e1", createdAt: 1, kind: "assistant_text", text: "hello " } as TranscriptEntry,
      },
      {
        type: "transcript",
        entry: { _id: "e2", createdAt: 2, kind: "assistant_text", text: "world" } as TranscriptEntry,
      },
      {
        type: "transcript",
        entry: {
          _id: "e3",
          createdAt: 3,
          kind: "result",
          subtype: "success",
          isError: false,
          durationMs: 10,
          result: "done",
        } as TranscriptEntry,
      },
      {
        type: "transcript",
        entry: { _id: "e4", createdAt: 4, kind: "assistant_text", text: "TURN2" } as TranscriptEntry,
      },
    ]

    const it = makeIterator(events)
    const chunks: string[] = []
    const entries: TranscriptEntry[] = []
    const out = await drainOneTurn(it, (c) => chunks.push(c), (e) => entries.push(e), "claude")

    expect(out.text).toBe("hello world")
    expect(chunks).toEqual(["hello ", "world"])
    expect(out.sawResult).toBe(true)

    const next = await it.next()
    const nextEvent = next.value as Extract<HarnessEvent, { type: "transcript" }>
    expect(nextEvent.entry.kind).toBe("assistant_text")
    expect(
      (nextEvent.entry as { kind: "assistant_text"; text: string } & TranscriptEntry).text,
    ).toBe("TURN2")
  })

  test("propagates usage fields from result entry", async () => {
    const it = makeIterator([
      {
        type: "transcript",
        entry: {
          _id: "r1",
          createdAt: 1,
          kind: "result",
          subtype: "success",
          isError: false,
          durationMs: 50,
          result: "ok",
          costUsd: 0.042,
          usage: { inputTokens: 10, outputTokens: 5, cachedInputTokens: 2 },
        } as TranscriptEntry,
      },
    ])
    const out = await drainOneTurn(it, () => {}, () => {}, "claude")
    expect(out.usage?.inputTokens).toBe(10)
    expect(out.usage?.outputTokens).toBe(5)
    expect(out.usage?.cachedInputTokens).toBe(2)
    expect(out.usage?.costUsd).toBe(0.042)
    expect(out.sawResult).toBe(true)
  })

  test("rejects with the API error text when the stream ends after an api_error without a result", async () => {
    const it = makeIterator([
      {
        type: "transcript",
        entry: {
          _id: "ae1",
          createdAt: 1,
          kind: "api_error",
          status: 529,
          text: "API Error: 529 overloaded",
        } as TranscriptEntry,
      },
    ])
    await expect(drainOneTurn(it, () => {}, () => {}, "claude")).rejects.toThrow("API Error: 529 overloaded")
  })

  test("skips non-transcript events", async () => {
    const it = makeIterator([
      { type: "session_token", sessionToken: "tok123" },
      {
        type: "transcript",
        entry: { _id: "t1", createdAt: 1, kind: "assistant_text", text: "hi" } as TranscriptEntry,
      },
      {
        type: "transcript",
        entry: {
          _id: "r3",
          createdAt: 2,
          kind: "result",
          subtype: "success",
          isError: false,
          durationMs: 5,
          result: "ok",
        } as TranscriptEntry,
      },
    ])
    const chunks: string[] = []
    const out = await drainOneTurn(it, (c) => chunks.push(c), () => {}, "claude")
    expect(chunks).toEqual(["hi"])
    expect(out.text).toBe("hi")
    expect(out.sawResult).toBe(true)
  })

  test("empty/premature-close: done before any result → not a successful turn", async () => {
    const it = makeIterator([])
    const out = await drainOneTurn(it, () => {}, () => {}, "claude")
    expect(out.text).toBe("")
    expect(out.usage).toBeUndefined()
    expect(out.sawResult).toBe(false)
  })
})


describe("peer messages pushed into a running subagent run", () => {
  const PEER: PeerChatOrigin = {
    kind: "peer_chat",
    fromChatId: "chat-9",
    fromTitle: "Other chat",
    fromProjectId: "proj-9",
    fromProjectTitle: "Other project",
    messageId: "msg-1",
  }

  function makeControlledSession() {
    const queue: HarnessEvent[] = []
    const waiting: { wake: (() => void) | null } = { wake: null }
    const pushed: { promptId: string; text: string }[] = []
    const state = { closed: false }
    const session = {
      provider: "claude" as const,
      stream: (async function* () {
        while (true) {
          const next = queue.shift()
          if (next) { yield next; continue }
          await new Promise<void>((resolve) => { waiting.wake = resolve })
        }
      })(),
      interrupt: async () => {},
      close: () => { state.closed = true },
      closed: Promise.resolve(),
      sendPrompt: async () => {},
      pushChannelPrompt: async () => {},
      injectPrompt: (promptId: string, text: string) => { pushed.push({ promptId, text }); return true },
      setModel: async () => {},
      setPermissionMode: async () => {},
    }
    const emit = (...events: HarnessEvent[]) => { queue.push(...events); waiting.wake?.() }
    return { session, emit, pushed, state }
  }

  function startRun(keepAlive: boolean) {
    const { session, emit, pushed, state } = makeControlledSession()
    const unread: UndeliveredPeerMessage[] = []
    const injection = new RunInjection((message) => { unread.push(message) })
    const entries: TranscriptEntry[] = []
    const working = Promise.withResolvers<void>()
    const run = buildSubagentProviderRun(makeArgs({ startClaudeSession: async () => session }))
    const result = run.start(() => {}, (entry) => { entries.push(entry); working.resolve() }, { keepAlive, injection })
    const whenWorking = async () => {
      emit(makeTextEvent("working"))
      await working.promise
    }
    return { result, emit, pushed, state, unread, entries, injection, whenWorking }
  }

  test("a message the subagent reads before finishing is logged as read, with who sent it", async () => {
    const r = startRun(false)
    await r.whenWorking()
    expect(r.injection.push("use the new schema", PEER)).toBe(true)
    expect(r.pushed).toHaveLength(1)
    expect(r.pushed[0]?.text).toContain("use the new schema")
    r.emit({ type: "prompt_delivered", promptId: r.pushed[0]?.promptId ?? "" }, makeResultEvent())
    await r.result
    const read = r.entries.find((entry) => entry.kind === "user_prompt")
    expect(read).toMatchObject({ kind: "user_prompt", content: "use the new schema", origin: PEER })
    expect(r.unread).toEqual([])
    expect(r.state.closed).toBe(true)
  })

  test("a message the subagent never read is handed back, and a finished run takes no more", async () => {
    const r = startRun(false)
    await r.whenWorking()
    r.injection.push("use the new schema", PEER)
    r.emit(makeResultEvent())
    await r.result
    expect(r.unread).toEqual([{ content: "use the new schema", origin: PEER }])
    expect(r.injection.push("too late", PEER)).toBe(false)
  })

  test("a kept-alive run takes no pushed messages, so they reach the parent chat instead", async () => {
    const r = startRun(true)
    await r.whenWorking()
    expect(r.injection.push("use the new schema", PEER)).toBe(false)
    expect(r.pushed).toEqual([])
    r.emit(makeResultEvent())
    const started = await r.result
    expect(started.text).toBe("working")
  })
})

describe("buildSubagentProviderRun – Antigravity", () => {
  test("runs the subagent in a sub:runId session with its model and effort, then stops that session", async () => {
    const agent: FakeAcpAgent = new FakeAcpAgent((request) => {
      if (agent.answerSetup(request)) return
      if (request.method === "session/prompt" && request.id !== null) {
        agent.update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "antigravity reply" } })
        agent.respond(request.id, { stopReason: "end_turn", usage: { inputTokens: 10, outputTokens: 5 } })
      }
    })
    const manager = new AntigravityAcpManager({ spawnProcess: () => agent })
    const run = buildSubagentProviderRun(makeArgs({
      subagent: makeSubagent({ provider: "antigravity", model: "gemini-3.8-flash", modelOptions: { reasoningEffort: "low" } }),
      runId: "run-xyz",
      antigravityManager: manager,
    }))

    const result = await run.start(() => {}, () => {})

    expect(result.text).toBe("antigravity reply")
    expect(agent.setConfigCalls()).toEqual(["model=gemini-3.8-flash", "thought_level=low"])
    expect(manager.hasSession("chat-1", "sub:run-xyz")).toBe(false)
    expect(agent.killed).toBe(true)
  })
})
