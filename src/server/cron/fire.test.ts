import { describe, expect, test } from "vite-plus/test"
import type { AgentProvider, ChatAttachment, QueuedChatMessage, TranscriptEntry } from "#shared/types.ts"
import { chatAutomationEnvelope, type ChatAutomationEvent } from "#server/auto-continue/events.ts"
import { parseCronCommand } from "#shared/cron/parse-command.ts"
import { REPORT_PROBLEM_TOOL_NAME } from "#shared/harness-problem.ts"
import type { SendMessageOptions } from "#server/claude-turn-starter-types.ts"
import { runCronCommand } from "#server/cron/commands.ts"
import { fireCronJob, recordCronTurnOutcome, reconcileCronRunsAtBoot, type CronFireDeps } from "#server/cron/fire.ts"
import { CronSkipCoalescer, SKIP_FLUSH_WINDOW_MS } from "#server/cron/skip-coalescer.ts"
import { createCronBudgetWatch } from "#server/cron/budget-watch.ts"
import { FULL_ACCESS_HARNESS } from "#shared/harness-profile.ts"

const CHAT = "chat-1"

interface EnqueuedRecord {
  chatId: string
  content: string
  options?: SendMessageOptions
}

function makeDeps(opts: { busyChatIds?: string[]; backgroundChatIds?: string[]; now?: number; chatProvider?: AgentProvider | null; projectBudgetMinutes?: number; slotFree?: boolean; chatEnvironmentId?: string } = {}) {
  const entries: Array<{ chatId: string; entry: TranscriptEntry }> = []
  const events: ChatAutomationEvent[] = []
  const cleared: string[] = []
  const tasksReset: string[] = []
  const enqueued: EnqueuedRecord[] = []
  const drained: string[] = []
  const environmentChoices: Array<{ chatId: string; environmentId: string }> = []
  const createdChats: string[] = []
  const queuedByChatId = new Map<string, QueuedChatMessage[]>()
  const busy = new Set(opts.busyChatIds ?? [])
  const background = new Set(opts.backgroundChatIds ?? [])
  const clock = { now: opts.now ?? 1_000_000 }
  const skipCoalescer = new CronSkipCoalescer()
  const budgetTimers: Array<{ fire: () => void; delayMs: number }> = []
  const cancelledTurns: Array<{ chatId: string; runId: string }> = []
  const activeTurns = new Map<string, { cronRun?: { runId: string } }>()
  const budgetWatch = createCronBudgetWatch(
    {
      getActiveTurnMap: () => activeTurns,
      cancel: async (chatId) => {
        const runId = activeTurns.get(chatId)?.cronRun?.runId
        if (runId !== undefined) cancelledTurns.push({ chatId, runId })
      },
    },
    (fire, delayMs) => {
      budgetTimers.push({ fire, delayMs })
      return () => {}
    },
  )
  let chatSeq = 0
  const deps: CronFireDeps & { getQueuedMessages: (chatId: string) => QueuedChatMessage[] } = {
    skipCoalescer,
    budgetWatch,
    store: {
      appendMessage: async (chatId, entry) => {
        entries.push({ chatId, entry })
      },
      appendAutoContinueEvent: async (event) => {
        events.push(event)
      },
      getAutoContinueEvents: (chatId) => events.filter((event) => event.chatId === chatId),
      getProject: () => opts.projectBudgetMinutes === undefined ? undefined : { harness: { ...FULL_ACCESS_HARNESS, unattendedTimeBudgetMinutes: opts.projectBudgetMinutes } },
    },
    cronScheduler: null,
    emitStateChange: () => {},
    now: () => clock.now,
    newJobId: () => "cron-abc",
    getChatRecord: (chatId) => (chatId === CHAT
      ? { projectId: "proj-1", provider: opts.chatProvider === undefined ? "claude" : opts.chatProvider, ...(opts.chatEnvironmentId === undefined ? {} : { environmentId: opts.chatEnvironmentId }) }
      : null),
    setChatEnvironment: async (chatId, environmentId) => {
      environmentChoices.push({ chatId, environmentId })
    },
    isChatBusy: (chatId) => busy.has(chatId),
    holdsBackgroundWork: (chatId) => background.has(chatId),
    clearChatContext: async (chatId) => {
      cleared.push(chatId)
    },
    resetChatTaskList: async (chatId) => {
      tasksReset.push(chatId)
    },
    createChat: async (projectId) => {
      createdChats.push(projectId)
      chatSeq += 1
      return { id: `spawned-${chatSeq}` }
    },
    enqueueMessage: async (chatId, content, _attachments: ChatAttachment[], options) => {
      enqueued.push({ chatId, content, options })
      const queued: QueuedChatMessage = {
        id: `qm-${(queuedByChatId.get(chatId) ?? []).length}`,
        content,
        attachments: [],
        createdAt: clock.now,
        ...(options?.cronRun ? { cronRun: options.cronRun } : {}),
      }
      if (options?.cronRun) {
        const list = queuedByChatId.get(chatId) ?? []
        list.push(queued)
        queuedByChatId.set(chatId, list)
      }
      return queued
    },
    maybeStartNextQueuedMessage: async (chatId) => {
      drained.push(chatId)
      if (opts.slotFree === false) return false
      for (const message of queuedByChatId.get(chatId) ?? []) if (message.cronRun) budgetWatch.turnStarted(message.cronRun.runId)
      return true
    },
    getQueuedMessages: (chatId) => queuedByChatId.get(chatId) ?? [],
  }
  return { deps, entries, events, cleared, tasksReset, enqueued, drained, environmentChoices, createdChats, busy, background, clock, queuedByChatId, budgetTimers, budgetWatch, cancelledTurns, activeTurns }
}

