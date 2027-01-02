import { describe, expect, test } from "vite-plus/test"
import { CLOUD_ENVIRONMENT_ID, defaultRunEnvironment, LOCAL_ENVIRONMENT_ID } from "#shared/run-environments/settings.ts"
import { EventStore } from "#server/event-store.ts"
import type { AgentCoordinatorArgs } from "#server/agent-coordinator-types.ts"
import { chatEnvironment } from "#server/run-scheduler/chat-runs.ts"
import { recoverQueuedMessages } from "#server/queued-message-recovery.ts"
import { hangingClaudeSession } from "#server/test-helpers/hanging-claude-session.ts"
import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"
import { PARKED_QUESTION_ID, parkingClaudeSession } from "#server/test-helpers/parking-claude-session.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"

const ONE_SLOT = { ...defaultRunEnvironment("local"), slots: 1, keptSlots: 0 }

async function openStore(storage: InMemoryStorageBackend): Promise<EventStore> {
  const store = new EventStore("/virtual-runs", storage)
  await store.initialize()
  return store
}

async function openChats(store: EventStore, ...names: string[]): Promise<string[]> {
  const ids: string[] = []
  for (const name of names) {
    const project = await store.openProject(`/tmp/runs-${name}`)
    ids.push((await store.createChat(project.id)).id)
  }
  return ids
}

function startKanna(store: EventStore, args: Partial<AgentCoordinatorArgs> = {}) {
  const coordinator = createOfflineCoordinator({
    store,
    onStateChange: () => {},
    getAppSettingsSnapshot: () => ({ runEnvironments: [ONE_SLOT] }),
    startClaudeSession: hangingClaudeSession(),
    ...args,
  })
  return {
    coordinator,
    send: (chatId: string, content: string, sentBy?: "board") =>
      coordinator.send({ type: "chat.send", chatId, content, provider: "claude", model: "claude-opus-4-5" }, sentBy),
  }
}

