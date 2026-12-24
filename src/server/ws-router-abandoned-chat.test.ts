import { expect, test, vi } from "vite-plus/test"
import { createTestWsRouter, RouterClient } from "#server/test-helpers/ws-router-harness.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"

async function setup() {
  const store = createTestEventStore(`/virtual-abandoned-chat-${crypto.randomUUID()}`)
  await store.initialize()
  const project = await store.openProject("/tmp/project")
  const chat = await store.createChat(project.id)
  const scheduledChecks: Array<() => void> = []
  const referencedChatIds = new Set<string>()
  const router = createTestWsRouter({
    store,
    scheduleChatCheck: (run) => {
      scheduledChecks.push(run)
      return () => {}
    },
    referencedChatIds: () => referencedChatIds,
  })
  const open = (subscriptionId: string) => {
    const ws = new RouterClient(router).open()
    return {
      subscribe: () => ws.subscribe(subscriptionId, { type: "chat", chatId: chat.id }),
      unsubscribe: () => ws.unsubscribe(subscriptionId),
    }
  }
  return { store, chat, router, scheduledChecks, referencedChatIds, open }
}

test("deletes an empty chat once the user navigates away without typing", async () => {
  const { store, chat, router, scheduledChecks, open } = await setup()
  const viewer = open("chat-sub")
  await viewer.subscribe()
  await viewer.unsubscribe()

  expect(store.getChat(chat.id)?.id).toBe(chat.id)
  expect(scheduledChecks).toHaveLength(1)
  scheduledChecks[0]()

  await vi.waitFor(() => expect(store.getChat(chat.id)).toBeNull())
  router.dispose()
})

test("keeps an empty chat that another tab is still viewing", async () => {
  const { store, chat, router, scheduledChecks, open } = await setup()
  const leaving = open("chat-sub-a")
  const staying = open("chat-sub-b")
  await leaving.subscribe()
  await staying.subscribe()
  await leaving.unsubscribe()

  scheduledChecks[0]()
  await new Promise((resolve) => setImmediate(resolve))

  expect(store.getChat(chat.id)?.id).toBe(chat.id)
  router.dispose()
})

test("keeps an empty chat that an integration points at", async () => {
  const { store, chat, router, scheduledChecks, referencedChatIds, open } = await setup()
  referencedChatIds.add(chat.id)
  const viewer = open("chat-sub")
  await viewer.subscribe()
  await viewer.unsubscribe()

  scheduledChecks[0]()
  await new Promise((resolve) => setImmediate(resolve))

  expect(store.getChat(chat.id)?.id).toBe(chat.id)
  router.dispose()
})
