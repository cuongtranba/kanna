import { afterEach, expect, test } from "vite-plus/test"
import { appendFile, mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { currentNativeTasks, unmigratedLegacyTasks } from "#shared/chat-tasks/read-model.ts"
import { normalizeToolCall } from "#shared/tools.ts"
import type { JsonObject } from "#shared/json.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import { EventStore } from "#server/event-store.ts"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function openStore(dataDir?: string) {
  const dir = dataDir ?? await mkdtemp(join(tmpdir(), "kanna-native-tasks-"))
  if (!dataDir) tempDirs.push(dir)
  const store = new EventStore(dir)
  await store.initialize()
  return { store, dir }
}

let seq = 0

function call(toolId: string, toolName: string, input: JsonObject): TranscriptEntry {
  seq += 1
  return { _id: `call-${String(seq)}`, createdAt: seq, kind: "tool_call", tool: normalizeToolCall({ toolName, toolId, input }) }
}

function result(toolId: string, content: string, frame: JsonObject = {}, isError = false): TranscriptEntry {
  seq += 1
  return {
    _id: `res-${String(seq)}`,
    createdAt: seq,
    kind: "tool_result",
    toolId,
    content,
    ...(isError ? { isError: true } : {}),
    debugRaw: JSON.stringify({ type: "user", ...frame }),
  }
}

async function feed(store: EventStore, chatId: string, ...entries: TranscriptEntry[]) {
  for (const entry of entries) await store.appendMessage(chatId, entry)
}

async function createTask(store: EventStore, chatId: string, toolId: string, id: string, subject: string, extra: JsonObject = {}) {
  await feed(
    store,
    chatId,
    call(toolId, "TaskCreate", { subject, description: subject, ...extra }),
    result(toolId, `Task #${id} created successfully: ${subject}`, { tool_use_result: { task: { id, subject } } }),
  )
}

async function updateTask(store: EventStore, chatId: string, toolId: string, input: JsonObject, from = "pending", to = "in_progress") {
  const taskId = typeof input.taskId === "string" ? input.taskId : ""
  await feed(
    store,
    chatId,
    call(toolId, "TaskUpdate", input),
    result(toolId, `Updated task #${taskId} status`, {
      tool_use_result: { success: true, taskId, updatedFields: ["status"], statusChange: { from, to } },
    }),
  )
}

async function newChat(store: EventStore) {
  const project = await store.openProject("/tmp/native-task-project")
  return store.createChat(project.id)
}

test("native tasks the agent creates, chains and starts are what the chat's projection shows", async () => {
  const { store } = await openStore()
  const chat = await newChat(store)

  await createTask(store, chat.id, "t1", "1", "Write the parser")
  await createTask(store, chat.id, "t2", "2", "Wire the parser")
  await updateTask(store, chat.id, "t3", { taskId: "2", addBlockedBy: ["1"] }, "pending", "pending")
  await updateTask(store, chat.id, "t4", { taskId: "1", status: "in_progress", owner: "run-7" })

  const tasks = store.getChatTasks(chat.id).tasks
  expect(tasks.map((task) => [task.nativeId, task.subject, task.status, task.owner, task.blockedBy, task.blocks])).toEqual([
    ["1", "Write the parser", "in_progress", "run-7", [], ["2"]],
    ["2", "Wire the parser", "pending", null, ["1"], []],
  ])
})

test("a Claude subagent worker's TaskUpdate lands on its parent chat, which shares the native list", async () => {
  const { store } = await openStore()
  const chat = await newChat(store)
  await createTask(store, chat.id, "t1", "1", "Migrate the callers")
  await store.appendSubagentEvent({
    v: 3, type: "subagent_run_started", timestamp: 1, chatId: chat.id, runId: "run-1",
    subagentId: "worker", subagentName: "worker", provider: "claude", model: "claude-opus-5-5",
    parentUserMessageId: "m1", parentRunId: null, depth: 0,
  })

  for (const entry of [
    call("w1", "TaskUpdate", { taskId: "1", status: "completed" }),
    result("w1", "Updated task #1 status", { tool_use_result: { success: true, taskId: "1", updatedFields: ["status"], statusChange: { from: "pending", to: "completed" } } }),
  ]) {
    await store.appendSubagentEvent({ v: 3, type: "subagent_entry_appended", timestamp: 2, chatId: chat.id, runId: "run-1", entry })
  }

  const task = store.getChatTasks(chat.id).tasks[0]
  expect([task?.status, task?.lastRunId]).toEqual(["completed", "run-1"])
})