async function armJob(deps: CronFireDeps, line: string, model?: string, provider: AgentProvider = "claude") {
  const parsed = parseCronCommand(line)
  if (!parsed) throw new Error("not a cron line")
  await runCronCommand(deps, CHAT, parsed, model === undefined ? undefined : { provider, model })
}

describe("fireCronJob — run environment", () => {
  async function armOn(deps: CronFireDeps, mode: "inline" | "spawn", environmentId?: string) {
    await armJob(deps, `/cron check ci ${mode} every 5m`)
    if (environmentId === undefined) return
    await runCronCommand(deps, CHAT, { ok: true, command: { sub: "update", jobId: "cron-abc", patch: { environmentId } } })
  }

  test("an inline run moves its chat to the job's environment before the run is queued", async () => {
    const { deps, environmentChoices, enqueued } = makeDeps()
    await armOn(deps, "inline", "claude-cloud")
    deps.enqueueMessage = async () => {
      throw new Error(`queued after ${environmentChoices.length} environment choices`)
    }

    await expect(fireCronJob(deps, CHAT, "cron-abc")).rejects.toThrow("queued after 1 environment choices")

    expect(environmentChoices).toEqual([{ chatId: CHAT, environmentId: "claude-cloud" }])
    expect(enqueued).toEqual([])
  })

  test("an inline job with no environment of its own leaves its chat where it runs", async () => {
    const { deps, environmentChoices, enqueued } = makeDeps({ chatEnvironmentId: "claude-cloud" })
    await armOn(deps, "inline")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(environmentChoices).toEqual([])
    expect(enqueued).toHaveLength(1)
  })

  test("a spawn run starts its new chat in the job's environment", async () => {
    const { deps, environmentChoices } = makeDeps()
    await armOn(deps, "spawn", "claude-cloud")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(environmentChoices).toEqual([{ chatId: "spawned-1", environmentId: "claude-cloud" }])
  })

  test("a spawn run with no environment of its own starts where the arming chat runs", async () => {
    const { deps, environmentChoices } = makeDeps({ chatEnvironmentId: "claude-cloud" })
    await armOn(deps, "spawn")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(environmentChoices).toEqual([{ chatId: "spawned-1", environmentId: "claude-cloud" }])
  })

  test("a later edit of another field keeps the job's environment", async () => {
    const { deps, environmentChoices } = makeDeps()
    await armOn(deps, "spawn", "claude-cloud")
    await runCronCommand(deps, CHAT, { ok: true, command: { sub: "update", jobId: "cron-abc", patch: { instruction: "check ci twice" } } })

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(environmentChoices).toEqual([{ chatId: "spawned-1", environmentId: "claude-cloud" }])
  })
})

