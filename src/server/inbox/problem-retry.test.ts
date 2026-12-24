import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test"
import type { HarnessProblemOrigin, HarnessProblemReport } from "#shared/harness-problem.ts"
import { EventStore } from "#server/event-store.ts"
import { createBusTap } from "#server/service-bus/event-store-tap.ts"
import { createInMemoryServiceBus } from "#server/service-bus/in-memory-service-bus.ts"
import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"
import { createInboxHarness, createMemoryInboxLog } from "#server/test-helpers/inbox-harness.ts"
import { startMetricRecorder, type MetricRecorder } from "#server/test-helpers/metric-recorder.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import { createProblemRetry } from "#server/inbox/problem-retry.ts"

const CRON_RUN = { jobId: "job-1", runId: "run-1", originChatId: "origin-chat" }

async function setup(options: { loopArmed?: boolean; cronOutcome?: "fired" | "unavailable" } = {}) {
  const store = new EventStore("/virtual-problem-retry", new InMemoryStorageBackend())
  await store.initialize()
  const project = await store.openProject("/tmp/problem-retry-project", "Problem retry")
  const chat = await store.createChat(project.id)
  const bus = createInMemoryServiceBus()
  store.tap = createBusTap(bus, (chatId) => store.getChat(chatId)?.projectId, Date.now)
  const log = createMemoryInboxLog()
  const { inbox } = await createInboxHarness({ bus, log })
  const cronFired: { chatId: string; jobId: string; note: string | undefined }[] = []
  const loopResumed: string[] = []
  const retry = createProblemRetry({
    inbox,
    store,
    agent: {
      enqueueMessage: (chatId, content, attachments) => store.enqueueMessage(chatId, { content, attachments }),
      maybeStartNextQueuedMessage: async () => false,
      fireCronJob: async (chatId, jobId, note) => {
        cronFired.push({ chatId, jobId, note })
        return options.cronOutcome ?? "fired"
      },
      isLoopArmed: () => (options.loopArmed === true
        ? { subagentId: "s", prompt: "p", armedAt: 1, consecutiveFailures: 0, verifyCommand: null, workdirAbs: null, parallelism: 1, timeBudgetMinutes: null }
        : null),
      resumeLoop: async (chatId) => {
        loopResumed.push(chatId)
        return { resumed: true, workdirAbs: null }
      },
    },
  })
  async function report(origin: HarnessProblemOrigin, extra: Partial<HarnessProblemReport> = {}): Promise<string> {
    const known = new Set(inbox.snapshot().items.map((candidate) => candidate.id))
    await store.recordHarnessProblem(chat.id, { kind: "missing_file", summary: "reports/q3.csv does not exist", origin, ...extra })
    const item = inbox.snapshot().items.find((candidate) => candidate.attention && !known.has(candidate.id))
    if (!item) throw new Error("the problem did not reach the inbox")
    return item.id
  }
  const queued = () => store.getQueuedMessages(chat.id).map((message) => message.content)
  return { store, chat, inbox, log, bus, retry, report, queued, cronFired, loopResumed }
}

describe("retrying a reported problem", () => {
  let recorder: MetricRecorder

  beforeEach(() => {
    recorder = startMetricRecorder()
  })

  afterEach(async () => {
    await recorder.dispose()
  })

  test("a chat problem queues what it reported and the user's note into that chat and marks the item read", async () => {
    const { chat, inbox, retry, report, queued } = await setup()
    const itemId = await report("chat")

    const result = await retry(itemId, "  I added the file  ")

    expect(result).toEqual({ ok: true, route: "chat" })
    expect(queued()).toHaveLength(1)
    expect(queued()[0]).toContain("reports/q3.csv does not exist")
    expect(queued()[0]).toContain("I added the file")
    expect(inbox.getItem(itemId)).toMatchObject({ unread: false, retried: { route: "chat" } })
    expect(inbox.unreadProblemChatIds().has(chat.id)).toBe(false)
  })

  test("a cron problem runs the job it came from once with the note and queues nothing in the chat", async () => {
    const { retry, report, queued, cronFired } = await setup()
    const itemId = await report("cron", { cronRun: CRON_RUN })

    const result = await retry(itemId, "token renewed")

    expect(result).toEqual({ ok: true, route: "cron" })
    expect(cronFired).toEqual([{ chatId: "origin-chat", jobId: "job-1", note: "token renewed" }])
    expect(queued()).toEqual([])
  })

  test("a cron problem reported before jobs were recorded is sent to the chat instead", async () => {
    const { retry, report, queued, cronFired } = await setup()
    const itemId = await report("cron")

    const result = await retry(itemId, "token renewed")

    expect(result).toEqual({ ok: true, route: "chat" })
    expect(cronFired).toEqual([])
    expect(queued()[0]).toContain("token renewed")
  })

  test("a cron problem whose job can no longer run is sent to the chat and the result says so", async () => {
    const { retry, report, queued } = await setup({ cronOutcome: "unavailable" })
    const itemId = await report("cron", { cronRun: CRON_RUN })

    const result = await retry(itemId, undefined)

    expect(result).toEqual({ ok: true, route: "cron_chat_fallback" })
    expect(queued()).toHaveLength(1)
  })

  test("an armed loop is left to pick the problem up itself and nothing is queued", async () => {
    const { retry, report, queued, loopResumed } = await setup({ loopArmed: true })
    const itemId = await report("loop")

    const result = await retry(itemId, "ignored")

    expect(result).toEqual({ ok: true, route: "loop_running" })
    expect(queued()).toEqual([])
    expect(loopResumed).toEqual([])
  })

  test("a disarmed loop is resumed instead of messaged", async () => {
    const { chat, retry, report, queued, loopResumed } = await setup({ loopArmed: false })
    const itemId = await report("loop")

    const result = await retry(itemId, undefined)

    expect(result).toEqual({ ok: true, route: "loop_resumed" })
    expect(loopResumed).toEqual([chat.id])
    expect(queued()).toEqual([])
  })

  test("a retried problem stays retried after a restart and cannot be retried again, even by two clicks at once", async () => {
    const { log, retry, report, queued } = await setup()
    const itemId = await report("chat")

    const [first, second] = await Promise.all([retry(itemId, undefined), retry(itemId, undefined)])
    const again = await retry(itemId, undefined)

    expect([first.ok, second.ok]).toEqual([true, false])
    expect(again.ok).toBe(false)
    expect(queued()).toHaveLength(1)
    const restarted = new InboxRegistry(log, createInMemoryServiceBus())
    await restarted.initialize()
    expect(restarted.getItem(itemId)?.retried?.route).toBe("chat")
  })

  test("a second report from the same chat gets its own item that can still be retried", async () => {
    const { inbox, retry, report } = await setup()
    const first = await report("chat")
    await retry(first, undefined)
    const retriedAt = Date.now()
    await waitFor(() => Date.now() > retriedAt)

    const second = await report("chat")

    expect(second).not.toBe(first)
    expect(inbox.getItem(second)?.retried).toBeUndefined()
    expect((await retry(second, undefined)).ok).toBe(true)
  })

  test("retries are counted by the origin of the problem and the route taken", async () => {
    const { retry, report } = await setup()
    await retry(await report("chat"), undefined)

    expect(await recorder.counter("kanna.harness.problem_retries")).toEqual([{ attributes: { origin: "chat", route: "chat" }, value: 1 }])
  })
})