test("a native call that failed or reported no success changes nothing", async () => {
  const { store } = await openStore()
  const chat = await newChat(store)
  await createTask(store, chat.id, "t1", "1", "Keep me pending")

  await feed(store, chat.id, call("t2", "TaskCreate", { subject: "Never made", description: "x" }), result("t2", "boom", {}, true))
  await feed(
    store,
    chat.id,
    call("t3", "TaskUpdate", { taskId: "1", status: "completed" }),
    result("t3", "Task #1 not found", { tool_use_result: { success: false, taskId: "1", updatedFields: [], error: "nope" } }),
  )

  expect(store.getChatTasks(chat.id).tasks.map((task) => [task.subject, task.status])).toEqual([["Keep me pending", "pending"]])
})

test("an update for a task Kanna never saw created is not turned into a task", async () => {
  const { store } = await openStore()
  const chat = await newChat(store)

  await updateTask(store, chat.id, "t1", { taskId: "9", status: "completed" }, "pending", "completed")

  expect(store.getChatTasks(chat.id).tasks).toEqual([])
})

test("a TaskList that no longer returns a task flags an unfinished one missing and keeps a completed one as cleared history", async () => {
  const { store } = await openStore()
  const chat = await newChat(store)
  await createTask(store, chat.id, "t1", "1", "Finished")
  await createTask(store, chat.id, "t2", "2", "Vanished")
  await createTask(store, chat.id, "t3", "3", "Still listed")
  await updateTask(store, chat.id, "t4", { taskId: "1", status: "completed" }, "pending", "completed")

  await feed(
    store,
    chat.id,
    call("t5", "TaskList", {}),
    result("t5", "#3 [pending] Still listed", { tool_use_result: { tasks: [{ id: "3", subject: "Still listed", status: "pending", blockedBy: [] }] } }),
  )

  const projection = store.getChatTasks(chat.id)
  expect(projection.tasks.map((task) => [task.nativeId, task.status, task.availability])).toEqual([
    ["1", "completed", "cleared"],
    ["2", "pending", "missing"],
    ["3", "pending", "live"],
  ])
  expect(currentNativeTasks(projection).map((task) => task.nativeId)).toEqual(["2", "3"])
})

test("the same tool call observed twice, as on a replayed stream, is applied once", async () => {
  const { store } = await openStore()
  const chat = await newChat(store)
  const create = call("t1", "TaskCreate", { subject: "Once", description: "Once" })
  const created = result("t1", "Task #1 created successfully: Once", { tool_use_result: { task: { id: "1", subject: "Once" } } })

  await feed(store, chat.id, create, created, create, created)

  expect(store.getChatTasks(chat.id).tasks.map((task) => task.nativeId)).toEqual(["1"])
})

test("two chats keep separate native lists even when their task ids collide", async () => {
  const { store } = await openStore()
  const first = await newChat(store)
  const second = await newChat(store)

  await createTask(store, first.id, "a1", "1", "First chat's task")
  await createTask(store, second.id, "b1", "1", "Second chat's task")
  await updateTask(store, second.id, "b2", { taskId: "1", status: "completed" }, "pending", "completed")

  expect(store.getChatTasks(first.id).tasks.map((task) => [task.subject, task.status])).toEqual([["First chat's task", "pending"]])
  expect(store.getChatTasks(second.id).tasks.map((task) => [task.subject, task.status])).toEqual([["Second chat's task", "completed"]])
  expect(store.getChatTasks(first.id).listId).not.toBe(store.getChatTasks(second.id).listId)
})

test("a native subagent inside the session writes the same list, read from its text-only results", async () => {
  const { store } = await openStore()
  const chat = await newChat(store)

  await feed(
    store,
    chat.id,
    call("s1", "TaskCreate", { subject: "Subagent step", description: "checkCron" }),
    result("s1", "Task #4 created successfully: Subagent step", { parent_tool_use_id: "toolu_parent" }),
    call("s2", "TaskUpdate", { taskId: "4", status: "in_progress" }),
    result("s2", "Updated task #4 status", { parent_tool_use_id: "toolu_parent" }),
  )

  expect(store.getChatTasks(chat.id).tasks.map((task) => [task.nativeId, task.subject, task.description, task.status])).toEqual([
    ["4", "Subagent step", "checkCron", "in_progress"],
  ])
})

test("native tasks stay live across /clear and survive a server restart", async () => {
  const { store, dir } = await openStore()
  const chat = await newChat(store)
  await createTask(store, chat.id, "t1", "1", "Survive the clear")
  await updateTask(store, chat.id, "t2", { taskId: "1", status: "in_progress" })

  await feed(store, chat.id, { _id: "clear-1", createdAt: 99, kind: "context_cleared" })
  const reloaded = (await openStore(dir)).store

  expect(reloaded.getChatTasks(chat.id).tasks.map((task) => [task.subject, task.status, task.availability])).toEqual([
    ["Survive the clear", "in_progress", "live"],
  ])
})