describe("fireCronJob — inline", () => {
  test("clears context, records the run, and starts the instruction with its tag", async () => {
    const { deps, events, cleared, enqueued, drained } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(cleared).toEqual([CHAT])
    const started = events.find((event) => event.kind === "cron_run_started")
    expect(started).toMatchObject({ chatId: CHAT, scheduleId: "cron-abc" })
    expect(enqueued).toHaveLength(1)
    expect(enqueued[0]).toMatchObject({ chatId: CHAT, content: expect.stringMatching(/^check ci\n\n/) })
    expect(enqueued[0]!.options?.cronRun).toMatchObject({ jobId: "cron-abc", originChatId: CHAT })
    expect(drained).toEqual([CHAT])
  })

  test("an inline run starts with an empty native task list instead of every earlier run's finished tasks", async () => {
    const { deps, tasksReset } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(tasksReset).toEqual([CHAT])
  })

  test("an inline run keeps the task list while a loop is armed, since the list is the loop's plan", async () => {
    const { deps, events, cleared, tasksReset } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    events.push({ ...chatAutomationEnvelope(CHAT, "loop-1", 1), kind: "loop_armed", subagentId: "sub-1", prompt: "ship it" })

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(cleared).toEqual([CHAT])
    expect(tasksReset).toEqual([])
  })

  test("busy chat skips with a visible chat_busy notice and no context clear", async () => {
    const { deps, events, cleared, enqueued, entries, busy } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    busy.add(CHAT)

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(cleared).toEqual([])
    expect(enqueued).toEqual([])
    const skipped = events.find((event) => event.kind === "cron_run_skipped")
    expect(skipped).toMatchObject({ reason: "chat_busy" })
    expect(entries.at(-1)?.entry).toMatchObject({ kind: "cron_run_skipped", reason: "chat_busy" })
  })

  test("an inline run waits while the chat still holds background work instead of clearing it", async () => {
    const { deps, events, cleared, enqueued, drained, entries, background } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    background.add(CHAT)

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(cleared).toEqual([])
    expect(enqueued).toEqual([])
    expect(drained).toEqual([])
    expect(events.some((event) => event.kind === "cron_run_started")).toBe(false)
    expect(events.find((event) => event.kind === "cron_run_skipped")).toMatchObject({
      reason: "background_work_pending",
    })
    expect(entries.at(-1)?.entry).toMatchObject({ kind: "cron_run_skipped", reason: "background_work_pending" })

    background.delete(CHAT)
    await fireCronJob(deps, CHAT, "cron-abc")

    expect(cleared).toEqual([CHAT])
    expect(enqueued).toHaveLength(1)
    expect(events.some((event) => event.kind === "cron_run_started")).toBe(true)
  })

  test("own previous run still live (busy chat) skips as previous_run_active", async () => {
    const { deps, events, busy } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    await fireCronJob(deps, CHAT, "cron-abc")
    busy.add(CHAT)

    await fireCronJob(deps, CHAT, "cron-abc")

    const skipped = events.find((event) => event.kind === "cron_run_skipped")
    expect(skipped).toMatchObject({ reason: "previous_run_active" })
  })

  test("a running run whose chat is idle is settled as orphaned, then the fire proceeds", async () => {
    const { deps, events, enqueued } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    await fireCronJob(deps, CHAT, "cron-abc")

    await fireCronJob(deps, CHAT, "cron-abc")

    const outcomes = events.filter((event) => event.kind === "cron_run_outcome")
    expect(outcomes).toHaveLength(1)
    expect(outcomes[0]).toMatchObject({ ok: false, errorCode: "orphaned" })
    expect(enqueued).toHaveLength(2)
  })

  test("a paused job, an unknown job and a missing chat are reported unavailable and start nothing", async () => {
    const { deps, events, enqueued } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    await runCronCommand(deps, CHAT, { ok: true, command: { sub: "pause", jobId: "cron-abc" } })
    const before = events.length

    expect(await fireCronJob(deps, CHAT, "cron-abc")).toBe("unavailable")
    expect(await fireCronJob(deps, CHAT, "ghost")).toBe("unavailable")
    expect(await fireCronJob(deps, "missing-chat", "cron-abc")).toBe("unavailable")
    expect(events).toHaveLength(before)
    expect(enqueued).toEqual([])
  })
})

