import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { z } from "zod"
import { HARNESS_PROBLEM_SUMMARY_MAX_CHARS, type HarnessProblemReport } from "#shared/harness-problem.ts"
import { EventStore } from "#server/event-store.ts"
import { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import { buildKannaMcpTools } from "#server/kanna-mcp.ts"
import { chatProblemContext, reportHarnessProblem, subagentProblemOrigin } from "#server/harness-problem-reporter.ts"
import { deriveSidebarData } from "#server/read-models.ts"
import { createInMemoryServiceBus } from "#server/service-bus/in-memory-service-bus.ts"
import { createBusTap } from "#server/service-bus/event-store-tap.ts"
import { createInboxHarness, createMemoryInboxLog, publishHarnessProblem } from "#server/test-helpers/inbox-harness.ts"
import { startMetricRecorder, type MetricRecorder } from "#server/test-helpers/metric-recorder.ts"
import { invokeTool, toolText } from "#server/test-helpers/sdk-tool.ts"

let dataDir = ""

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "kanna-harness-problem-"))
})

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true })
})

describe("report_problem", () => {
  test("a reported problem is a needs-you Inbox item and a flagged chat after a restart", async () => {
    const store = new EventStore(dataDir)
    await store.initialize()
    const project = await store.openProject("/tmp/harness-problem-project")
    const chat = await store.createChat(project.id)
    const bus = createInMemoryServiceBus()
    const inboxLog = createMemoryInboxLog()
    const inbox = new InboxRegistry(inboxLog, bus)
    await inbox.initialize()
    store.tap = createBusTap(bus, (chatId) => store.getChat(chatId)?.projectId, () => 100)
    const tools = buildKannaMcpTools({
      projectId: project.id,
      localPath: project.localPath,
      chatId: chat.id,
      reportProblem: (input) => reportHarnessProblem({ store, emitStateChange: () => {} }, chat.id, { ...input, ...chatProblemContext(undefined, false) }),
    })
    const reportProblem = tools.find((entry) => entry.name === "report_problem")
    if (!reportProblem) throw new Error("report_problem is not registered")

    const result = await invokeTool(reportProblem, {
      kind: "missing_file",
      summary: "reports/q3.csv does not exist",
      path: "reports/q3.csv",
    })
    await inbox.flush()

    expect(toolText(result)).toContain("Continue")
    expect(result.isError).toBeUndefined()
    const restartedInbox = new InboxRegistry(inboxLog, createInMemoryServiceBus())
    await restartedInbox.initialize()
    const attention = restartedInbox.snapshot().items.filter((item) => item.attention)
    expect(attention).toHaveLength(1)
    expect(attention[0]).toMatchObject({
      chatId: chat.id,
      unread: true,
      title: "Missing file problem reported",
      preview: "reports/q3.csv does not exist",
    })
    expect(restartedInbox.unreadCount()).toBe(1)
    const restartedStore = new EventStore(dataDir)
    await restartedStore.initialize()
    const row = deriveSidebarData(restartedStore.state, {}, { problemChatIds: restartedInbox.unreadProblemChatIds() }).projectGroups.flatMap((group) => group.chats).find((candidate) => candidate.chatId === chat.id)
    expect(row?.hasProblem).toBe(true)
  })

  test("reading the problem in the Inbox clears the chat's Needs-you flag in the sidebar", async () => {
    const store = new EventStore(dataDir)
    await store.initialize()
    const project = await store.openProject("/tmp/harness-problem-project")
    const chat = await store.createChat(project.id)
    const { inbox, bus } = await createInboxHarness()
    publishHarnessProblem(bus, chat.id)
    await inbox.flush()
    const flagged = (): boolean | undefined => deriveSidebarData(store.state, {}, { problemChatIds: inbox.unreadProblemChatIds() })
      .projectGroups.flatMap((group) => group.chats).find((candidate) => candidate.chatId === chat.id)?.hasProblem
    expect(flagged()).toBe(true)

    await inbox.markRead(inbox.snapshot().items.map((item) => item.id))

    expect(flagged()).toBeUndefined()
  })

  test("reading the chat marks its problem report read in the Inbox", async () => {
    const { inbox, bus } = await createInboxHarness()
    publishHarnessProblem(bus, "chat-1")
    publishHarnessProblem(bus, "chat-2")
    await inbox.flush()

    await inbox.markChatProblemsRead("chat-1")

    expect([...inbox.unreadProblemChatIds()]).toEqual(["chat-2"])
    expect(inbox.unreadCount()).toBe(1)
  })

  test("a summary over the cap is rejected by the tool's input schema", () => {
    const tools = buildKannaMcpTools({
      projectId: "p1",
      localPath: "/tmp/harness-problem-project",
      chatId: "chat-1",
      reportProblem: async () => {},
    })
    const reportProblem = tools.find((entry) => entry.name === "report_problem")
    if (!reportProblem) throw new Error("report_problem is not registered")
    const input = z.object(reportProblem.inputSchema)

    expect(input.safeParse({ kind: "other", summary: "x".repeat(HARNESS_PROBLEM_SUMMARY_MAX_CHARS) }).success).toBe(true)
    expect(input.safeParse({ kind: "other", summary: "x".repeat(HARNESS_PROBLEM_SUMMARY_MAX_CHARS + 1) }).success).toBe(false)
  })
})

describe("reportHarnessProblem", () => {
  let recorder: MetricRecorder

  beforeEach(() => {
    recorder = startMetricRecorder()
  })

  afterEach(async () => {
    await recorder.dispose()
  })

  function recordingStore() {
    const reports: HarnessProblemReport[] = []
    return { reports, store: { recordHarnessProblem: async (_chatId: string, report: HarnessProblemReport) => { reports.push(report) } } }
  }

  test("a cron run's report carries the cron origin and is counted by kind and origin", async () => {
    const { reports, store } = recordingStore()
    const cronRun = { jobId: "cron-1", runId: "run-1", originChatId: "chat-1" }

    await reportHarnessProblem({ store, emitStateChange: () => {} }, "chat-1", {
      kind: "credential",
      summary: "token rejected",
      ...chatProblemContext({ cronRun }, false),
    })

    expect(reports).toEqual([{ kind: "credential", summary: "token rejected", origin: "cron", cronRun }])
    expect(await recorder.counter("kanna.harness.problems")).toEqual([{ attributes: { kind: "credential", origin: "cron" }, value: 1 }])
  })

  test("origin names who is reporting: an inbox handler, a cron run, a loop, a plain chat or a subagent", () => {
    expect(chatProblemContext({ scheduleId: "webhook-hook1-d1" }, true).origin).toBe("inbox")
    expect(chatProblemContext({ cronRun: { jobId: "j", runId: "r", originChatId: "c" } }, true).origin).toBe("cron")
    expect(chatProblemContext(undefined, true).origin).toBe("loop")
    expect(chatProblemContext(undefined, false).origin).toBe("chat")
    expect(subagentProblemOrigin(true)).toBe("loop")
    expect(subagentProblemOrigin(false)).toBe("subagent")
  })
})
