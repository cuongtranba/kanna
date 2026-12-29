import type { CloudRunView } from "#shared/run-environments/cloud-run.ts"
import { describe, expect, test } from "vite-plus/test"
import { sameChatSnapshotCore, sameFields } from "#shared/equality.ts"
import type { ChatRuntime, ChatSnapshot } from "#shared/types.ts"

function createMinimalChatSnapshot(overrides: Partial<ChatSnapshot> = {}): ChatSnapshot {
  return {
    runtime: {
      chatId: "chat-1",
      projectId: "project-1",
      localPath: "/tmp/project-1",
      title: "Chat",
      status: "idle",
      isDraining: false,
      provider: "claude",
      modelSelection: null,
      planMode: false,
      sessionTokensByProvider: {},
      timings: { activeSessionStartedAt: 0, chatCreatedAt: 0, stateEnteredAt: 0, lastTurnDurationMs: null, derivedAtMs: 0, cumulativeMs: { idle: 0, starting: 0, running: 0, waiting_for_user: 0, failed: 0 } },
      policyOverride: null,
      sessionState: "cold",
      backgroundTasks: [],
      environmentId: "local",
      cloudRun: null,
    },
    queuedMessages: [],
    messages: [],
    history: { hasOlder: false, olderCursor: null, recentLimit: 200 },
    availableProviders: [],
    schedules: {},
    liveScheduleId: null,
    tunnels: {},
    liveTunnelId: null,
    subagentRuns: {},
    loopProgress: { chatId: "c", armed: false, rows: [], rateLimit: null, completed: 0, total: 0 },
    cronJobs: [],
    ...overrides,
  }
}

describe("sameChatSnapshotCore tunnel fields", () => {
  test("returns true when both snapshots have no tunnels", () => {
    const a = createMinimalChatSnapshot()
    const b = createMinimalChatSnapshot()
    expect(sameChatSnapshotCore(a, b)).toBe(true)
  })

  test("returns false when tunnel state differs", () => {
    const a = createMinimalChatSnapshot({
      tunnels: {
        t1: {
          tunnelId: "t1",
          chatId: "chat-1",
          port: 3000,
          state: "proposed",
          url: null,
          error: null,
          proposedAt: 1000,
          activatedAt: null,
          stoppedAt: null,
        },
      },
      liveTunnelId: "t1",
    })
    const b = createMinimalChatSnapshot({
      tunnels: {
        t1: {
          tunnelId: "t1",
          chatId: "chat-1",
          port: 3000,
          state: "active",
          url: "https://example.trycloudflare.com",
          error: null,
          proposedAt: 1000,
          activatedAt: 2000,
          stoppedAt: null,
        },
      },
      liveTunnelId: "t1",
    })
    expect(sameChatSnapshotCore(a, b)).toBe(false)
  })

  test("returns true when tunnel state and all fields match", () => {
    const tunnel = {
      tunnelId: "t1",
      chatId: "chat-1",
      port: 3000,
      state: "active" as const,
      url: "https://example.trycloudflare.com",
      error: null,
      proposedAt: 1000,
      activatedAt: 2000,
      stoppedAt: null,
    }
    const a = createMinimalChatSnapshot({ tunnels: { t1: tunnel }, liveTunnelId: "t1" })
    const b = createMinimalChatSnapshot({ tunnels: { t1: { ...tunnel } }, liveTunnelId: "t1" })
    expect(sameChatSnapshotCore(a, b)).toBe(true)
  })

  test("returns false when liveTunnelId differs", () => {
    const a = createMinimalChatSnapshot({ tunnels: {}, liveTunnelId: "t1" })
    const b = createMinimalChatSnapshot({ tunnels: {}, liveTunnelId: null })
    expect(sameChatSnapshotCore(a, b)).toBe(false)
  })

  test("returns false when a tunnel is added", () => {
    const tunnel = {
      tunnelId: "t1",
      chatId: "chat-1",
      port: 3000,
      state: "stopped" as const,
      url: null,
      error: null,
      proposedAt: 1000,
      activatedAt: null,
      stoppedAt: 3000,
    }
    const a = createMinimalChatSnapshot({ tunnels: {} })
    const b = createMinimalChatSnapshot({ tunnels: { t1: tunnel } })
    expect(sameChatSnapshotCore(a, b)).toBe(false)
  })
})