describe("fireCronJob — armed model", () => {
  test("an inline run starts on the model the job was armed with", async () => {
    const { deps, enqueued } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m", "claude-haiku-4-5")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.options).toMatchObject({ model: "claude-haiku-4-5", provider: "claude" })
  })

  test("a Claude run is told it is unattended and to call report_problem", async () => {
    const { deps, enqueued } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.content).toContain("unattended")
    expect(enqueued[0]!.content).toContain(REPORT_PROBLEM_TOOL_NAME)
  })

  test("a retry note rides this run's prompt only and the run reports that it fired", async () => {
    const { deps, enqueued } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")

    const retried = await fireCronJob(deps, CHAT, "cron-abc", "token renewed")
    await fireCronJob(deps, CHAT, "cron-abc")

    expect(retried).toBe("fired")
    expect(enqueued[0]!.content).toContain("token renewed")
    expect(enqueued[1]!.content).not.toContain("token renewed")
  })

  test("a Codex run has no Kanna tools, so it is told to state the problem in its reply instead", async () => {
    const { deps, enqueued } = makeDeps({ chatProvider: "codex" })
    await armJob(deps, "/cron check ci inline every 5m", "gpt-5.5", "codex")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.content).toContain("unattended")
    expect(enqueued[0]!.content).not.toContain("report_problem")
    expect(enqueued[0]!.content).toContain("top of your final reply")
  })

  test("a /compact instruction stays a bare command so it still parses", async () => {
    const { deps, enqueued } = makeDeps()
    await armJob(deps, "/cron /compact inline every 5m")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.content).toBe("/compact")
  })

  test("a spawned run starts its new chat on the armed model and the provider that owns it", async () => {
    const { deps, enqueued } = makeDeps({ chatProvider: "codex" })
    await armJob(deps, "/cron nightly report spawn @daily", "gpt-5.5", "codex")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]).toMatchObject({ chatId: "spawned-1" })
    expect(enqueued[0]!.options).toMatchObject({ model: "gpt-5.5", provider: "codex" })
  })

  test("a job armed on codex fires on codex even when the chat has no provider yet", async () => {
    const { deps, enqueued } = makeDeps({ chatProvider: null })
    await armJob(deps, "/cron check ci inline every 5m", "gpt-5.5", "codex")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.options).toMatchObject({ model: "gpt-5.5", provider: "codex" })
  })

  test("a 1M-context model fires as the base model with the 1M window, not as an unknown id", async () => {
    const { deps, enqueued } = makeDeps()
    await armJob(deps, "/cron nightly report spawn @daily", "claude-opus-4-6[1m]")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.options).toMatchObject({
      model: "claude-opus-4-6",
      modelOptions: { claude: { contextWindow: "1m" } },
    })
  })

  test("a run starts with the reasoning effort the job was updated to", async () => {
    const { deps, enqueued } = makeDeps()
    await armJob(deps, "/cron nightly report spawn @daily", "claude-opus-4-6")
    await armJob(deps, "/cron update cron-abc effort low")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.options).toMatchObject({
      model: "claude-opus-4-6",
      modelOptions: { claude: { reasoningEffort: "low" } },
    })
  })

  test("a 1M-context model keeps the stored effort alongside the 1M window", async () => {
    const { deps, enqueued } = makeDeps()
    await armJob(deps, "/cron nightly report spawn @daily", "claude-opus-4-6[1m]")
    await armJob(deps, "/cron update cron-abc effort medium")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.options).toMatchObject({
      model: "claude-opus-4-6",
      modelOptions: { claude: { reasoningEffort: "medium", contextWindow: "1m" } },
    })
  })

  test("a job armed without a model leaves the model and provider to the defaults", async () => {
    const { deps, enqueued } = makeDeps()
    await armJob(deps, "/cron nightly report spawn @daily")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.options?.model).toBeUndefined()
    expect(enqueued[0]!.options?.provider).toBeUndefined()
  })
})

