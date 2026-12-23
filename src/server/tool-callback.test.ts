import { afterEach, describe, expect, test } from "vite-plus/test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { POLICY_DEFAULT } from "#shared/permission-policy.ts"
import { createToolCallbackService } from "#server/tool-callback.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"

const tempDirs: string[] = []

afterEach(async () => {
  await new Promise<void>((r) => setTimeout(r, 50))
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function newTestStore() {
  const dir = await mkdtemp(path.join(tmpdir(), "kanna-toolcb-"))
  tempDirs.push(dir)
  const store = createTestEventStore(dir)
  await store.initialize()
  return { store, dir }
}

const baseInput = {
  chatId: "chat-1",
  sessionId: "sess-1",
  toolUseId: "tu-1",
  toolName: "ask_user_question",
  args: { questions: [{ q: "ok?" }] },
  chatPolicy: POLICY_DEFAULT,
  cwd: "/tmp/project",
}

describe("tool-callback durable protocol", () => {
  test("auto-deny short-circuits with deny decision", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => 1_000,
    })
    const res = await svc.submit({
      ...baseInput,
      toolName: "mcp__kanna__bash",
      args: { command: "rm -rf /" },
    })
    expect(res.decision.kind).toBe("deny")
    expect(res.status).toBe("answered")
  })

  test("ask verdict creates pending record and awaits answer()", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => 1_000,
    })
    const pending = svc.submit(baseInput)
    await new Promise<void>((r) => setTimeout(r, 0))
    const list = await store.listPendingToolRequests("chat-1")
    expect(list).toHaveLength(1)
    await svc.answer(list[0].id, { kind: "answer", payload: { answer: "yes" } })
    const res = await pending
    expect(res.status).toBe("answered")
    expect(res.decision.payload).toEqual({ answer: "yes" })
  })

  test("idempotent retry returns same decision without duplicating UI prompt", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => 1_000,
    })
    const first = svc.submit(baseInput)
    const second = svc.submit(baseInput)
    await new Promise<void>((r) => setTimeout(r, 0))
    expect(await store.listPendingToolRequests("chat-1")).toHaveLength(1)
    const list = await store.listPendingToolRequests("chat-1")
    await svc.answer(list[0].id, { kind: "answer", payload: 1 })
    expect((await first).decision.payload).toBe(1)
    expect((await second).decision.payload).toBe(1)
  })

  test("same toolUseId with mutated args → arg_mismatch fail closed", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => 1_000,
    })
    void svc.submit(baseInput)
    await new Promise<void>((r) => setTimeout(r, 0))
    const list = await store.listPendingToolRequests("chat-1")
    await svc.answer(list[0].id, { kind: "answer", payload: "first" })

    const mutated = svc.submit({ ...baseInput, args: { questions: [{ q: "different?" }] } })
    const res = await mutated
    expect(res.status).toBe("arg_mismatch")
    expect(res.decision.kind).toBe("deny")
    expect(res.mismatchReason).toContain("canonicalArgsHash")
  })

  test("same toolUseId across different chats does NOT trip arg_mismatch", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => 1_000,
    })
    void svc.submit({ ...baseInput, chatId: "chat-A", sessionId: "sess-A", toolUseId: "2" })
    await new Promise<void>((r) => setTimeout(r, 0))
    const listA = await store.listPendingToolRequests("chat-A")
    await svc.answer(listA[0].id, { kind: "answer", payload: "ok" })

    const second = svc.submit({
      ...baseInput,
      chatId: "chat-B",
      sessionId: "sess-B",
      toolUseId: "2",
      args: { questions: [{ q: "from chat B" }] },
    })
    await new Promise<void>((r) => setTimeout(r, 0))
    const listB = await store.listPendingToolRequests("chat-B")
    expect(listB).toHaveLength(1)
    await svc.answer(listB[0].id, { kind: "answer", payload: "B-ok" })
    const res = await second
    expect(res.status).toBe("answered")
    expect(res.decision.payload).toBe("B-ok")
  })

  test("cancelAllForChat resolves all pending as canceled", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => 1_000,
    })
    const p = svc.submit(baseInput)
    await new Promise<void>((r) => setTimeout(r, 0))
    await svc.cancelAllForChat("chat-1", "session shutdown")
    const res = await p
    expect(res.status).toBe("canceled")
  })

  test("pending records never auto-expire (timeout removed to match upstream Claude Code)", async () => {
    const { store } = await newTestStore()
    let nowVal = 1_000
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => nowVal,
    })
    const p = svc.submit(baseInput)
    await waitFor(() => store.listPendingToolRequests("chat-1").length === 1)
    nowVal = 1_000 + 24 * 60 * 60 * 1000
    const list = store.listPendingToolRequests("chat-1")
    expect(list).toHaveLength(1)
    expect(list[0].expiresAt).toBe(Number.MAX_SAFE_INTEGER)
    await svc.cancel(list[0].id, "test-cleanup")
    const res = await p
    expect(res.status).toBe("canceled")
  })

  test("server-restart resolves persisted pending as session_closed", async () => {
    const { store } = await newTestStore()
    const svc1 = createToolCallbackService({ store, serverSecret: "secret", now: () => 1_000 })
    void svc1.submit(baseInput)
    await waitFor(() => store.listPendingToolRequests("chat-1").length === 1)
    const [pending] = store.listPendingToolRequests("chat-1")
    const svc2 = createToolCallbackService({ store, serverSecret: "secret", now: () => 2_000 })
    await svc2.recoverOnStartup()
    expect(store.listPendingToolRequests("chat-1")).toEqual([])
    expect(store.getToolRequest(pending.id)).toMatchObject({
      status: "session_closed",
      decision: { kind: "deny", reason: "server_restarted" },
    })
  })

  test("onStateChange fires on submit (ask), answer, cancel, and cancelAllForChat", async () => {
    const { store } = await newTestStore()
    const events: string[] = []
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => 1_000,
      onStateChange: (chatId) => events.push(chatId),
    })

    const p1 = svc.submit(baseInput)
    await new Promise<void>((r) => setTimeout(r, 0))
    expect(events).toEqual(["chat-1"])

    const list1 = await store.listPendingToolRequests("chat-1")
    await svc.answer(list1[0].id, { kind: "answer", payload: "y" })
    await p1
    expect(events).toEqual(["chat-1", "chat-1"])

    const p2 = svc.submit({ ...baseInput, toolUseId: "tu-2" })
    await new Promise<void>((r) => setTimeout(r, 0))
    const list2 = await store.listPendingToolRequests("chat-1")
    await svc.cancel(list2[0].id, "manual")
    await p2
    expect(events.length).toBe(4)

    void svc.submit({ ...baseInput, toolUseId: "tu-3" })
    await new Promise<void>((r) => setTimeout(r, 0))
    await svc.cancelAllForChat("chat-1", "chat_cancelled")
    expect(events.length).toBe(6)
    expect(events.every((c) => c === "chat-1")).toBe(true)
  })

  test("onStateChange does NOT fire for auto-allow / auto-deny (no visible pending)", async () => {
    const { store } = await newTestStore()
    const events: string[] = []
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => 1_000,
      onStateChange: (chatId) => events.push(chatId),
    })
    await svc.submit({
      ...baseInput,
      toolName: "mcp__kanna__bash",
      args: { command: "rm -rf /" },
    })
    expect(events).toEqual([])
  })

  test("arg_mismatch record is durably persisted before submit returns", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({
      store, serverSecret: "secret", now: () => 1_000,
    })
    void svc.submit(baseInput)
    await new Promise<void>((r) => setTimeout(r, 0))
    const list = await store.listPendingToolRequests("chat-1")
    await svc.answer(list[0].id, { kind: "answer", payload: "ok" })

    await svc.submit({ ...baseInput, args: { questions: [{ q: "diff" }] } })
    const all = await store.scanAllToolRequests()
    const mismatch = all.find((r) => r.status === "arg_mismatch")
    expect(mismatch).toBeDefined()
    expect(mismatch?.toolUseId).toBe("tu-1")
  })
})