function createMinimalSubagentRun(overrides: Partial<import("#shared/types.ts").SubagentRunSummary> = {}): import("#shared/types.ts").SubagentRunSummary {
  return {
    runId: "run-1",
    chatId: "chat-1",
    subagentId: "sa-1",
    subagentName: "alpha",
    label: null,
    provider: "claude",
    model: "claude-opus-4-7",
    status: "running",
    parentUserMessageId: "u1",
    parentRunId: null,
    depth: 0,
    startedAt: 1000,
    finishedAt: null,
    finalText: null,
    error: null,
    usage: null,
    entryCount: 0,
    recentEntries: [],
    pendingTool: null,
    ...overrides,
  }
}

describe("sameChatSnapshotCore subagent fields", () => {
  test("returns false when subagent entries grew between snapshots", () => {
    const runA = createMinimalSubagentRun({ entryCount: 0, recentEntries: [] })
    const runB = createMinimalSubagentRun({ entryCount: 1 })
    const a = createMinimalChatSnapshot({ subagentRuns: { "run-1": runA } })
    const b = createMinimalChatSnapshot({ subagentRuns: { "run-1": runB } })
    expect(sameChatSnapshotCore(a, b)).toBe(false)
  })

  test("returns false when run status transitions to completed", () => {
    const a = createMinimalChatSnapshot({
      subagentRuns: { "run-1": createMinimalSubagentRun({ status: "running" }) },
    })
    const b = createMinimalChatSnapshot({
      subagentRuns: { "run-1": createMinimalSubagentRun({ status: "completed", finishedAt: 2000 }) },
    })
    expect(sameChatSnapshotCore(a, b)).toBe(false)
  })

  test("returns false when run count differs (new run added mid-turn)", () => {
    const a = createMinimalChatSnapshot({ subagentRuns: {} })
    const b = createMinimalChatSnapshot({
      subagentRuns: { "run-1": createMinimalSubagentRun() },
    })
    expect(sameChatSnapshotCore(a, b)).toBe(false)
  })

  test("returns false when finalText length changes (streaming text)", () => {
    const a = createMinimalChatSnapshot({
      subagentRuns: { "run-1": createMinimalSubagentRun({ finalText: "Hello" }) },
    })
    const b = createMinimalChatSnapshot({
      subagentRuns: { "run-1": createMinimalSubagentRun({ finalText: "Hello world" }) },
    })
    expect(sameChatSnapshotCore(a, b)).toBe(false)
  })

  test("returns false when pendingTool toolUseId changes", () => {
    const a = createMinimalChatSnapshot({
      subagentRuns: { "run-1": createMinimalSubagentRun({ pendingTool: null }) },
    })
    const b = createMinimalChatSnapshot({
      subagentRuns: {
        "run-1": createMinimalSubagentRun({
          pendingTool: { toolUseId: "tu-1", toolKind: "ask_user_question", input: { questions: [] }, askedAt: 100 } as unknown as import("#shared/types.ts").SubagentRunSummary["pendingTool"],
        }),
      },
    })
    expect(sameChatSnapshotCore(a, b)).toBe(false)
  })

  test("returns true when terminal run is structurally identical", () => {
    const run = createMinimalSubagentRun({ status: "completed", finishedAt: 2000, finalText: "done" })
    const a = createMinimalChatSnapshot({ subagentRuns: { "run-1": run } })
    const b = createMinimalChatSnapshot({ subagentRuns: { "run-1": { ...run } } })
    expect(sameChatSnapshotCore(a, b)).toBe(true)
  })
})

