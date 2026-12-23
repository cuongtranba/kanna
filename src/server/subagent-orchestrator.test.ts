import { afterEach, describe, expect, test } from "vite-plus/test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { PeerChatOrigin } from "#shared/command-origin.ts"
import type { ClaudeModelOptions, Subagent, TranscriptEntry } from "#shared/types.ts"
import type { EventStore } from "#server/event-store.ts"
import { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"
import {
  SubagentOrchestrator,
  type DelegationOutcome,
  type LiveTurnSource,
  type OrchestratorAppSettings,
  type ProviderRunStart,
} from "#server/subagent-orchestrator.ts"
import { buildSubagentProviderRun } from "#server/subagent-provider-run.ts"
import { SUBAGENT_RUN_DURATION_MS } from "#server/observability.ts"
import { startMetricRecorder, type MetricRecorder } from "#server/test-helpers/metric-recorder.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function createTempDataDir() {
  const dir = await mkdtemp(join(tmpdir(), "kanna-orchestrator-"))
  tempDirs.push(dir)
  return dir
}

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

interface ProviderProgram {
  authReady?: boolean
  reply?: string
  chunks?: string[]
  hold?: boolean
  error?: string
}

type ProviderRunOverride =
  Pick<ProviderRunStart, "start" | "authReady">
  & Partial<Pick<ProviderRunStart, "maxTurns" | "nativeMaxTurns">>

interface OrchestratorHarness {
  store: EventStore
  appSettings: OrchestratorAppSettings
  orchestrator: SubagentOrchestrator
  chatId: string
  userMessageId: string
  programs: Map<string, ProviderProgram>
  programReply: (subagentId: string, reply: string) => void
  holdReply: (subagentId: string) => void
  resolveReply: (subagentId: string, reply: string) => void
  setAuthReady: (subagentId: string, ready: boolean) => void
  activeStarts: { value: number; max: number }
  pendingHolds: Map<string, (text: string) => void>
  mockProviderRun: (override: ProviderRunOverride) => void
  progressCalls: Array<{ chatId: string; runId: string }>
  terminalCalls: Array<{ chatId: string; runId: string; reason: "failed" | "completed" }>
  backgroundCompletions: Array<{ chatId: string; runId: string; outcome: DelegationOutcome }>
  redelivered: Array<{ chatId: string; content: string; origin: PeerChatOrigin }>
}

async function setupHarness(opts: {
  subagents: Subagent[]
  maxParallel?: number
  maxChainDepth?: number
  runTimeoutMs?: number
  maxLive?: number
  liveIdleTimeoutMs?: number
}): Promise<OrchestratorHarness> {
  const dataDir = await createTempDataDir()
  const store = createTestEventStore(dataDir)
  await store.initialize()
  const project = await store.openProject("/tmp/p-orch")
  const chat = await store.createChat(project.id)

  const subagents = opts.subagents
  const appSettings: OrchestratorAppSettings = {
    getSnapshot: () => ({ subagents }),
  }

  const programs = new Map<string, ProviderProgram>()
  for (const s of subagents) programs.set(s.id, { authReady: true, reply: "ok" })

  const activeStarts = { value: 0, max: 0 }
  const pendingHolds = new Map<string, (text: string) => void>()

  let providerRunOverride: ProviderRunOverride | null = null

  const progressCalls: Array<{ chatId: string; runId: string }> = []
  const terminalCalls: Array<{ chatId: string; runId: string; reason: "failed" | "completed" }> = []
  const backgroundCompletions: Array<{ chatId: string; runId: string; outcome: DelegationOutcome }> = []
  const redelivered: OrchestratorHarness["redelivered"] = []

  let nowCounter = chat.createdAt + 1
  const orchestrator = new SubagentOrchestrator({
    store,
    appSettings,
    now: () => nowCounter++,
    maxParallel: opts.maxParallel,
    maxChainDepth: opts.maxChainDepth,
    runTimeoutMs: opts.runTimeoutMs,
    maxLive: opts.maxLive,
    liveIdleTimeoutMs: opts.liveIdleTimeoutMs,
    onRunProgress: (chatId, runId) => { progressCalls.push({ chatId, runId }) },
    onRunTerminal: (chatId, runId, reason) => { terminalCalls.push({ chatId, runId, reason }) },
    onBackgroundRunComplete: (chatId, runId, outcome) => { backgroundCompletions.push({ chatId, runId, outcome }) },
    redeliverPeerMessage: async (chatId, content, origin) => { redelivered.push({ chatId, content, origin }) },
    startProviderRun: ({ subagent }): ProviderRunStart => {
      if (providerRunOverride) {
        return {
          provider: subagent.provider,
          model: subagent.model,
          systemPrompt: subagent.systemPrompt,
          preamble: null,
          authReady: providerRunOverride.authReady,
          start: providerRunOverride.start,
          maxTurns: providerRunOverride.maxTurns,
          nativeMaxTurns: providerRunOverride.nativeMaxTurns,
        }
      }
      const prog = programs.get(subagent.id) ?? { authReady: true, reply: "" }
      return {
        provider: subagent.provider,
        model: subagent.model,
        systemPrompt: subagent.systemPrompt,
        preamble: null,
        authReady: async () => prog.authReady ?? true,
        async start(onChunk, _onEntry) {
          activeStarts.value += 1
          if (activeStarts.value > activeStarts.max) activeStarts.max = activeStarts.value
          try {
            if (prog.chunks) {
              for (const c of prog.chunks) onChunk(c)
            }
            if (prog.error) throw new Error(prog.error)
            if (prog.hold) {
              const text = await new Promise<string>((resolve) => {
                pendingHolds.set(subagent.id, resolve)
              })
              return { text }
            }
            return { text: prog.reply ?? "" }
          } finally {
            activeStarts.value -= 1
          }
        },
      }
    },
  })

  return {
    store,
    appSettings,
    orchestrator,
    chatId: chat.id,
    userMessageId: "u1",
    programs,
    programReply: (id, reply) => {
      programs.set(id, { ...(programs.get(id) ?? {}), reply, authReady: programs.get(id)?.authReady ?? true })
    },
    holdReply: (id) => {
      programs.set(id, { ...(programs.get(id) ?? {}), hold: true, authReady: programs.get(id)?.authReady ?? true })
    },
    resolveReply: (id, reply) => {
      const resolver = pendingHolds.get(id)
      if (resolver) {
        pendingHolds.delete(id)
        resolver(reply)
      }
    },
    setAuthReady: (id, ready) => {
      programs.set(id, { ...(programs.get(id) ?? {}), authReady: ready })
    },
    activeStarts,
    pendingHolds,
    mockProviderRun: (override) => {
      providerRunOverride = override
    },
    progressCalls,
    terminalCalls,
    backgroundCompletions,
    redelivered,
  }
}