describe("fireCronJob — spawn", () => {
  test("creates a chat in the arming chat's project and runs there, carding the arming chat", async () => {
    const { deps, events, entries, enqueued, createdChats, cleared, tasksReset } = makeDeps()
    await armJob(deps, "/cron nightly report spawn @daily")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(createdChats).toEqual(["proj-1"])
    expect(cleared).toEqual([])
    expect(tasksReset).toEqual([])
    const started = events.find((event) => event.kind === "cron_run_started")
    expect(started).toMatchObject({ chatId: CHAT, spawnedChatId: "spawned-1" })
    const card = entries.find((record) => record.entry.kind === "cron_run")
    expect(card?.chatId).toBe(CHAT)
    expect(card?.entry).toMatchObject({ instruction: "nightly report", spawnedChatId: "spawned-1" })
    expect(enqueued[0]).toMatchObject({ chatId: "spawned-1", content: expect.stringMatching(/^nightly report\n\n/) })
    expect(enqueued[0]!.options?.cronRun).toMatchObject({ originChatId: CHAT })
  })

  test("a still-running spawned run skips the tick; an idle one is orphan-settled", async () => {
    const { deps, events, busy } = makeDeps()
    await armJob(deps, "/cron nightly report spawn @daily")
    await fireCronJob(deps, CHAT, "cron-abc")
    busy.add("spawned-1")

    await fireCronJob(deps, CHAT, "cron-abc")
    expect(events.find((event) => event.kind === "cron_run_skipped")).toMatchObject({
      reason: "previous_run_active",
    })

    busy.delete("spawned-1")
    await fireCronJob(deps, CHAT, "cron-abc")
    expect(events.filter((event) => event.kind === "cron_run_outcome")).toHaveLength(1)
    expect(events.filter((event) => event.kind === "cron_run_started")).toHaveLength(2)
  })
})

describe("fireCronJob — spawn card link (onChatSpawned)", () => {
  test("a spawned run reports the origin and spawned chat ids to onChatSpawned", async () => {
    const { deps, enqueued } = makeDeps()
    const reported: Array<[string, string]> = []
    deps.onChatSpawned = (originChatId, spawnedChatId) => {
      reported.push([originChatId, spawnedChatId])
    }
    await armJob(deps, "/cron nightly report spawn @daily")
    await fireCronJob(deps, CHAT, "cron-abc")

    expect(reported).toEqual([[CHAT, "spawned-1"]])
    expect(enqueued).toHaveLength(1)
  })

  test("failure in onChatSpawned never fails the cron run", async () => {
    const { deps, enqueued } = makeDeps()
    deps.onChatSpawned = () => {
      throw new Error("board write failed")
    }
    await armJob(deps, "/cron nightly report spawn @daily")
    await expect(fireCronJob(deps, CHAT, "cron-abc")).resolves.toBe("fired")
    expect(enqueued[0]).toMatchObject({ chatId: "spawned-1" })
  })

  test("hook is not called for inline runs", async () => {
    const { deps } = makeDeps()
    const called: string[] = []
    deps.onChatSpawned = (originChatId) => {
      called.push(originChatId)
    }
    await armJob(deps, "/cron check ci inline every 5m")
    await fireCronJob(deps, CHAT, "cron-abc")

    expect(called).toHaveLength(0)
  })
})

