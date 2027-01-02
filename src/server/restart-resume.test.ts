import { describe, expect, test } from "vite-plus/test"
import { AUTO_CONTINUE_EVENT_VERSION } from "#server/auto-continue/events.ts"
import type { EventStore } from "#server/event-store.ts"
import {
  RESTART_RESUME_PROMPT,
  RESTART_RESUME_WINDOW_MS,
  queueResumeForCrashedTurns,
  stopTurnsForShutdown,
} from "#server/restart-resume.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"

let storeSeq = 0

async function storeWithChat(): Promise<{ store: EventStore; chatId: string; dataDir: string }> {
  storeSeq += 1
  const dataDir = `/virtual-restart-resume-${storeSeq}`
  const store = createTestEventStore(dataDir)
  await store.initialize()
  const project = await store.openProject(`/tmp/restart-resume-${storeSeq}`)
  const chat = await store.createChat(project.id)
  return { store, chatId: chat.id, dataDir }
}

function startTurn(store: EventStore, chatId: string, runOrigin: RunOrigin = "user"): Promise<void> {
  return store.recordTurnStarted(chatId, { provider: "claude", model: "opus", planMode: false, runOrigin })
}

function armLoop(store: EventStore, chatId: string): Promise<void> {
  return store.appendAutoContinueEvent({
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "loop_armed",
    timestamp: Date.now(),
    chatId,
    scheduleId: "loop-1",
    subagentId: "worker",
    prompt: "keep going",
    parallelism: 1,
  })
}

function queuedContents(store: EventStore, chatId: string): string[] {
  return store.getQueuedMessages(chatId).map((message) => message.content)
}

describe("stopTurnsForShutdown", () => {
  test("queues a resume message for a turn the shutdown cuts off, before cancelling it", async () => {
    const { store, chatId } = await storeWithChat()
    await startTurn(store, chatId)
    const queuedAtCancel: string[][] = []

    await stopTurnsForShutdown({ store }, [chatId], async (id) => {
      queuedAtCancel.push(queuedContents(store, id))
      await store.recordTurnCancelled(id)
    })

    expect(queuedAtCancel).toEqual([[RESTART_RESUME_PROMPT]])
    expect(store.getQueuedMessages(chatId)[0]?.runOrigin).toBe("user")
  })

  test("still cancels a turn it does not resume", async () => {
    const { store, chatId } = await storeWithChat()
    await startTurn(store, chatId, "cron")
    const cancelled: string[] = []

    await stopTurnsForShutdown({ store }, [chatId], async (id) => { cancelled.push(id) })

    expect(cancelled).toEqual([chatId])
    expect(queuedContents(store, chatId)).toEqual([])
  })

  test("leaves an armed loop to the loop wake recovery", async () => {
    const { store, chatId } = await storeWithChat()
    await armLoop(store, chatId)
    await startTurn(store, chatId, "loop")

    await stopTurnsForShutdown({ store }, [chatId], async () => {})

    expect(queuedContents(store, chatId)).toEqual([])
  })

  test("adds nothing when the chat already holds a queued message", async () => {
    const { store, chatId } = await storeWithChat()
    await startTurn(store, chatId)
    await store.enqueueMessage(chatId, { content: "then run the tests", attachments: [] })

    await stopTurnsForShutdown({ store }, [chatId], async () => {})

    expect(queuedContents(store, chatId)).toEqual(["then run the tests"])
  })
})

describe("queueResumeForCrashedTurns", () => {
  test("queues a resume message for a turn that never ended, and survives a store reload", async () => {
    const { store, chatId, dataDir } = await storeWithChat()
    await startTurn(store, chatId)
    await store.flush()
    const reloaded = createTestEventStore(dataDir)
    await reloaded.initialize()

    const resumed = await queueResumeForCrashedTurns({ store: reloaded, now: () => Date.now() })

    expect(resumed).toEqual([chatId])
    expect(queuedContents(reloaded, chatId)).toEqual([RESTART_RESUME_PROMPT])
  })

  test("ignores turns that finished, failed or were cancelled", async () => {
    const { store, chatId } = await storeWithChat()
    await startTurn(store, chatId)
    await store.recordTurnFinished(chatId)
    await startTurn(store, chatId)
    await store.recordTurnCancelled(chatId)

    expect(await queueResumeForCrashedTurns({ store, now: () => Date.now() })).toEqual([])
    expect(queuedContents(store, chatId)).toEqual([])
  })

  test("does not resume a turn whose chat has been silent longer than the window", async () => {
    const { store, chatId } = await storeWithChat()
    await startTurn(store, chatId)

    const resumed = await queueResumeForCrashedTurns({ store, now: () => Date.now() + RESTART_RESUME_WINDOW_MS + 60_000 })

    expect(resumed).toEqual([])
    expect(queuedContents(store, chatId)).toEqual([])
  })

  test("does not queue twice when a second boot follows before the resume started", async () => {
    const { store, chatId } = await storeWithChat()
    await startTurn(store, chatId)

    await queueResumeForCrashedTurns({ store, now: () => Date.now() })
    await queueResumeForCrashedTurns({ store, now: () => Date.now() })

    expect(queuedContents(store, chatId)).toEqual([RESTART_RESUME_PROMPT])
  })

  test("skips cron turns and armed loops, which have their own recovery", async () => {
    const cron = await storeWithChat()
    await startTurn(cron.store, cron.chatId, "cron")
    const loop = await storeWithChat()
    await armLoop(loop.store, loop.chatId)
    await startTurn(loop.store, loop.chatId, "loop")

    expect(await queueResumeForCrashedTurns({ store: cron.store, now: () => Date.now() })).toEqual([])
    expect(await queueResumeForCrashedTurns({ store: loop.store, now: () => Date.now() })).toEqual([])
  })
})