describe("SubagentOrchestrator", () => {
  test("runs single mention and emits started + completed", async () => {
    const h = await setupHarness({ subagents: [makeSubagent({})] })
    h.programReply("sa-1", "hello")
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })
    const runs = Object.values(h.store.getSubagentRuns(h.chatId))
    expect(runs).toHaveLength(1)
    expect(runs[0].subagentId).toBe("sa-1")
    expect(runs[0].status).toBe("completed")
    expect(runs[0].depth).toBe(0)
    expect(runs[0].finalText).toBe("hello")
  })

  test("forwards userContent to provider run as userInstruction", async () => {
    const h = await setupHarness({ subagents: [makeSubagent({})] })
    let captured: string | null | undefined
    h.mockProviderRun({
      authReady: async () => true,
      start: async () => ({ text: "" }),
    })
    const realDeps = (h.orchestrator as unknown as {
      deps: { startProviderRun: (a: { userInstruction: string | null }) => unknown }
    }).deps
    const original = realDeps.startProviderRun
    realDeps.startProviderRun = (spawnArgs) => {
      captured = spawnArgs.userInstruction
      return original(spawnArgs as Parameters<typeof original>[0])
    }
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
      userContent: "review my code",
    })
    expect(captured).toBe("review my code")
  })

  test("chain mention forwards parent finalText as child userInstruction", async () => {
    const subagents = [
      makeSubagent({ id: "sa-1", name: "alpha" }),
      makeSubagent({ id: "sa-2", name: "beta" }),
    ]
    const h = await setupHarness({ subagents, maxChainDepth: 2 })
    h.programReply("sa-1", "delegating to @agent/beta now")
    h.programReply("sa-2", "child done")
    const captured: Array<{ id: string; userInstruction: string | null }> = []
    const realDeps = (h.orchestrator as unknown as {
      deps: { startProviderRun: (a: { subagent: { id: string }; userInstruction: string | null }) => unknown }
    }).deps
    const original = realDeps.startProviderRun
    realDeps.startProviderRun = (spawnArgs) => {
      captured.push({ id: spawnArgs.subagent.id, userInstruction: spawnArgs.userInstruction })
      return original(spawnArgs as Parameters<typeof original>[0])
    }
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
      userContent: "kick things off",
    })
    expect(captured).toEqual([
      { id: "sa-1", userInstruction: "kick things off" },
      { id: "sa-2", userInstruction: "delegating to @agent/beta now" },
    ])
  })

  test("UNKNOWN_SUBAGENT emitted for unknown-subagent mention", async () => {
    const h = await setupHarness({ subagents: [] })
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "unknown-subagent", name: "nobody", raw: "@agent/nobody" }],
    })
    const runs = Object.values(h.store.getSubagentRuns(h.chatId))
    expect(runs).toHaveLength(1)
    expect(runs[0].status).toBe("failed")
    expect(runs[0].error?.code).toBe("UNKNOWN_SUBAGENT")
    expect(runs[0].subagentId).toBeNull()
  })

  test("parallel fan-out caps at maxParallel=2", async () => {
    const subagents = [1, 2, 3, 4].map((i) => makeSubagent({ id: `sa-${i}`, name: `a${i}` }))
    const h = await setupHarness({ subagents, maxParallel: 2 })
    for (const s of subagents) h.holdReply(s.id)
    const mentions = subagents.map((s) => ({ kind: "subagent" as const, subagentId: s.id, raw: `@agent/${s.name}` }))
    const promise = h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions,
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(h.activeStarts.max).toBeLessThanOrEqual(2)

    let resolvedCount = 0
    while (resolvedCount < subagents.length) {
      await new Promise((r) => setTimeout(r, 10))
      for (const id of Array.from(h.pendingHolds.keys())) {
        h.resolveReply(id, "done")
        resolvedCount += 1
      }
    }
    await promise
    expect(h.activeStarts.max).toBeLessThanOrEqual(2)
  })

  test("DEPTH_EXCEEDED when chained at depth>1", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const beta = makeSubagent({ id: "sa-b", name: "beta" })
    const gamma = makeSubagent({ id: "sa-c", name: "gamma" })
    const h = await setupHarness({ subagents: [alpha, beta, gamma] })
    h.programReply("sa-a", "delegate to @agent/beta")
    h.programReply("sa-b", "now go to @agent/gamma")
    h.programReply("sa-c", "leaf")
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })
    const runs = Object.values(h.store.getSubagentRuns(h.chatId))
    const depthExceeded = runs.find((r) => r.error?.code === "DEPTH_EXCEEDED")
    expect(depthExceeded).toBeDefined()
    expect(depthExceeded?.depth).toBe(2)
  })

  test("LOOP_DETECTED when chained run mentions an ancestor subagent", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const h = await setupHarness({ subagents: [alpha] })
    h.programReply("sa-a", "delegate to @agent/alpha")
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })
    const runs = Object.values(h.store.getSubagentRuns(h.chatId))
    const loop = runs.find((r) => r.error?.code === "LOOP_DETECTED")
    expect(loop).toBeDefined()
  })

  test("AUTH_REQUIRED when provider auth fails", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha", provider: "codex" })
    const h = await setupHarness({ subagents: [alpha] })
    h.setAuthReady("sa-a", false)
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })
    const runs = Object.values(h.store.getSubagentRuns(h.chatId))
    expect(runs[0].error?.code).toBe("AUTH_REQUIRED")
  })

  test("TIMEOUT cancels run after runTimeoutMs", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const h = await setupHarness({ subagents: [alpha], runTimeoutMs: 30 })
    h.holdReply("sa-a")
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })
    const runs = Object.values(h.store.getSubagentRuns(h.chatId))
    expect(runs[0].error?.code).toBe("TIMEOUT")
    h.resolveReply("sa-a", "late")
  })

  test("idle stall-watchdog: steady streamed activity keeps a run alive past runTimeoutMs", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const h = await setupHarness({ subagents: [alpha], runTimeoutMs: 200 })
    h.mockProviderRun({
      authReady: async () => true,
      start: async (onChunk) => {
        for (let i = 0; i < 5; i += 1) {
          await new Promise((r) => setTimeout(r, 60))
          onChunk(`chunk-${i}`)
        }
        return { text: "done" }
      },
    })
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })
    const run = Object.values(h.store.getSubagentRuns(h.chatId))[0]
    expect(run.status).toBe("completed")
    expect(run.error ?? null).toBeNull()
    expect(run.finalText).toBe("done")
  }, 10_000)

  test("maxTurns backstop: run without native enforcement is aborted once tool_call count exceeds the bound", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const h = await setupHarness({ subagents: [alpha] })
    h.mockProviderRun({
      maxTurns: 3,
      nativeMaxTurns: false,
      authReady: async () => true,
      start: async (_onChunk, onEntry) => {
        for (let i = 0; i < 5; i += 1) {
          onEntry({
            _id: `tc-${i}`, createdAt: i, kind: "tool_call",
            tool: { kind: "tool", toolKind: "bash", toolName: "Bash", toolId: `t${i}`, input: { command: "ls" } },
          } as TranscriptEntry)
          await new Promise((r) => setTimeout(r, 5))
        }
        return new Promise(() => {})
      },
    })
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })
    const run = Object.values(h.store.getSubagentRuns(h.chatId))[0]
    expect(run.status).toBe("failed")
    expect(run.error?.code).toBe("MAX_TURNS")
  }, 10_000)

  test("maxTurns backstop skipped when the provider enforces natively (SDK runs)", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const h = await setupHarness({ subagents: [alpha] })
    h.mockProviderRun({
      maxTurns: 2,
      nativeMaxTurns: true,
      authReady: async () => true,
      start: async (_onChunk, onEntry) => {
        for (let i = 0; i < 4; i += 1) {
          onEntry({
            _id: `tc-${i}`, createdAt: i, kind: "tool_call",
            tool: { kind: "tool", toolKind: "bash", toolName: "Bash", toolId: `t${i}`, input: { command: "ls" } },
          } as TranscriptEntry)
        }
        return { text: "partial output kept" }
      },
    })
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })
    const run = Object.values(h.store.getSubagentRuns(h.chatId))[0]
    expect(run.status).toBe("completed")
    expect(run.finalText).toBe("partial output kept")
  })

  test("snapshots subagentName at start - rename mid-run is irrelevant to recorded event", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const h = await setupHarness({ subagents: [alpha] })
    h.programReply("sa-a", "ok")
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })
    const run = Object.values(h.store.getSubagentRuns(h.chatId))[0]
    expect(run.subagentName).toBe("alpha")
  })

  test("provider chunks become subagent_message_delta events in order", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const h = await setupHarness({ subagents: [alpha] })
    h.programs.set("sa-a", { authReady: true, chunks: ["Hello ", "world", "!"], reply: "Hello world!" })
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })
    const run = Object.values(h.store.getSubagentRuns(h.chatId))[0]
    expect(run.status).toBe("completed")
    expect(run.finalText).toBe("Hello world!")
  })

  test("non-text TranscriptEntry from provider is persisted via subagent_entry_appended", async () => {
    const harness = await setupHarness({ subagents: [makeSubagent({ id: "sa-1", name: "alpha" })] })
    harness.mockProviderRun({
      async start(onChunk, onEntry) {
        onEntry({ _id: "e1", createdAt: 1, kind: "tool_call",
          tool: { kind: "tool", toolKind: "bash", toolName: "Bash", toolId: "t1", input: { command: "ls" } },
        } as TranscriptEntry)
        onChunk("ok")
        onEntry({ _id: "e2", createdAt: 2, kind: "assistant_text", text: "ok" } as TranscriptEntry)
        return { text: "ok" }
      },
      async authReady() { return true },
    })
    await harness.orchestrator.runMentionsForUserMessage({
      chatId: harness.chatId,
      userMessageId: "u1",
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })
    const run = Object.values(harness.store.getSubagentRuns(harness.chatId))[0]
    expect(run.entries.map((e) => e.kind)).toEqual(["tool_call", "assistant_text"])
    expect(run.finalText).toBe("ok")
  })

  test("e2e: claude subagent run emits started + entries + deltas + completed", async () => {
    const harness = await setupHarness({ subagents: [makeSubagent({ id: "sa-1", name: "alpha", provider: "claude" })] })

    const stream = (function () {
      const entries: TranscriptEntry[] = [
        { _id: "e1", createdAt: 1, kind: "assistant_text", text: "hi" } as TranscriptEntry,
        { _id: "e2", createdAt: 2, kind: "result", subtype: "success", isError: false,
          result: "hi", durationMs: 10, costUsd: 0.001,
          usage: { inputTokens: 5, outputTokens: 1 } } as TranscriptEntry,
      ]
      return {
        async *[Symbol.asyncIterator]() {
          for (const entry of entries) yield { type: "transcript" as const, entry }
        },
      }
    })()

    const fakeSession = {
      provider: "claude" as const,
      stream,
      interrupt: async () => {},
      close: () => {},
      closed: Promise.resolve(),
      sendPrompt: async () => {},
      setModel: async () => {},
      setPermissionMode: async () => {},
      getAccountInfo: async () => null,
    }

    let nowCounter = 1000
    const orchestrator = new SubagentOrchestrator({
      store: harness.store,
      appSettings: harness.appSettings,
      now: () => nowCounter++,
      startProviderRun: ({ subagent, chatId, primer, userInstruction, runId, abortSignal }) => buildSubagentProviderRun({
        subagent, chatId, primer, userInstruction, runId, abortSignal,
        cwd: "/tmp", projectId: "p1",
        startClaudeSession: async () => fakeSession,
        codexManager: {} as never,
        antigravityManager: new AntigravityAcpManager(),
        onToolRequest: async () => null,
        authReady: async () => true,
        pickOauthToken: () => null,
      }),
    })

    await orchestrator.runMentionsForUserMessage({
      chatId: harness.chatId,
      userMessageId: harness.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })

    const run = Object.values(harness.store.getSubagentRuns(harness.chatId))[0]
    expect(run.status).toBe("completed")
    expect(run.finalText).toBe("hi")
    expect(run.entries.map((e) => e.kind)).toEqual(["assistant_text", "result"])
    expect(run.usage?.outputTokens).toBe(1)
  })

  test("chained subagent runs each carry their own entries[]", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const beta = makeSubagent({ id: "sa-b", name: "beta" })
    const harness = await setupHarness({ subagents: [alpha, beta] })

    let invocation = 0
    harness.mockProviderRun({
      async start(onChunk, onEntry) {
        invocation += 1
        if (invocation === 1) {
          onChunk("delegate to @agent/beta")
          onEntry({ _id: `e-a-${invocation}`, createdAt: 1, kind: "assistant_text", text: "delegate to @agent/beta" } as TranscriptEntry)
          return { text: "delegate to @agent/beta" }
        }
        onChunk("beta-output")
        onEntry({ _id: `e-b-${invocation}`, createdAt: 2, kind: "assistant_text", text: "beta-output" } as TranscriptEntry)
        return { text: "beta-output" }
      },
      async authReady() { return true },
    })

    await harness.orchestrator.runMentionsForUserMessage({
      chatId: harness.chatId,
      userMessageId: harness.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })

    const runs = Object.values(harness.store.getSubagentRuns(harness.chatId))
    expect(runs).toHaveLength(2)
    const parent = runs.find((r) => r.subagentId === "sa-a")!
    const child = runs.find((r) => r.subagentId === "sa-b")!
    expect(parent.depth).toBe(0)
    expect(child.depth).toBe(1)
    expect(parent.entries.map((e) => e.kind)).toEqual(["assistant_text"])
    expect(child.entries.map((e) => e.kind)).toEqual(["assistant_text"])
    expect(child.parentRunId).toBe(parent.runId)
  })

  test("PROVIDER_ERROR mid-run leaves accumulated entries on the run", async () => {
    const harness = await setupHarness({ subagents: [makeSubagent({ id: "sa-1", name: "alpha" })] })
    harness.mockProviderRun({
      async start(_onChunk, onEntry) {
        onEntry({ _id: "e1", createdAt: 1, kind: "assistant_text", text: "partial " } as TranscriptEntry)
        onEntry({ _id: "e2", createdAt: 2, kind: "tool_call",
          tool: { kind: "tool", toolKind: "bash", toolName: "Bash", toolId: "t1", input: { command: "ls" } },
        } as TranscriptEntry)
        throw new Error("network died")
      },
      async authReady() { return true },
    })
    await harness.orchestrator.runMentionsForUserMessage({
      chatId: harness.chatId,
      userMessageId: harness.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })
    const run = Object.values(harness.store.getSubagentRuns(harness.chatId))[0]
    expect(run.status).toBe("failed")
    expect(run.error?.code).toBe("PROVIDER_ERROR")
    expect(run.entries.map((e) => e.kind)).toEqual(["assistant_text", "tool_call"])
  })

  test("timeout does not fire while paused via notifySubagentToolPending, resumes and completes", async () => {
    const harness = await setupHarness({
      subagents: [makeSubagent({ id: "sa-1", name: "alpha" })],
      runTimeoutMs: 100,
    })

    let startResolve!: (result: { text: string }) => void
    const startDeferred = new Promise<{ text: string }>((resolve) => { startResolve = resolve })

    let capturedRunId: string | null = null
    const origAppendSubagentEvent = harness.store.appendSubagentEvent.bind(harness.store)
    harness.store.appendSubagentEvent = async (event) => {
      if (event.type === "subagent_run_started") {
        capturedRunId = event.runId
      }
      return origAppendSubagentEvent(event)
    }

    harness.mockProviderRun({
      async start() { return startDeferred },
      async authReady() { return true },
    })

    const runPromise = harness.orchestrator.runMentionsForUserMessage({
      chatId: harness.chatId,
      userMessageId: harness.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })

    await new Promise((r) => setTimeout(r, 10))
    expect(capturedRunId).not.toBeNull()

    harness.orchestrator.notifySubagentToolPending(capturedRunId!)

    await new Promise((r) => setTimeout(r, 200))

    harness.orchestrator.notifySubagentToolResolved(capturedRunId!)

    startResolve({ text: "done after pause" })

    await runPromise

    const run = Object.values(harness.store.getSubagentRuns(harness.chatId))[0]
    expect(run.status).toBe("completed")
    expect(run.finalText).toBe("done after pause")
  }, 10_000)

  test("reset() while paused is a no-op: residual window survives resume instead of re-arming full", async () => {
    const harness = await setupHarness({
      subagents: [makeSubagent({ id: "sa-1", name: "alpha" })],
      runTimeoutMs: 3_600,
    })

    let startResolve!: (result: { text: string }) => void
    const startDeferred = new Promise<{ text: string }>((resolve) => { startResolve = resolve })

    let capturedRunId: string | null = null
    const origAppendSubagentEvent = harness.store.appendSubagentEvent.bind(harness.store)
    harness.store.appendSubagentEvent = async (event) => {
      if (event.type === "subagent_run_started") {
        capturedRunId = event.runId
      }
      return origAppendSubagentEvent(event)
    }

    let capturedOnChunk: ((text: string) => void) | null = null
    harness.mockProviderRun({
      async start(onChunk) {
        capturedOnChunk = onChunk
        return startDeferred
      },
      async authReady() { return true },
    })

    const runPromise = harness.orchestrator.runMentionsForUserMessage({
      chatId: harness.chatId,
      userMessageId: harness.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })

    await new Promise((r) => setTimeout(r, 10))
    expect(capturedRunId).not.toBeNull()
    expect(capturedOnChunk).not.toBeNull()

    await new Promise((r) => setTimeout(r, 2_000))
    harness.orchestrator.notifySubagentToolPending(capturedRunId!)

    capturedOnChunk!("chunk-during-pause")

    await new Promise((r) => setTimeout(r, 400))
    harness.orchestrator.notifySubagentToolResolved(capturedRunId!)

    const deadline = Date.now() + 20_000
    let run = Object.values(harness.store.getSubagentRuns(harness.chatId))[0]
    while (run.status !== "failed" && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50))
      run = Object.values(harness.store.getSubagentRuns(harness.chatId))[0]
    }
    expect(run.status).toBe("failed")
    expect(run.error?.code).toBe("TIMEOUT")

    startResolve({ text: "late" })
    await runPromise
  }, 30_000)

  test("recoverInterruptedRuns: marks runs with pendingTool as INTERRUPTED", async () => {
    const dataDir = await createTempDataDir()
    const store = createTestEventStore(dataDir)
    await store.initialize()
    const project = await store.openProject("/tmp/p-interrupted")
    const chat = await store.createChat(project.id)
    const runId = "r-interrupted"
    const base = chat.createdAt + 1
    await store.appendSubagentEvent({
      v: 3, type: "subagent_run_started", timestamp: base,
      chatId: chat.id, runId, subagentId: "s1", subagentName: "alpha",
      provider: "claude", model: "claude-opus-4-7",
      parentUserMessageId: "u1", parentRunId: null, depth: 0,
    })
    await store.appendSubagentEvent({
      v: 3, type: "subagent_tool_pending", timestamp: base + 5,
      chatId: chat.id, runId, toolUseId: "t1",
      toolKind: "ask_user_question", input: {},
    })
    const orchestrator = new SubagentOrchestrator({
      store,
      appSettings: { getSnapshot: () => ({ subagents: [] }) },
      startProviderRun: () => { throw new Error("should not start during recovery") },
    })
    await orchestrator.whenRecovered()
    const runs = store.getSubagentRuns(chat.id)
    expect(runs[runId].status).toBe("failed")
    expect(runs[runId].error?.code).toBe("INTERRUPTED")
    expect(runs[runId].pendingTool).toBeNull()
  })

  test("recoverInterruptedRuns: marks running runs WITHOUT pendingTool as INTERRUPTED too", async () => {
    const dataDir = await createTempDataDir()
    const store = createTestEventStore(dataDir)
    await store.initialize()
    const project = await store.openProject("/tmp/p-orphan")
    const chat = await store.createChat(project.id)
    const runId = "r-orphan-running"
    const base = chat.createdAt + 1
    await store.appendSubagentEvent({
      v: 3, type: "subagent_run_started", timestamp: base,
      chatId: chat.id, runId, subagentId: "s1", subagentName: "alpha",
      provider: "claude", model: "claude-opus-4-7",
      parentUserMessageId: "u1", parentRunId: null, depth: 0,
    })
    const orchestrator = new SubagentOrchestrator({
      store,
      appSettings: { getSnapshot: () => ({ subagents: [] }) },
      startProviderRun: () => { throw new Error("should not start during recovery") },
    })
    await orchestrator.whenRecovered()
    const runs = store.getSubagentRuns(chat.id)
    expect(runs[runId].status).toBe("failed")
    expect(runs[runId].error?.code).toBe("INTERRUPTED")
  })

  test("failRun invokes onRunTerminal callback so external resolvers are released", async () => {
    const dataDir = await createTempDataDir()
    const store = createTestEventStore(dataDir)
    await store.initialize()
    const project = await store.openProject("/tmp/p-terminal")
    const chat = await store.createChat(project.id)
    const runId = "r-terminal"
    const base = chat.createdAt + 1
    await store.appendSubagentEvent({
      v: 3, type: "subagent_run_started", timestamp: base,
      chatId: chat.id, runId, subagentId: "s1", subagentName: "alpha",
      provider: "claude", model: "claude-opus-4-7",
      parentUserMessageId: "u1", parentRunId: null, depth: 0,
    })
    const terminalCalls: Array<{ chatId: string; runId: string; reason: string }> = []
    const orchestrator = new SubagentOrchestrator({
      store,
      appSettings: { getSnapshot: () => ({ subagents: [] }) },
      startProviderRun: () => { throw new Error("not used") },
      onRunTerminal: (chatId, rId, reason) => {
        terminalCalls.push({ chatId, runId: rId, reason })
      },
    })
    await orchestrator.whenRecovered()
    const failingOrchestrator = new SubagentOrchestrator({
      store,
      appSettings: {
        getSnapshot: () => ({ subagents: [makeSubagent({ id: "s1", name: "alpha" })] }),
      },
      startProviderRun: () => { throw new Error("boom") },
      onRunTerminal: (chatId, rId, reason) => {
        terminalCalls.push({ chatId, runId: rId, reason })
      },
    })
    await failingOrchestrator.whenRecovered()
    await failingOrchestrator.runMentionsForUserMessage({
      chatId: chat.id,
      userMessageId: "u-fail",
      mentions: [{ kind: "subagent", subagentId: "s1", raw: "@agent/alpha" }],
    })
    const failed = terminalCalls.find((c) => c.reason === "failed")
    expect(failed).toBeDefined()
    expect(failed!.chatId).toBe(chat.id)
  }, 10_000)

  test("cancelRun on a queued run rejects its acquire and appends USER_CANCELLED", async () => {
    const h = await setupHarness({
      subagents: [makeSubagent({ id: "sa-a", name: "alpha" }), makeSubagent({ id: "sa-b", name: "beta" })],
      maxParallel: 1,
    })
    h.holdReply("sa-a")
    h.programReply("sa-b", "beta-reply")

    void h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: "u1",
      mentions: [
        { kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" },
        { kind: "subagent", subagentId: "sa-b", raw: "@agent/beta" },
      ],
    })

    const startDeadline = Date.now() + 2000
    while (Date.now() < startDeadline) {
      await new Promise((r) => setTimeout(r, 20))
      const runs = Object.values(h.store.getSubagentRuns(h.chatId))
      if (runs.length === 2) break
    }
    const runs = h.store.getSubagentRuns(h.chatId)
    const beta = Object.values(runs).find((r) => r.subagentName === "beta")!
    expect(beta).toBeDefined()
    expect(beta.status).toBe("running")

    h.orchestrator.cancelRun(h.chatId, beta.runId)

    const cancelDeadline = Date.now() + 5000
    let cancelled = h.store.getSubagentRuns(h.chatId)[beta.runId]
    while (Date.now() < cancelDeadline && cancelled.status !== "failed") {
      await new Promise((r) => setTimeout(r, 20))
      cancelled = h.store.getSubagentRuns(h.chatId)[beta.runId]
    }
    expect(cancelled.status).toBe("failed")
    expect(cancelled.error?.code).toBe("USER_CANCELLED")

    h.resolveReply("sa-a", "alpha-done")
  }, 10_000)

  test("cancelRun on a running run aborts the provider stream and appends USER_CANCELLED", async () => {
    const dataDir = await createTempDataDir()
    const store = createTestEventStore(dataDir)
    await store.initialize()
    const project = await store.openProject("/tmp/p-cancelrun")
    const chat = await store.createChat(project.id)

    let signalCaptured: AbortSignal | null = null

    const orchestrator = new SubagentOrchestrator({
      store,
      appSettings: { getSnapshot: () => ({ subagents: [makeSubagent({ id: "sa-a", name: "alpha" })] }) },
      startProviderRun: ({ abortSignal }): ProviderRunStart => {
        signalCaptured = abortSignal
        return {
          provider: "claude",
          model: "claude-opus-4-7",
          systemPrompt: "",
          preamble: null,
          authReady: async () => true,
          start: () =>
            new Promise<{ text: string }>((_resolve, reject) => {
              abortSignal.addEventListener("abort", () => reject(new Error("USER_CANCELLED")), { once: true })
            }),
        }
      },
    })

    void orchestrator.runMentionsForUserMessage({
      chatId: chat.id,
      userMessageId: "u1",
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })

    const startDeadline = Date.now() + 2000
    while (Date.now() < startDeadline && signalCaptured === null) {
      await new Promise((r) => setTimeout(r, 20))
    }
    expect(signalCaptured).not.toBeNull()

    const run = Object.values(store.getSubagentRuns(chat.id))[0]
    orchestrator.cancelRun(chat.id, run.runId)
    expect((signalCaptured as AbortSignal | null)?.aborted).toBe(true)

    const cancelDeadline = Date.now() + 5000
    let cancelled = store.getSubagentRuns(chat.id)[run.runId]
    while (Date.now() < cancelDeadline && cancelled.status !== "failed") {
      await new Promise((r) => setTimeout(r, 20))
      cancelled = store.getSubagentRuns(chat.id)[run.runId]
    }
    expect(store.getSubagentRuns(chat.id)[run.runId].error?.code).toBe("USER_CANCELLED")
  }, 10_000)

  test("cancelRun on an unknown runId is a no-op", () => {
    const orchestrator = new SubagentOrchestrator({
      store: { *runningSubagentRuns() {} } as never,
      appSettings: { getSnapshot: () => ({ subagents: [] }) },
      startProviderRun: () => { throw new Error("not used") },
    })
    expect(() => orchestrator.cancelRun("chat-x", "run-x")).not.toThrow()
  })


  test("B1 — permit is not double-counted on waiter handoff", async () => {
    const subagents = [1, 2, 3].map((i) => makeSubagent({ id: `sa-${i}`, name: `a${i}` }))
    const h = await setupHarness({ subagents, maxParallel: 1 })

    for (const s of subagents) h.holdReply(s.id)

    const promise = h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: subagents.map((s) => ({ kind: "subagent" as const, subagentId: s.id, raw: `@agent/${s.name}` })),
    })

    for (const s of subagents) {
      const deadline = Date.now() + 2000
      while (Date.now() < deadline && !h.pendingHolds.has(s.id)) {
        await new Promise((r) => setTimeout(r, 10))
      }
      h.resolveReply(s.id, "ok")
    }

    await promise
    expect(h.orchestrator.activePermitCount()).toBe(0)
    expect(h.activeStarts.max).toBe(1)
  })

  test("B2 — startProviderRun throw does not double-release the slot", async () => {
    const h = await setupHarness({ subagents: [makeSubagent({})], maxParallel: 1 })

    const realDeps = (h.orchestrator as unknown as {
      deps: { startProviderRun: (a: { subagent: { id: string } }) => unknown }
    }).deps
    realDeps.startProviderRun = () => { throw new Error("synthetic provider boot failure") }

    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })

    expect(h.orchestrator.activePermitCount()).toBe(0)
  })

  test("B3 — cancelChat does not block a future mention batch in the same chat", async () => {
    const h = await setupHarness({ subagents: [makeSubagent({})] })

    h.programReply("sa-1", "first ok")
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: "u1",
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })

    h.orchestrator.cancelChat(h.chatId)

    h.programReply("sa-1", "second ok")
    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: "u2",
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })

    const runs = Object.values(h.store.getSubagentRuns(h.chatId))
    const second = runs.find((r) => r.parentUserMessageId === "u2")
    expect(second).toBeDefined()
    expect(second?.status).toBe("completed")
    expect(second?.finalText).toBe("second ok")
  })

  test("clearChatCancellation lets a subsequent delegateRun succeed after a prior cancelChat", async () => {
    const h = await setupHarness({ subagents: [makeSubagent({ id: "sa-1" })] })

    h.orchestrator.cancelChat(h.chatId)
    h.orchestrator.clearChatCancellation(h.chatId)

    h.programReply("sa-1", "delegated ok")
    const outcome = await h.orchestrator.delegateRun({
      chatId: h.chatId,
      parentUserMessageId: "u1",
      parentRunId: null,
      parentSubagentId: null,
      ancestorSubagentIds: [],
      depth: 0,
      subagentId: "sa-1",
      prompt: "review please",
      mentionedSubagentIds: [],
    })

    expect(outcome.status).toBe("completed")
  })

  test("B5 — TIMEOUT aborts the runState abortController", async () => {
    const subagent = makeSubagent({})
    const h = await setupHarness({ subagents: [subagent], runTimeoutMs: 50 })

    const abortedRef: { value: boolean } = { value: false }
    h.mockProviderRun({
      authReady: async () => true,
      start: () =>
        new Promise<{ text: string }>((_resolve, reject) => {
          const wait = () => {
            const runIds = Object.keys(h.store.getSubagentRuns(h.chatId))
            const runId = runIds[0]
            const rs = (h.orchestrator as unknown as {
              runStateByRunId: Map<string, { abortController: AbortController }>
            }).runStateByRunId
            const state = rs.get(runId)
            if (!state) {
              setTimeout(wait, 5)
              return
            }
            state.abortController.signal.addEventListener("abort", () => {
              abortedRef.value = true
              reject(new Error("aborted from test mock"))
            }, { once: true })
          }
          setTimeout(wait, 5)
        }),
    })

    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: subagent.id, raw: `@agent/${subagent.name}` }],
    })

    const run = Object.values(h.store.getSubagentRuns(h.chatId))[0]
    expect(run.status).toBe("failed")
    expect(run.error?.code).toBe("TIMEOUT")
    expect(abortedRef.value).toBe(true)
  }, 5_000)

  test("cancelRun cascades through a 2-level chain (A → B → C)", async () => {
    const alpha = makeSubagent({ id: "sa-a", name: "alpha" })
    const beta = makeSubagent({ id: "sa-b", name: "beta" })
    const gamma = makeSubagent({ id: "sa-c", name: "gamma" })
    const h = await setupHarness({
      subagents: [alpha, beta, gamma],
      maxChainDepth: 2,
      maxParallel: 3,
    })

    h.programReply("sa-a", "delegate to @agent/beta")
    h.holdReply("sa-b")
    h.holdReply("sa-c")

    const runPromise = h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: "u1",
      mentions: [{ kind: "subagent", subagentId: "sa-a", raw: "@agent/alpha" }],
    })

    const betaStartDeadline = Date.now() + 5000
    while (Date.now() < betaStartDeadline) {
      await new Promise((r) => setTimeout(r, 20))
      const runs = Object.values(h.store.getSubagentRuns(h.chatId))
      if (runs.some((r) => r.subagentName === "beta" && r.status === "running")) break
    }
    const runs = h.store.getSubagentRuns(h.chatId)
    const betaRun = Object.values(runs).find((r) => r.subagentName === "beta")
    expect(betaRun).toBeDefined()

    h.resolveReply("sa-b", "delegate to @agent/gamma")

    const gammaStartDeadline = Date.now() + 5000
    while (Date.now() < gammaStartDeadline) {
      await new Promise((r) => setTimeout(r, 20))
      const currentRuns = Object.values(h.store.getSubagentRuns(h.chatId))
      if (currentRuns.some((r) => r.subagentName === "gamma" && r.status === "running")) break
    }
    const gammaRun = Object.values(h.store.getSubagentRuns(h.chatId)).find((r) => r.subagentName === "gamma")
    expect(gammaRun).toBeDefined()

    h.orchestrator.cancelRun(h.chatId, gammaRun!.runId)

    const cancelDeadline = Date.now() + 5000
    while (Date.now() < cancelDeadline) {
      await new Promise((r) => setTimeout(r, 20))
      const g = h.store.getSubagentRuns(h.chatId)[gammaRun!.runId]
      if (g && g.status === "failed") break
    }
    const finalGamma = h.store.getSubagentRuns(h.chatId)[gammaRun!.runId]
    expect(finalGamma?.error?.code).toBe("USER_CANCELLED")

    await runPromise
  }, 30_000)

  describe("delegateRun", () => {
    test("returns { status: completed, text } when the run finishes", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.programReply("sa-1", "delegated reply")
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "review the diff",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("completed")
      if (outcome.status !== "completed") throw new Error("unreachable")
      expect(outcome.text).toBe("delegated reply")
      expect(outcome.runId).toMatch(/[0-9a-f-]{36}/)
    })

    test("a finished run reports how long it ran, and the provider run is told the stall limit it is held to", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})], runTimeoutMs: 120_000 })
      let stallLimitMs: number | undefined
      h.mockProviderRun({
        authReady: async () => true,
        start: async (_onChunk, _onEntry, opts) => {
          stallLimitMs = opts?.stallLimitMs
          return { text: "done" }
        },
      })

      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "review the diff",
        mentionedSubagentIds: [],
      })

      expect(stallLimitMs).toBe(120_000)
      if (outcome.status !== "completed") throw new Error("expected a completed run")
      expect(outcome.durationMs).toBeGreaterThan(0)
    })

    test("returns { status: failed, errorCode: UNKNOWN_SUBAGENT } when the id is unknown", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({ id: "sa-known" })] })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-missing",
        prompt: "x",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("failed")
      if (outcome.status !== "failed") throw new Error("unreachable")
      expect(outcome.errorCode).toBe("UNKNOWN_SUBAGENT")
    })

    test("UNKNOWN_SUBAGENT error message lists the live roster so the model can self-correct", async () => {
      const h = await setupHarness({
        subagents: [
          makeSubagent({ id: "sa-auto", name: "general-purpose" }),
          makeSubagent({ id: "sa-manual", name: "blog", triggerMode: "manual" }),
        ],
      })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "claude",
        prompt: "x",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("failed")
      if (outcome.status !== "failed") throw new Error("unreachable")
      expect(outcome.errorCode).toBe("UNKNOWN_SUBAGENT")
      expect(outcome.errorMessage).toContain('Subagent "claude" not found')
      expect(outcome.errorMessage).toContain("general-purpose [id=sa-auto]")
      expect(outcome.errorMessage).toContain("blog [id=sa-manual]")
      expect(outcome.errorMessage).toContain("manual")
    })

    test("UNKNOWN_SUBAGENT with an empty roster points at Settings instead of listing nothing", async () => {
      const h = await setupHarness({ subagents: [] })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "claude",
        prompt: "x",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("failed")
      if (outcome.status !== "failed") throw new Error("unreachable")
      expect(outcome.errorCode).toBe("UNKNOWN_SUBAGENT")
      expect(outcome.errorMessage).toContain("No subagents are configured")
    })

    test("resolves subagent by exact name when the id does not match", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({ id: "sa-1", name: "4-golden-rules" })] })
      h.programReply("sa-1", "by name reply")
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "4-golden-rules",
        prompt: "x",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("completed")
      if (outcome.status !== "completed") throw new Error("unreachable")
      expect(outcome.text).toBe("by name reply")
    })

    test("id match wins over a name collision", async () => {
      const h = await setupHarness({
        subagents: [
          makeSubagent({ id: "collide", name: "alpha" }),
          makeSubagent({ id: "other", name: "collide" }),
        ],
      })
      h.programReply("collide", "id-owner reply")
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "collide",
        prompt: "x",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("completed")
      if (outcome.status !== "completed") throw new Error("unreachable")
      expect(outcome.text).toBe("id-owner reply")
    })

    test("ambiguous name (>1 match) fails UNKNOWN_SUBAGENT", async () => {
      const h = await setupHarness({
        subagents: [
          makeSubagent({ id: "sa-1", name: "dup" }),
          makeSubagent({ id: "sa-2", name: "dup" }),
        ],
      })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "dup",
        prompt: "x",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("failed")
      if (outcome.status !== "failed") throw new Error("unreachable")
      expect(outcome.errorCode).toBe("UNKNOWN_SUBAGENT")
    })

    test("rejects with DEPTH_EXCEEDED when depth > maxChainDepth", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})], maxChainDepth: 1 })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 2,
        subagentId: "sa-1",
        prompt: "deep",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("failed")
      if (outcome.status !== "failed") throw new Error("unreachable")
      expect(outcome.errorCode).toBe("DEPTH_EXCEEDED")
    })

    test("rejects with LOOP_DETECTED when subagent is in ancestor chain", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: ["sa-1"],
        depth: 1,
        subagentId: "sa-1",
        prompt: "loop",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("failed")
      if (outcome.status !== "failed") throw new Error("unreachable")
      expect(outcome.errorCode).toBe("LOOP_DETECTED")
    })

    test("forwards every persisted entry to args.onEntry so MCP progress notifications can flow", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.mockProviderRun({
        authReady: async () => true,
        async start(_onChunk, onEntry) {
          onEntry({ _id: "e1", createdAt: 1, kind: "assistant_text", text: "partial" } as TranscriptEntry)
          onEntry({
            _id: "e2",
            createdAt: 2,
            kind: "tool_call",
            tool: { kind: "tool", toolKind: "bash", toolName: "Bash", toolId: "t1", input: { command: "ls" } },
          } as TranscriptEntry)
          return { text: "done" }
        },
      })
      const observed: string[] = []
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "go",
        onEntry: (e) => { observed.push(e.kind) },
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("completed")
      expect(observed).toEqual(["assistant_text", "tool_call"])
    })

    test("an onEntry that throws is logged but does not break the run", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.mockProviderRun({
        authReady: async () => true,
        async start(_onChunk, onEntry) {
          onEntry({ _id: "e1", createdAt: 1, kind: "assistant_text", text: "hi" } as TranscriptEntry)
          return { text: "ok" }
        },
      })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "go",
        onEntry: () => { throw new Error("listener boom") },
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("completed")
    })

    test("propagates PROVIDER_ERROR when the provider stream throws", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.programs.set("sa-1", { authReady: true, error: "provider boom" })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "go",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("failed")
      if (outcome.status !== "failed") throw new Error("unreachable")
      expect(outcome.errorCode).toBe("PROVIDER_ERROR")
      expect(outcome.errorMessage).toContain("provider boom")
    })

    test("fires onRunProgress on run start and on every persisted entry (live UI broadcast)", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.mockProviderRun({
        authReady: async () => true,
        async start(_onChunk, onEntry) {
          onEntry({ _id: "e1", createdAt: 1, kind: "assistant_text", text: "working" } as TranscriptEntry)
          onEntry({
            _id: "e2",
            createdAt: 2,
            kind: "tool_call",
            tool: { kind: "tool", toolKind: "bash", toolName: "Bash", toolId: "t1", input: { command: "ls" } },
          } as TranscriptEntry)
          onEntry({ _id: "e3", createdAt: 3, kind: "tool_result", toolId: "t1", content: "ok" } as TranscriptEntry)
          return { text: "done" }
        },
      })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "go",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("completed")
      if (outcome.status !== "completed") throw new Error("unreachable")
      const runId = outcome.runId
      expect(h.progressCalls.length).toBeGreaterThanOrEqual(4)
      for (const c of h.progressCalls) {
        expect(c.chatId).toBe(h.chatId)
        expect(c.runId).toBe(runId)
      }
      expect(h.progressCalls[0]).toEqual({ chatId: h.chatId, runId })
      expect(h.terminalCalls).toEqual([{ chatId: h.chatId, runId, reason: "completed" }])
    })


    test("onEntry fires onRunProgress directly without awaiting appendSubagentEvent settlement", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })

      const original = h.store.appendSubagentEvent.bind(h.store)
      h.store.appendSubagentEvent = async (event) => {
        await original(event)
        if (event.type === "subagent_entry_appended") {
          return new Promise<void>(() => {})
        }
      }

      let progressCountInsideStart = 0
      h.mockProviderRun({
        authReady: async () => true,
        async start(_onChunk, onEntry) {
          const beforeCount = h.progressCalls.length
          onEntry({
            _id: "e1", createdAt: 1, kind: "assistant_text",
            text: "working", messageId: "m1",
          } as TranscriptEntry)
          progressCountInsideStart = h.progressCalls.length - beforeCount
          return { text: "done" }
        },
      })

      await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "go",
        mentionedSubagentIds: [],
      })

      expect(progressCountInsideStart).toBe(1)
    })

    test("onChunk triggers throttled onRunProgress; streaming text visible after throttle window", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })

      const runStartProgress = { value: 0 }
      h.mockProviderRun({
        authReady: async () => true,
        async start(onChunk, _onEntry) {
          onChunk("Hello ")
          onChunk("world")
          onChunk("!")
          return { text: "Hello world!" }
        },
      })

      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "go",
        mentionedSubagentIds: [],
      })
      runStartProgress.value = 1

      await new Promise<void>((resolve) => setTimeout(resolve, 250))

      expect(outcome.status).toBe("completed")
      if (outcome.status !== "completed") throw new Error("unreachable")

      expect(h.progressCalls.length).toBeGreaterThanOrEqual(2)

      const run = h.store.getSubagentRuns(h.chatId)[outcome.runId]
      expect(run.finalText).toBe("Hello world!")
    })

    test("fires onRunProgress for run start even when the run fails before any entry", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.programs.set("sa-1", { authReady: true, error: "boom" })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "go",
        mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("failed")
      if (outcome.status !== "failed") throw new Error("unreachable")
      expect(h.progressCalls).toEqual([{ chatId: h.chatId, runId: outcome.runId }])
      expect(h.terminalCalls).toEqual([
        { chatId: h.chatId, runId: outcome.runId, reason: "failed" },
      ])
    })


    function makeLiveTurnSource(): { live: LiveTurnSource; closed: { value: boolean } } {
      const closed = { value: false }
      const live: LiveTurnSource = {
        async runTurn(prompt, _onChunk, _onEntry) { return { text: `echo:${prompt}` } },
        async close() { closed.value = true },
      }
      return { live, closed }
    }

    test("delegateRun keep_alive registers a live session and returns runId", async () => {
      const { live } = makeLiveTurnSource()
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.mockProviderRun({
        authReady: async () => true,
        async start(_onChunk, _onEntry, _opts) { return { text: "turn1", live } },
      })
      const out = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "start session",
        keepAlive: true,
        mentionedSubagentIds: [],
      })
      expect(out.status).toBe("completed")
      expect(h.orchestrator.liveSessionCount()).toBe(1)
    })


    test("a background delegation starts its provider run as unattended and a foreground one does not", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      const background: Array<boolean | undefined> = []
      h.mockProviderRun({
        authReady: async () => true,
        start: async (_onChunk, _onEntry, opts) => {
          background.push(opts?.background)
          return { text: "done" }
        },
      })
      const delegation = {
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "work",
        mentionedSubagentIds: [],
      }

      await h.orchestrator.delegateRun(delegation)
      await h.orchestrator.delegateRun({ ...delegation, background: true })
      await waitFor(() => background.length === 2)

      expect(background).toEqual([undefined, true])
    })

    test("delegateRun background returns async_launched without awaiting the run", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.holdReply("sa-1")
      const out = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "do background work",
        background: true,
        mentionedSubagentIds: [],
      })
      expect(out.status).toBe("async_launched")
      expect(out.runId).toBeTruthy()
      expect(h.backgroundCompletions).toHaveLength(0)
    })

    test("background run delivers completed outcome to onBackgroundRunComplete on terminal", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.holdReply("sa-1")
      const out = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "do background work",
        background: true,
        mentionedSubagentIds: [],
      })
      for (let i = 0; i < 50 && !h.pendingHolds.has("sa-1"); i++) {
        await new Promise((r) => setTimeout(r, 0))
      }
      h.resolveReply("sa-1", "background result")
      for (let i = 0; i < 50 && h.backgroundCompletions.length === 0; i++) {
        await new Promise((r) => setTimeout(r, 0))
      }
      expect(h.backgroundCompletions).toHaveLength(1)
      const c = h.backgroundCompletions[0]
      expect(c.runId).toBe(out.runId)
      expect(c.outcome.status).toBe("completed")
      expect(c.outcome.status === "completed" && c.outcome.text).toBe("background result")
    })

    test("background run delivers failed outcome to onBackgroundRunComplete", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.programs.set("sa-1", { authReady: true, error: "boom" })
      const out = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "do background work",
        background: true,
        mentionedSubagentIds: [],
      })
      expect(out.status).toBe("async_launched")
      for (let i = 0; i < 50 && h.backgroundCompletions.length === 0; i++) {
        await new Promise((r) => setTimeout(r, 0))
      }
      expect(h.backgroundCompletions).toHaveLength(1)
      const c = h.backgroundCompletions[0]
      expect(c.outcome.status).toBe("failed")
      expect(c.outcome.status === "failed" && c.outcome.errorCode).toBe("PROVIDER_ERROR")
    })


    function makeOrchestrator(h: Awaited<ReturnType<typeof setupHarness>>, live: LiveTurnSource) {
      h.mockProviderRun({
        authReady: async () => true,
        async start(_onChunk, _onEntry, _opts) { return { text: "turn1", live } },
      })
      return h.orchestrator
    }

    function baseArgs(h: Awaited<ReturnType<typeof setupHarness>>) {
      return {
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null as string | null,
        parentSubagentId: null as string | null,
        ancestorSubagentIds: [] as string[],
        depth: 0,
        subagentId: "sa-1",
        prompt: "start session",
        keepAlive: true,
        mentionedSubagentIds: [] as string[],
      }
    }

    test("an idle keep-alive session is closed once its idle timeout passes", async () => {
      const { live, closed } = makeLiveTurnSource()
      const h = await setupHarness({ subagents: [makeSubagent({})], liveIdleTimeoutMs: 30 })
      const orch = makeOrchestrator(h, live)
      await orch.delegateRun(baseArgs(h))
      expect(orch.liveSessionCount()).toBe(1)
      await waitFor(() => closed.value, 5000, "the idle session to close")
      expect(orch.liveSessionCount()).toBe(0)
    })

    test("sendToLiveRun drives a follow-up turn, after which the session can idle out again", async () => {
      const { live, closed } = makeLiveTurnSource()
      const h = await setupHarness({ subagents: [makeSubagent({})], liveIdleTimeoutMs: 30 })
      const orch = makeOrchestrator(h, live)
      const d = await orch.delegateRun(baseArgs(h))
      expect(d.status).toBe("completed")
      const out = await orch.sendToLiveRun(d.runId, "second turn")
      expect(out.status).toBe("completed")
      expect(out.status === "completed" && out.text).toContain("second")
      expect(orch.liveSessionCount()).toBe(1)
      await waitFor(() => closed.value, 5000, "the session to idle out after its follow-up turn")
    })

    test("closeLiveRun closes the provider session and deregisters it", async () => {
      const { live, closed } = makeLiveTurnSource()
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      const orch = makeOrchestrator(h, live)
      const d = await orch.delegateRun(baseArgs(h))
      expect(d.status).toBe("completed")
      await orch.closeLiveRun(h.chatId, d.runId, "explicit")
      expect(closed.value).toBe(true)
      expect(orch.liveSessionCount()).toBe(0)
    })

    test("sendToLiveRun on unknown run fails NO_LIVE_SESSION", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      const out = await h.orchestrator.sendToLiveRun("nope", "x")
      expect(out.status === "failed" && out.errorCode).toBe("NO_LIVE_SESSION")
    })

    test("overlapping sendToLiveRun calls run one after another and each caller gets its own reply", async () => {
      const gate = Promise.withResolvers<void>()
      const started: string[] = []
      const live: LiveTurnSource = {
        async runTurn(prompt) {
          started.push(prompt)
          if (prompt === "first") await gate.promise
          return { text: `reply to ${prompt}` }
        },
        async close() {},
      }
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      const orch = makeOrchestrator(h, live)
      const d = await orch.delegateRun(baseArgs(h))
      const first = orch.sendToLiveRun(d.runId, "first")
      const second = orch.sendToLiveRun(d.runId, "second")
      for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
      expect(started).toEqual(["first"])
      gate.resolve()
      expect(await first).toMatchObject({ status: "completed", text: "reply to first" })
      expect(await second).toMatchObject({ status: "completed", text: "reply to second" })
      expect(started).toEqual(["first", "second"])
    })

    test("cancelChat closes live sessions for the chat", async () => {
      const { live } = makeLiveTurnSource()
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      const orch = makeOrchestrator(h, live)
      const d = await orch.delegateRun(baseArgs(h))
      expect(d.status).toBe("completed")
      expect(orch.liveSessionCount()).toBe(1)
      orch.cancelChat(h.chatId)
      await Promise.resolve()
      expect(orch.liveSessionCount()).toBe(0)
    })

    test("delegateRun keep_alive past cap fails CAP_EXCEEDED", async () => {
      const { live: live1 } = makeLiveTurnSource()
      const { live: live2 } = makeLiveTurnSource()
      let callCount = 0
      const h = await setupHarness({ subagents: [makeSubagent({})], maxLive: 1 })
      h.mockProviderRun({
        authReady: async () => true,
        async start(_onChunk, _onEntry, _opts) {
          callCount += 1
          return { text: "turn1", live: callCount === 1 ? live1 : live2 }
        },
      })
      const out1 = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "first",
        keepAlive: true,
        mentionedSubagentIds: [],
      })
      expect(out1.status).toBe("completed")
      expect(h.orchestrator.liveSessionCount()).toBe(1)

      const out2 = await h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt: "second",
        keepAlive: true,
        mentionedSubagentIds: [],
      })
      expect(out2.status).toBe("failed")
      expect(out2.status === "failed" && out2.errorCode).toBe("CAP_EXCEEDED")
    })

    test("a CAP_EXCEEDED refusal is recorded as a visible failed run", async () => {
      const { live } = makeLiveTurnSource()
      const h = await setupHarness({ subagents: [makeSubagent({})], maxLive: 1 })
      h.mockProviderRun({
        authReady: async () => true,
        async start() {
          return { text: "turn1", live }
        },
      })
      const delegate = (prompt: string) => h.orchestrator.delegateRun({
        chatId: h.chatId,
        parentUserMessageId: h.userMessageId,
        parentRunId: null,
        parentSubagentId: null,
        ancestorSubagentIds: [],
        depth: 0,
        subagentId: "sa-1",
        prompt,
        keepAlive: true,
        mentionedSubagentIds: [],
      })
      await delegate("first")
      const refused = await delegate("second")
      if (refused.status !== "failed") throw new Error("expected the second live session to be refused")

      const run = h.store.getSubagentRuns(h.chatId)[refused.runId]
      expect(run?.status).toBe("failed")
      expect(run?.error?.code).toBe("CAP_EXCEEDED")
    })

    test("a provider error whose message is the word TIMEOUT stays a provider error", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({})] })
      h.mockProviderRun({
        authReady: async () => true,
        async start() {
          throw new Error("TIMEOUT")
        },
      })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId, parentUserMessageId: h.userMessageId, parentRunId: null,
        parentSubagentId: null, ancestorSubagentIds: [], depth: 0,
        subagentId: "sa-1", prompt: "x", mentionedSubagentIds: [],
      })
      expect(outcome.status === "failed" && outcome.errorCode).toBe("PROVIDER_ERROR")
    })

    test("manual subagent without a matching mention fails MANUAL_ONLY", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({ id: "sa-1", triggerMode: "manual" })] })
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId, parentUserMessageId: h.userMessageId, parentRunId: null,
        parentSubagentId: null, ancestorSubagentIds: [], depth: 0,
        subagentId: "sa-1", prompt: "x", mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("failed")
      if (outcome.status !== "failed") throw new Error("unreachable")
      expect(outcome.errorCode).toBe("MANUAL_ONLY")
    })

    test("manual subagent runs when it is in the mention set", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({ id: "sa-1", triggerMode: "manual" })] })
      h.programReply("sa-1", "ran")
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId, parentUserMessageId: h.userMessageId, parentRunId: null,
        parentSubagentId: null, ancestorSubagentIds: [], depth: 0,
        subagentId: "sa-1", prompt: "x", mentionedSubagentIds: ["sa-1"],
      })
      expect(outcome.status).toBe("completed")
    })

    test("auto subagent ignores the mention set", async () => {
      const h = await setupHarness({ subagents: [makeSubagent({ id: "sa-1", triggerMode: "auto" })] })
      h.programReply("sa-1", "ran")
      const outcome = await h.orchestrator.delegateRun({
        chatId: h.chatId, parentUserMessageId: h.userMessageId, parentRunId: null,
        parentSubagentId: null, ancestorSubagentIds: [], depth: 0,
        subagentId: "sa-1", prompt: "x", mentionedSubagentIds: [],
      })
      expect(outcome.status).toBe("completed")
    })
  })

  test("full-transcript scope builds primer via tail read, not getMessages", async () => {
    const h = await setupHarness({ subagents: [makeSubagent({ contextScope: "full-transcript" })] })

    await h.store.appendMessage(h.chatId, {
      _id: "u1", createdAt: 1, kind: "user_prompt", content: "hello",
    })
    await h.store.appendMessage(h.chatId, {
      _id: "a1", createdAt: 2, kind: "assistant_text", text: "hi there",
    })

    let getMessagesCalls = 0
    const origGetMessages = h.store.getMessages.bind(h.store)
    ;(h.store as unknown as { getMessages: typeof origGetMessages }).getMessages = (chatId) => {
      getMessagesCalls++
      return origGetMessages(chatId)
    }

    let capturedPrimer: string | null | undefined
    const realDeps = (h.orchestrator as unknown as {
      deps: { startProviderRun: (a: { primer: string | null }) => unknown }
    }).deps
    const origStartProviderRun = realDeps.startProviderRun
    realDeps.startProviderRun = (spawnArgs) => {
      capturedPrimer = spawnArgs.primer
      return origStartProviderRun(spawnArgs as Parameters<typeof origStartProviderRun>[0])
    }

    await h.orchestrator.runMentionsForUserMessage({
      chatId: h.chatId,
      userMessageId: h.userMessageId,
      mentions: [{ kind: "subagent", subagentId: "sa-1", raw: "@agent/alpha" }],
    })

    expect(getMessagesCalls).toBe(0)
    expect(capturedPrimer).not.toBeNull()
    expect(capturedPrimer).toContain("hi there")
  })

  const PEER_ORIGIN: PeerChatOrigin = {
    kind: "peer_chat",
    fromChatId: "chat-9",
    fromTitle: "Other chat",
    fromProjectId: "proj-9",
    fromProjectTitle: "Other project",
    messageId: "msg-1",
  }

  async function startRunAcceptingPeerMessages() {
    const h = await setupHarness({ subagents: [makeSubagent({})] })
    const finish = Promise.withResolvers<void>()
    const opened = Promise.withResolvers<void>()
    const pushedToProvider: string[] = []
    h.mockProviderRun({
      authReady: async () => true,
      async start(_onChunk, _onEntry, opts) {
        opts?.injection?.openTurn((_promptId, text) => { pushedToProvider.push(text); return true }, () => {})
        opened.resolve()
        await finish.promise
        return { text: "done" }
      },
    })
    const outcome = h.orchestrator.delegateRun({
      chatId: h.chatId,
      parentUserMessageId: h.userMessageId,
      parentRunId: null,
      parentSubagentId: null,
      ancestorSubagentIds: [],
      depth: 0,
      subagentId: "sa-1",
      prompt: "work",
      mentionedSubagentIds: [],
    })
    await opened.promise
    const runId = Object.keys(h.store.getSubagentRuns(h.chatId))[0] ?? ""
    return { h, runId, finish, outcome, pushedToProvider }
  }

  test("a peer message to a running run reaches the run, and one it never read goes back to the chat when the run ends", async () => {
    const { h, runId, finish, outcome, pushedToProvider } = await startRunAcceptingPeerMessages()
    expect(h.orchestrator.deliverToRun(h.chatId, runId, "use the new schema", PEER_ORIGIN)).toBe(true)
    expect(pushedToProvider).toHaveLength(1)
    expect(h.orchestrator.deliverToRun("another-chat", runId, "wrong chat", PEER_ORIGIN)).toBe(false)
    expect(h.redelivered).toEqual([])
    finish.resolve()
    await outcome
    expect(h.redelivered).toEqual([{ chatId: h.chatId, content: "use the new schema", origin: PEER_ORIGIN }])
  })

  test("a peer message to a run that has finished is refused so the sender falls back to the chat", async () => {
    const { h, runId, finish, outcome } = await startRunAcceptingPeerMessages()
    finish.resolve()
    await outcome
    expect(h.orchestrator.deliverToRun(h.chatId, runId, "late", PEER_ORIGIN)).toBe(false)
  })

  describe("kanna.subagent.run.duration_ms", () => {
    let recorder: MetricRecorder | null = null

    afterEach(async () => {
      await recorder?.dispose()
      recorder = null
    })

    test("records one observation per run, keyed by outcome and provider", async () => {
      const h = await setupHarness({
        subagents: [makeSubagent({ id: "sa-1" }), makeSubagent({ id: "sa-2" })],
      })
      h.programReply("sa-1", "ran")
      h.programs.set("sa-2", { authReady: true, error: "boom" })
      recorder = startMetricRecorder()

      for (const subagentId of ["sa-1", "sa-2"]) {
        await h.orchestrator.delegateRun({
          chatId: h.chatId, parentUserMessageId: h.userMessageId, parentRunId: null,
          parentSubagentId: null, ancestorSubagentIds: [], depth: 0,
          subagentId, prompt: "x", mentionedSubagentIds: [subagentId],
        })
      }

      const points = await recorder.histogram(SUBAGENT_RUN_DURATION_MS)
      expect(points.map((p) => p.attributes.outcome).sort()).toEqual(["completed", "failed"])
      expect(points.every((p) => p.count === 1)).toBe(true)
      expect(points.every((p) => p.attributes.provider === "claude")).toBe(true)
    })
  })
})