describe("sameChatSnapshotCore loop progress rows", () => {
  function progress(rows: import("#shared/types.ts").LoopRow[]) {
    return createMinimalChatSnapshot({
      loopProgress: { chatId: "c", armed: true, rows, rateLimit: null, completed: 0, total: 0 },
    })
  }

  const doneRow = { runId: "progress:0", label: "chunk one", status: "done" as const, startedAt: 0, finishedAt: null }

  test("identical plan rows dedup", () => {
    expect(sameChatSnapshotCore(progress([doneRow]), progress([doneRow]))).toBe(true)
  })

  test("a reworded plan row is not mistaken for the same row", () => {
    const reworded = { ...doneRow, label: "chunk one (reverted)" }
    expect(sameChatSnapshotCore(progress([doneRow]), progress([reworded]))).toBe(false)
  })

  test("the current step turning from pending to running re-renders", () => {
    const pending = { runId: "next", label: "chunk two", status: "pending" as const, startedAt: 0, finishedAt: null }
    const running = { runId: "r1", label: "chunk two", status: "running" as const, startedAt: 5, finishedAt: null }
    expect(sameChatSnapshotCore(progress([doneRow, pending]), progress([doneRow, running]))).toBe(false)
  })
})

type BeforeAndAfter<T> = { [K in keyof Required<T>]: [before: T[K], after: T[K]] }

const MINIMAL_RUNTIME = createMinimalChatSnapshot().runtime
const TIMINGS = MINIMAL_RUNTIME.timings
const BACKGROUND_TASK: ChatRuntime["backgroundTasks"][number] = { id: "b1", taskType: "local_bash", description: "dev server", startedAt: 0, hasOutput: false }
const QUEUED_MESSAGE: ChatSnapshot["queuedMessages"][number] = { id: "q1", content: "next", attachments: [], createdAt: 0 }
const SCHEDULE: ChatSnapshot["schedules"][string] = { scheduleId: "s1", state: "scheduled", scheduledAt: 5, tz: "UTC", resetAt: 5, detectedAt: 0, prompt: "continue" }
const TUNNEL: ChatSnapshot["tunnels"][string] = { tunnelId: "t1", chatId: "chat-1", port: 3000, state: "active", url: null, error: null, proposedAt: 0, activatedAt: 0, stoppedAt: null }
const CATALOG_ENTRY: ChatSnapshot["availableProviders"][number] = { id: "claude", label: "Claude Code", defaultModel: "m1", supportsPlanMode: true, models: [{ id: "m1", label: "Model 1" }], efforts: [] }
const BINDING: NonNullable<ChatSnapshot["resolvedBindings"]>[number] = { projectId: "p2", projectTitle: "Widgets", worktreePath: "/tmp/p2", role: "additional", projectStatus: "active" }
const LOOP_PROGRESS = createMinimalChatSnapshot().loopProgress
const CRON_JOB: ChatSnapshot["cronJobs"][number] = {
  jobId: "j1", instruction: "check the build", mode: "inline", scheduleText: "every 5 minutes", schedule: { type: "interval", ms: 300_000 },
  paused: false, armedAt: 0, nextFireAt: 5, lastRun: null, recentRuns: [],
}

const SECTION_CHANGES: BeforeAndAfter<Omit<ChatSnapshot, "runtime" | "seq">> = {
  queuedMessages: [[QUEUED_MESSAGE], [{ ...QUEUED_MESSAGE, autoContinue: { scheduleId: "s1" } }]],
  messages: [
    [{ kind: "assistant_text", _id: "e1", createdAt: 0, text: "draft" }],
    [{ kind: "assistant_text", _id: "e1", createdAt: 0, text: "final" }],
  ],
  history: [{ hasOlder: false, olderCursor: null, recentLimit: 200 }, { hasOlder: true, olderCursor: null, recentLimit: 200 }],
  availableProviders: [[CATALOG_ENTRY], [{ ...CATALOG_ENTRY, models: [...CATALOG_ENTRY.models, { id: "m2", label: "Model 2" }] }]],
  schedules: [{ s1: SCHEDULE }, { s1: { ...SCHEDULE, prompt: "continue with the tests" } }],
  liveScheduleId: [null, "s1"],
  tunnels: [{ t1: TUNNEL }, { t1: { ...TUNNEL, url: "https://example.trycloudflare.com" } }],
  liveTunnelId: [null, "t1"],
  resolvedBindings: [[BINDING], [{ ...BINDING, projectStatus: "missing" }]],
  subagentRuns: [{ "run-1": createMinimalSubagentRun() }, { "run-1": createMinimalSubagentRun({ label: "review" }) }],
  loopProgress: [LOOP_PROGRESS, { ...LOOP_PROGRESS, total: 2 }],
  cronJobs: [[CRON_JOB], [{ ...CRON_JOB, paused: true }]],
}