describe("chat runs", () => {
  test("a chat runs in the environment it chose while that one is on, and in the default environment otherwise", () => {
    const local = { ...defaultRunEnvironment("local"), isDefault: false }
    const cloud = { ...defaultRunEnvironment("cloud"), isDefault: true }
    const placed = (environmentId: string | undefined, environments = [local, cloud]) => chatEnvironment({ environmentId }, environments).id
    expect(placed(undefined)).toBe(CLOUD_ENVIRONMENT_ID)
    expect(placed(LOCAL_ENVIRONMENT_ID)).toBe(LOCAL_ENVIRONMENT_ID)
    expect(placed("removed-environment")).toBe(CLOUD_ENVIRONMENT_ID)
    expect(placed(LOCAL_ENVIRONMENT_ID, [{ ...local, enabled: false }, cloud])).toBe(CLOUD_ENVIRONMENT_ID)
    expect(placed(undefined, [])).toBe(LOCAL_ENVIRONMENT_ID)
  })

  test("a run waiting for a slot is still in line, with its origin, after Kanna restarts", async () => {
    const storage = new InMemoryStorageBackend()
    const store = await openStore(storage)
    const [busy, card] = await openChats(store, "busy", "card")
    const before = startKanna(store)
    await before.send(busy, "work")
    await before.send(card, "from a card", "board")
    await before.send(busy, "more work")
    expect(before.coordinator.hasActiveTurn(card)).toBe(false)

    const reopened = await openStore(storage)
    const after = startKanna(reopened)
    try {
      await recoverQueuedMessages({
        listChatsWithQueuedMessages: () => [busy, card],
        maybeStartNextQueuedMessage: (chatId, options) => after.coordinator.maybeStartNextQueuedMessage(chatId, options),
      })
      expect(after.coordinator.hasActiveTurn(busy)).toBe(true)
      expect(after.coordinator.runs.waitingRuns()).toMatchObject([
        { chatId: card, origin: "board", reason: { kind: "slots_full" } },
      ])

      await after.coordinator.cancel(busy)
      await waitFor(() => after.coordinator.hasActiveTurn(card))
      expect(reopened.getQueuedMessages(card)).toEqual([])
    } finally {
      await before.coordinator.dispose()
      await after.coordinator.dispose()
    }
  })

  test("a run that waits while Kanna shuts down is not started, so its message is still queued afterwards", async () => {
    const storage = new InMemoryStorageBackend()
    const store = await openStore(storage)
    const [busy, next] = await openChats(store, "busy", "next")
    const { coordinator, send } = startKanna(store)
    await send(busy, "work")
    await send(next, "work after that")

    for (const chatId of coordinator.placement.beginShutdown()) await coordinator.cancel(chatId)
    await coordinator.maybeStartNextQueuedMessage(next)
    expect([busy, next].filter((chatId) => coordinator.hasActiveTurn(chatId))).toEqual([])
    await coordinator.dispose()

    expect((await openStore(storage)).getQueuedMessages(next)).toMatchObject([{ content: "work after that" }])
  })

  test("a run that waits starts when the settings give it a slot", async () => {
    const store = await openStore(new InMemoryStorageBackend())
    const [busy, next] = await openChats(store, "busy", "next")
    const settings = { slots: 1, changed: () => {} }
    const { coordinator, send } = startKanna(store, {
      getAppSettingsSnapshot: () => ({ runEnvironments: [{ ...ONE_SLOT, slots: settings.slots }] }),
      onAppSettingsChange: (listener) => { settings.changed = listener },
    })
    try {
      await send(busy, "work")
      await send(next, "work beside it")
      expect(coordinator.hasActiveTurn(next)).toBe(false)

      settings.slots = 2
      settings.changed()
      await waitFor(() => coordinator.hasActiveTurn(next))
    } finally {
      await coordinator.dispose()
    }
  })

  test("chats in one folder work at the same time and each names the other until it stops", async () => {
    const store = await openStore(new InMemoryStorageBackend())
    const project = await store.openProject("/tmp/runs-shared")
    const first = (await store.createChat(project.id)).id
    const second = (await store.createChat(project.id)).id
    const [elsewhere] = await openChats(store, "elsewhere")
    const { coordinator, send } = startKanna(store, {
      getAppSettingsSnapshot: () => ({ runEnvironments: [{ ...ONE_SLOT, slots: 3 }] }),
    })
    const sharing = () =>
      Object.fromEntries(coordinator.placement.runsSnapshot().running.map((run) => [run.chatId, run.sharesFolderWith]))
    try {
      await send(first, "work")
      await send(second, "work beside it")
      await send(elsewhere, "work in another folder")
      expect(sharing()).toEqual({ [first]: [second], [second]: [first], [elsewhere]: [] })

      await coordinator.cancel(first)
      await waitFor(() => !coordinator.hasActiveTurn(first))
      expect(sharing()).toEqual({ [second]: [], [elsewhere]: [] })
    } finally {
      await coordinator.dispose()
    }
  })

  test("a chat that asks a question lets another chat work until it is answered", async () => {
    const store = await openStore(new InMemoryStorageBackend())
    const [asking, other] = await openChats(store, "asking", "other")
    const parked = parkingClaudeSession()
    const hanging = hangingClaudeSession()
    const { coordinator, send } = startKanna(store, {
      startClaudeSession: (args) => (args.chatId === asking ? parked.start(args) : hanging()),
    })
    try {
      await send(asking, "ask me something")
      await waitFor(() => coordinator.runs.runningRuns().length === 0, 2000, "the slot of the asking chat")
      await send(other, "work meanwhile")
      expect(coordinator.placement.runsSnapshot()).toMatchObject({
        running: [{ chatId: other, origin: "user", slot: "shared" }],
        waiting: [{ chatId: asking, reason: { kind: "needs_answer" } }],
      })

      await coordinator.respondTool({
        type: "chat.respondTool",
        chatId: asking,
        toolUseId: PARKED_QUESTION_ID,
        result: { questions: [], answers: { provider: ["claude"] } },
      })
      await waitFor(() => coordinator.runs.waitingRuns().length === 1, 2000, "the answered chat to line up")
      expect(coordinator.runs.waitingRuns()).toMatchObject([{ chatId: asking, resuming: true }])

      await coordinator.cancel(other)
      await waitFor(() => coordinator.runs.runningRuns().some((run) => run.chatId === asking))
    } finally {
      await coordinator.dispose()
    }
  })

  test("an environment variable changed in settings reaches the next turn of an open chat", async () => {
    const store = await openStore(new InMemoryStorageBackend())
    const [chatId] = await openChats(store, "variables")
    let region = "eu"
    const seen: string[] = []
    const hanging = hangingClaudeSession()
    const { coordinator, send } = startKanna(store, {
      getRunVariables: () => ({ REGION: region }),
      startClaudeSession: (args) => {
        seen.push(args.variables?.REGION ?? "missing")
        return hanging()
      },
    })
    try {
      await send(chatId, "first")
      await waitFor(() => coordinator.hasActiveTurn(chatId))
      await coordinator.cancel(chatId)
      region = "us"
      await send(chatId, "second")
      await waitFor(() => seen.length === 2)
      expect(seen).toEqual(["eu", "us"])
    } finally {
      await coordinator.dispose()
    }
  })
})