test("a reset list shows none of its earlier tasks, finished or not, and only what is created after it, across a restart", async () => {
  const { store, dir } = await openStore()
  const chat = await newChat(store)
  await createTask(store, chat.id, "t1", "1", "Earlier run, finished")
  await updateTask(store, chat.id, "t2", { taskId: "1", status: "completed" }, "pending", "completed")
  await createTask(store, chat.id, "t3", "2", "Earlier run, abandoned")

  await store.recordNativeTaskListReset(chat.id)
  await createTask(store, chat.id, "t4", "3", "This run")
  const reloaded = (await openStore(dir)).store

  expect(currentNativeTasks(reloaded.getChatTasks(chat.id)).map((task) => task.subject)).toEqual(["This run"])
})

test("a chat reset on every cron run keeps one reset in its task log, not one per run", async () => {
  const { store } = await openStore()
  const chat = await newChat(store)
  for (const run of ["1", "2", "3"]) {
    await createTask(store, chat.id, `t${run}`, run, `Run ${run}`)
    await store.recordNativeTaskListReset(chat.id)
  }

  expect(store.getChatTaskEvents(chat.id).filter((event) => event.type === "native_task_list_reset")).toHaveLength(1)
})

test("tasks from Kanna's retired list stay readable and flagged until the agent recreates them natively", async () => {
  const { store, dir } = await openStore()
  const chat = await newChat(store)
  const legacy = [
    { v: 3, timestamp: 1, chatId: chat.id, type: "chat_task_created", taskId: "k:done", subject: "Already done", source: "kanna" },
    { v: 3, timestamp: 2, chatId: chat.id, type: "chat_task_created", taskId: "k:open", subject: "Still open", source: "kanna" },
    { v: 3, timestamp: 3, chatId: chat.id, type: "chat_task_settled", taskId: "k:done", claimId: "c", outcome: "done" },
    { v: 3, timestamp: 4, chatId: chat.id, type: "chat_task_note", noteId: "n1", taskId: "k:open", noteKind: "failed_approach", text: "regex parser" },
  ]
  await appendFile(join(dir, "chat-tasks.jsonl"), `${legacy.map((event) => JSON.stringify(event)).join("\n")}\n`)
  const reloaded = (await openStore(dir)).store

  const before = reloaded.getChatTasks(chat.id)
  expect(before.tasks).toEqual([])
  expect(before.legacy.tasks.map((task) => [task.id, task.status])).toEqual([["k:done", "completed"], ["k:open", "pending"]])
  expect(unmigratedLegacyTasks(before).map((task) => task.id)).toEqual(["k:open"])
  expect(before.legacy.notes.map((note) => note.text)).toEqual(["regex parser"])

  await createTask(reloaded, chat.id, "t1", "1", "Still open", { metadata: { kannaLegacyTaskId: "k:open" } })

  const after = reloaded.getChatTasks(chat.id)
  expect(unmigratedLegacyTasks(after)).toEqual([])
  expect(after.legacy.tasks.find((task) => task.id === "k:open")?.migratedTo).toBe("1")
})

test("a retired copy of an old native task is history, not unfinished Kanna work", async () => {
  const { store, dir } = await openStore()
  const chat = await newChat(store)
  const oldMirror = [
    { v: 3, timestamp: 1, chatId: chat.id, type: "chat_task_created", taskId: "n:toolu_parent:8", subject: "probe", source: "native" },
    { v: 3, timestamp: 2, chatId: chat.id, type: "chat_task_created", taskId: "k:open", subject: "Still open", source: "kanna" },
  ]
  await appendFile(join(dir, "chat-tasks.jsonl"), `${oldMirror.map((event) => JSON.stringify(event)).join("\n")}\n`)
  const reloaded = (await openStore(dir)).store

  const projection = reloaded.getChatTasks(chat.id)
  expect(projection.legacy.tasks.map((task) => task.id)).toEqual(["n:toolu_parent:8", "k:open"])
  expect(unmigratedLegacyTasks(projection).map((task) => task.id)).toEqual(["k:open"])
})

test("dismissing the retired tasks clears them from the count, keeps them as history, and survives a restart", async () => {
  const { store, dir } = await openStore()
  const chat = await newChat(store)
  const legacy = [
    { v: 3, timestamp: 1, chatId: chat.id, type: "chat_task_created", taskId: "k:skip", subject: "Already done elsewhere", source: "kanna" },
  ]
  await appendFile(join(dir, "chat-tasks.jsonl"), `${legacy.map((event) => JSON.stringify(event)).join("\n")}\n`)
  const reloaded = (await openStore(dir)).store

  expect(await reloaded.dismissLegacyTasks(chat.id)).toEqual(["k:skip"])
  const restarted = (await openStore(dir)).store

  const projection = restarted.getChatTasks(chat.id)
  expect(unmigratedLegacyTasks(projection)).toEqual([])
  expect(projection.legacy.tasks.map((task) => [task.id, task.dismissed])).toEqual([["k:skip", true]])
})