describe("fireCronJob — consecutive skips coalesce", () => {
  function skippedEvents(events: ChatAutomationEvent[]) {
    return events.filter((event) => event.kind === "cron_run_skipped")
  }

  test("a burst of skipped ticks writes once, not once per tick", async () => {
    const { deps, events, entries, busy, clock } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5s")
    busy.add(CHAT)

    for (const offset of [0, 5_000, 10_000, 15_000]) {
      clock.now = 1_000_000 + offset
      await fireCronJob(deps, CHAT, "cron-abc")
    }

    expect(skippedEvents(events)).toHaveLength(1)
    expect(entries.filter((record) => record.entry.kind === "cron_run_skipped")).toHaveLength(1)
  })

  test("the folded ticks are reported with their count once the window passes", async () => {
    const { deps, events, busy, clock } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5s")
    busy.add(CHAT)

    for (const offset of [0, 5_000, 10_000, SKIP_FLUSH_WINDOW_MS]) {
      clock.now = 1_000_000 + offset
      await fireCronJob(deps, CHAT, "cron-abc")
    }

    const skipped = skippedEvents(events)
    expect(skipped).toHaveLength(2)
    expect(skipped[0]).toMatchObject({ reason: "chat_busy" })
    expect(skipped[0]).not.toHaveProperty("missedCount")
    expect(skipped[1]).toMatchObject({ reason: "chat_busy", missedCount: 3 })
  })

  test("the tail lands next to the run it was waiting on", async () => {
    const { deps, events, entries, busy, clock } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5s")
    busy.add(CHAT)
    for (const offset of [0, 5_000, 10_000]) {
      clock.now = 1_000_000 + offset
      await fireCronJob(deps, CHAT, "cron-abc")
    }

    busy.delete(CHAT)
    clock.now = 1_000_000 + SKIP_FLUSH_WINDOW_MS
    await fireCronJob(deps, CHAT, "cron-abc")

    const skipped = skippedEvents(events)
    expect(skipped.at(-1)).toMatchObject({ reason: "chat_busy", missedCount: 2 })
    const kinds = events.map((event) => event.kind)
    expect(kinds.lastIndexOf("cron_run_skipped")).toBeLessThan(kinds.lastIndexOf("cron_run_started"))
    expect(entries.filter((record) => record.entry.kind === "cron_run_skipped")).toHaveLength(2)
  })

  test("a sparse skip is still reported immediately", async () => {
    const { deps, events, busy, clock } = makeDeps()
    await armJob(deps, "/cron nightly report inline @daily")
    busy.add(CHAT)

    await fireCronJob(deps, CHAT, "cron-abc")
    clock.now = 1_000_000 + 86_400_000
    await fireCronJob(deps, CHAT, "cron-abc")

    expect(skippedEvents(events)).toHaveLength(2)
  })

  test("pausing the job drops the folded count instead of carrying it past the resume", async () => {
    const { deps, events, busy, clock } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5s")
    busy.add(CHAT)
    for (const offset of [0, 5_000, 10_000]) {
      clock.now = 1_000_000 + offset
      await fireCronJob(deps, CHAT, "cron-abc")
    }

    await armJob(deps, "/cron pause cron-abc")
    await armJob(deps, "/cron resume cron-abc")
    clock.now = 1_000_000 + SKIP_FLUSH_WINDOW_MS
    await fireCronJob(deps, CHAT, "cron-abc")

    expect(skippedEvents(events).at(-1)).not.toHaveProperty("missedCount")
  })
})

describe("recordCronTurnOutcome", () => {
  test("routes outcomes to the arming chat with the right shape", async () => {
    const { deps, events } = makeDeps()
    const tag = { jobId: "cron-abc", runId: "run-1", originChatId: CHAT }

    await recordCronTurnOutcome(deps, tag, "finished")
    expect(events.at(-1)).toMatchObject({ kind: "cron_run_outcome", chatId: CHAT, ok: true })

    await recordCronTurnOutcome(deps, tag, "cancelled")
    expect(events.at(-1)).toMatchObject({ ok: false, errorCode: "cancelled" })

    await recordCronTurnOutcome(deps, tag, "failed")
    expect(events.at(-1)).toMatchObject({ ok: false, errorCode: "error" })
  })
})