describe("tool-callback pending dedup (duplicate ask prevention)", () => {
  test("re-delivered pending ask with a new toolUseId does not duplicate the pending record", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({ store, serverSecret: "secret", now: () => 1_000 })

    const first = svc.submit(baseInput)
    const second = svc.submit({ ...baseInput, toolUseId: "tu-2" })
    await new Promise<void>((r) => setTimeout(r, 0))

    const pending = await store.listPendingToolRequests("chat-1")
    expect(pending).toHaveLength(1)

    await svc.answer(pending[0].id, { kind: "answer", payload: { ok: true } })
    expect((await first).status).toBe("answered")
    expect((await second).status).toBe("answered")
  })

  test("an identical ask issued AFTER the prior is answered creates a fresh pending record", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({ store, serverSecret: "secret", now: () => 1_000 })

    const first = svc.submit(baseInput)
    await new Promise<void>((r) => setTimeout(r, 0))
    const p1 = await store.listPendingToolRequests("chat-1")
    expect(p1).toHaveLength(1)
    await svc.answer(p1[0].id, { kind: "answer", payload: { ok: true } })
    await first

    const second = svc.submit({ ...baseInput, toolUseId: "tu-9" })
    await new Promise<void>((r) => setTimeout(r, 0))
    const p2 = await store.listPendingToolRequests("chat-1")
    expect(p2).toHaveLength(1)
    expect(p2[0].status).toBe("pending")

    await svc.answer(p2[0].id, { kind: "answer", payload: { ok: true } })
    expect((await second).status).toBe("answered")
  })

  test("cancelAllForChat clears the dedup index so a later ask re-prompts", async () => {
    const { store } = await newTestStore()
    const svc = createToolCallbackService({ store, serverSecret: "secret", now: () => 1_000 })

    const first = svc.submit(baseInput)
    await new Promise<void>((r) => setTimeout(r, 0))
    await svc.cancelAllForChat("chat-1", "user-cancel")
    expect((await first).status).toBe("canceled")

    const second = svc.submit({ ...baseInput, toolUseId: "tu-7" })
    await new Promise<void>((r) => setTimeout(r, 0))
    const pending = await store.listPendingToolRequests("chat-1")
    expect(pending).toHaveLength(1)
    await svc.answer(pending[0].id, { kind: "answer", payload: { ok: true } })
    expect((await second).status).toBe("answered")
  })
})
