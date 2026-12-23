import { describe, expect, test } from "vite-plus/test"
import { STORE_VERSION } from "#shared/types.ts"
import { createEmptyState } from "#server/events.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import { applyStoreEvent } from "#server/event-store-apply.ts"


const TS = 1_700_000_000_000

function makeState() {
  return createEmptyState()
}

function makeBaseChat() {
  return {
    id: "chat-1",
    projectId: "proj-1",
    title: "C",
    createdAt: TS,
    updatedAt: TS,
    unread: false,
    provider: null as null,
    planMode: false,
    sessionTokensByProvider: {} as Record<string, string | null>,
    sourceHash: null as null,
    pendingForkSessionToken: null as null,
    hasMessages: false,
    lastTurnOutcome: null as null,
  }
}

describe("applyStoreEvent — chat events", () => {
  test("chat_renamed updates title", () => {
    const state = makeState()
    state.chatsById.set("chat-1", makeBaseChat())
    applyStoreEvent(
      { v: STORE_VERSION, type: "chat_renamed", timestamp: TS + 1, chatId: "chat-1", title: "New" },
      state,
      new Map(),
      new Map(),
    )
    expect(state.chatsById.get("chat-1")?.title).toBe("New")
  })
})


describe("applyStoreEvent — message_appended", () => {
  test("appends to legacyMessagesByChatId and marks hasMessages", () => {
    const state = makeState()
    state.chatsById.set("chat-1", makeBaseChat())
    const legacy = new Map<string, TranscriptEntry[]>()
    applyStoreEvent(
      {
        v: STORE_VERSION,
        type: "message_appended",
        timestamp: TS,
        chatId: "chat-1",
        entry: { kind: "user_prompt", content: "hello", createdAt: TS, _id: "entry-1" } as TranscriptEntry,
      },
      state,
      legacy,
      new Map(),
    )
    expect(legacy.get("chat-1")?.length).toBe(1)
    expect(state.chatsById.get("chat-1")?.hasMessages).toBe(true)
  })
})