describe("reconcileCronRunsAtBoot", () => {
  test("appends server_offline notices and settles runs no restart kept alive", async () => {
    const { deps, events, entries } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    await fireCronJob(deps, CHAT, "cron-abc")
    deps.getQueuedMessages(CHAT).length = 0

    await reconcileCronRunsAtBoot(
      deps,
      [{ chatId: CHAT, jobId: "cron-abc", missedCount: 3 }],
      [CHAT],
    )

    const skipped = events.find(
      (event) => event.kind === "cron_run_skipped" && event.reason === "server_offline",
    )
    expect(skipped).toMatchObject({ missedCount: 3 })
    expect(entries.some((record) => record.entry.kind === "cron_run_skipped")).toBe(true)
    const outcome = events.find((event) => event.kind === "cron_run_outcome")
    expect(outcome).toMatchObject({ ok: false, errorCode: "orphaned" })
  })

  test("queued spawn run is skipped — a concurrent tick still skips as previous_run_active", async () => {
    const { deps, events, busy } = makeDeps()
    await armJob(deps, "/cron nightly report spawn @daily")
    await fireCronJob(deps, CHAT, "cron-abc")
    busy.add("spawned-1")

    await reconcileCronRunsAtBoot(deps, [], [CHAT])

    expect(events.find((e) => e.kind === "cron_run_outcome")).toBeUndefined()
    await fireCronJob(deps, CHAT, "cron-abc")
    expect(events.find((e) => e.kind === "cron_run_skipped")).toMatchObject({ reason: "previous_run_active" })
  })

  test("queued run completes: exactly one cron_run_outcome with ok:true and no errorCode", async () => {
    const { deps, events } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    await fireCronJob(deps, CHAT, "cron-abc")
    const tag = deps.getQueuedMessages(CHAT)[0]!.cronRun!

    await reconcileCronRunsAtBoot(deps, [], [CHAT])
    expect(events.filter((e) => e.kind === "cron_run_outcome")).toHaveLength(0)

    await recordCronTurnOutcome(deps, tag, "finished")

    const outcomes = events.filter((e) => e.kind === "cron_run_outcome")
    expect(outcomes).toHaveLength(1)
    expect(outcomes[0]).toMatchObject({ ok: true })
    expect(outcomes[0]).not.toHaveProperty("errorCode")
  })

  test("a running run buried under many skips is still found and orphaned", async () => {
    const { deps, events } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    await fireCronJob(deps, CHAT, "cron-abc")
    deps.getQueuedMessages(CHAT).length = 0

    for (let i = 0; i < 25; i++) {
      events.push({
        v: 3,
        kind: "cron_run_skipped",
        chatId: CHAT,
        scheduleId: "cron-abc",
        timestamp: 1_000_000 + i * 60_000,
        reason: "previous_run_active",
      })
    }

    await reconcileCronRunsAtBoot(deps, [], [CHAT])

    const outcome = events.find((e) => e.kind === "cron_run_outcome")
    expect(outcome).toMatchObject({ ok: false, errorCode: "orphaned" })
  })
})


describe("a cron job with a time budget", () => {
  test("states the budget in the run's prompt and cancels a run that outlives it, recording the time-budget reason", async () => {
    const { deps, events, enqueued, budgetTimers, cancelledTurns, activeTurns } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")
    await armJob(deps, "/cron update cron-abc time_budget 30")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.content).toContain("time budget of 30m")
    expect(budgetTimers.map((timer) => timer.delayMs)).toEqual([30 * 60_000])

    const tag = enqueued[0]!.options?.cronRun
    if (tag === undefined) throw new Error("expected a tagged run")
    activeTurns.set(CHAT, { cronRun: tag })
    budgetTimers[0]!.fire()
    expect(cancelledTurns).toEqual([{ chatId: CHAT, runId: tag.runId }])

    await recordCronTurnOutcome(deps, tag, "cancelled")
    expect(events.find((event) => event.kind === "cron_run_outcome")).toMatchObject({ ok: false, errorCode: "time_budget" })
  })

  test("a job with no budget of its own takes the project's unattended budget", async () => {
    const { deps, enqueued, budgetTimers } = makeDeps({ projectBudgetMinutes: 20 })
    await armJob(deps, "/cron check ci inline every 5m")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(enqueued[0]!.content).toContain("time budget of 20m")
    expect(budgetTimers.map((timer) => timer.delayMs)).toEqual([20 * 60_000])
  })

  test("a job's own budget wins over the project's", async () => {
    const { deps, budgetTimers } = makeDeps({ projectBudgetMinutes: 20 })
    await armJob(deps, "/cron check ci inline every 5m")
    await armJob(deps, "/cron update cron-abc time_budget 30")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(budgetTimers.map((timer) => timer.delayMs)).toEqual([30 * 60_000])
  })

  test("a run waiting for a slot does not use up its time budget before it starts", async () => {
    const { deps, enqueued, budgetTimers, budgetWatch } = makeDeps({ projectBudgetMinutes: 20, slotFree: false })
    await armJob(deps, "/cron check ci inline every 5m")

    await fireCronJob(deps, CHAT, "cron-abc")
    expect(budgetTimers).toEqual([])

    budgetWatch.turnStarted(enqueued[0]!.options!.cronRun!.runId)
    expect(budgetTimers.map((timer) => timer.delayMs)).toEqual([20 * 60_000])
  })

  test("a job with no budget starts no timer and its run is never cut", async () => {
    const { deps, enqueued, budgetTimers } = makeDeps()
    await armJob(deps, "/cron check ci inline every 5m")

    await fireCronJob(deps, CHAT, "cron-abc")

    expect(budgetTimers).toEqual([])
    expect(enqueued[0]!.content).not.toContain("time budget")
  })
})