const CLOUD_RUN: CloudRunView = {
  state: "working",
  sessionUrl: "https://claude.ai/code/session_1",
  branch: "kanna/cloud-1",
  startedAt: 1,
  lastPushAt: 1,
}

const RUNTIME_CHANGES: BeforeAndAfter<Omit<ChatRuntime, "timings">> = {
  chatId: ["chat-1", "chat-2"],
  projectId: ["project-1", "project-2"],
  localPath: ["/tmp/a", "/tmp/b"],
  title: ["Chat", "Renamed"],
  status: ["idle", "running"],
  isDraining: [false, true],
  provider: ["claude", "codex"],
  modelSelection: [{ provider: "claude", model: "claude-opus-5-5" }, { provider: "claude", model: "claude-fable-5-2" }],
  planMode: [false, true],
  sessionTokensByProvider: [{}, { claude: "session-1" }],
  policyOverride: [null, { defaultAction: "ask" }],
  sessionState: ["cold", "active"],
  backgroundTasks: [[BACKGROUND_TASK], [{ ...BACKGROUND_TASK, hasOutput: true }]],
  environmentId: ["local", "claude-cloud"],
  cloudRun: [CLOUD_RUN, { ...CLOUD_RUN, state: "ended" }],
}

describe("sameChatSnapshotCore covers every field", () => {
  test.each(Object.entries(SECTION_CHANGES))("a change inside %s is a different snapshot", (field, [before, after]) => {
    expect(sameChatSnapshotCore(createMinimalChatSnapshot({ [field]: before }), createMinimalChatSnapshot({ [field]: after }))).toBe(false)
  })

  test.each(Object.entries(RUNTIME_CHANGES))("a change to runtime.%s is a different snapshot", (field, [before, after]) => {
    const left = createMinimalChatSnapshot({ runtime: { ...MINIMAL_RUNTIME, [field]: before } })
    const right = createMinimalChatSnapshot({ runtime: { ...MINIMAL_RUNTIME, [field]: after } })
    expect(sameChatSnapshotCore(left, right)).toBe(false)
  })

  test("a re-sent snapshot that only moved the clock and the sequence number is the same", () => {
    const left = createMinimalChatSnapshot({ seq: 1 })
    const right = createMinimalChatSnapshot({ seq: 2, runtime: { ...MINIMAL_RUNTIME, timings: { ...TIMINGS, derivedAtMs: 9_000 } } })
    expect(sameChatSnapshotCore(left, right)).toBe(true)
  })
})

describe("sameFields", () => {
  test("compares nested arrays and records structurally", () => {
    const left = { id: "a", tools: ["x", "y"], attachment: { name: "n", size: 1 } }
    const right = { id: "a", tools: ["x", "y"], attachment: { name: "n", size: 1 } }
    expect(sameFields(left, right)).toBe(true)
  })

  test("detects a changed nested value", () => {
    const left = { items: [{ name: "a" }] }
    const right = { items: [{ name: "b" }] }
    expect(sameFields(left, right)).toBe(false)
  })

  test("treats a key present on one side only as a difference", () => {
    const left: { id: string; note?: string } = { id: "a" }
    const right: { id: string; note?: string } = { id: "a", note: "x" }
    expect(sameFields(left, right)).toBe(false)
    expect(sameFields(right, left)).toBe(false)
  })

  test("ignores the listed keys on both sides", () => {
    const left: { id: string; timestamp?: string } = { id: "a", timestamp: "1" }
    const right: { id: string; timestamp?: string } = { id: "a" }
    expect(sameFields(left, right, ["timestamp"])).toBe(true)
  })
})
