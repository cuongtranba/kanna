import { beforeEach, describe, expect, test } from "vite-plus/test"
import type { InboxActivityItem, InboxDraft, InboxSnapshot, InboxThread } from "#shared/inbox/types.ts"
import { displayedReplyDraft, selectInboxItems, selectInboxThreads, selectSelectedThread, useInboxStore } from "#client/stores/inboxStore.ts"

function thread(id: string, lastMessageAt: number): InboxThread {
  return {
    id,
    sourceKind: "webhook",
    sourceId: "h",
    sourceName: "CI",
    threadKey: id,
    sender: "ada",
    messages: [],
    outbound: [],
    drafts: [],
    state: "needs_you",
    unread: true,
    lastMessageAt,
    replyCount: 0,
    muted: false,
  }
}

function item(id: string, ts: number): InboxActivityItem {
  return {
    id,
    ts,
    subject: "kanna.turn.finished",
    source: { kind: "store", log: "turns" },
    title: "Turn finished",
    preview: "",
    payload: {},
    attention: false,
    unread: false,
  }
}

function snapshot(threads: InboxThread[], items: InboxActivityItem[], unreadCount = 0): InboxSnapshot {
  return { threads, items, unreadCount, total: threads.length + items.length }
}

beforeEach(() => {
  useInboxStore.setState(useInboxStore.getInitialState())
})

describe("applySnapshot", () => {
  test("an empty snapshot keeps the shared empty references so selectors do not re-render", () => {
    const before = useInboxStore.getState()
    useInboxStore.getState().applySnapshot(snapshot([], []))
    const after = useInboxStore.getState()
    expect(selectInboxThreads(after)).toBe(selectInboxThreads(before))
    expect(selectInboxItems(after)).toBe(selectInboxItems(before))
  })

  test("a snapshot replaces recent records but keeps older pages already loaded", () => {
    useInboxStore.getState().applySnapshot(snapshot([thread("t2", 200), thread("t1", 100)], []))
    useInboxStore.getState().appendPage({ threads: [thread("t0", 50)], items: [item("i0", 40)] })
    useInboxStore.getState().applySnapshot(snapshot([thread("t3", 300), thread("t2", 200), thread("t1", 100)], [], 2))
    const state = useInboxStore.getState()
    expect(state.threads.map((entry) => entry.id)).toEqual(["t3", "t2", "t1", "t0"])
    expect(state.unreadCount).toBe(2)
  })
})

describe("appendPage", () => {
  test("marks the history exhausted when a page is empty and a new filter re-opens it", () => {
    useInboxStore.getState().appendPage({ threads: [], items: [] })
    expect(useInboxStore.getState().olderExhausted).toBe(true)
    useInboxStore.getState().setFilter({ attentionOnly: true })
    expect(useInboxStore.getState().olderExhausted).toBe(false)
  })
})

describe("filter transitions", () => {
  test("toggling needs-attention flips it on and back off while keeping other filters", () => {
    useInboxStore.getState().setProjectFilter("p1")
    useInboxStore.getState().toggleAttentionOnly()
    expect(useInboxStore.getState().filter).toEqual({ projectId: "p1", attentionOnly: true })
    useInboxStore.getState().toggleAttentionOnly()
    expect(useInboxStore.getState().filter.attentionOnly).toBeUndefined()
    expect(useInboxStore.getState().filter.projectId).toBe("p1")
  })

  test("selecting a source kind replaces the previous one and selecting it again clears it", () => {
    useInboxStore.getState().toggleSourceKind("webhook")
    expect(useInboxStore.getState().filter.sourceKind).toBe("webhook")
    useInboxStore.getState().toggleSourceKind("webhook")
    expect(useInboxStore.getState().filter.sourceKind).toBeUndefined()
  })

  test("a null project or chat clears that filter and every change re-opens exhausted history", () => {
    useInboxStore.getState().setChatFilter("c1")
    expect(useInboxStore.getState().filter.chatId).toBe("c1")
    useInboxStore.getState().appendPage({ threads: [], items: [] })
    useInboxStore.getState().setChatFilter(null)
    expect(useInboxStore.getState().filter.chatId).toBeUndefined()
    expect(useInboxStore.getState().olderExhausted).toBe(false)
  })
})

describe("selection and drafts", () => {
  test("selects a thread by id and resolves it from the loaded threads", () => {
    useInboxStore.getState().applySnapshot(snapshot([thread("t1", 100)], []))
    useInboxStore.getState().select("t1")
    expect(selectSelectedThread(useInboxStore.getState())?.id).toBe("t1")
    useInboxStore.getState().select("gone")
    expect(selectSelectedThread(useInboxStore.getState())).toBeNull()
  })

  test("toggling raw twice returns to the shared empty reference", () => {
    const initial = useInboxStore.getState().rawOpen
    useInboxStore.getState().toggleRaw("m1")
    expect(useInboxStore.getState().rawOpen.m1).toBe(true)
    useInboxStore.getState().toggleRaw("m1")
    expect(useInboxStore.getState().rawOpen).toBe(initial)
  })

  test("typing wins over the agent's draft, and a dismissed draft does not come back but a newer one seeds", () => {
    const first: InboxDraft = { id: "d1", text: "first draft", at: 1, origin: "triage" }
    const second: InboxDraft = { id: "d2", text: "second draft", at: 2, origin: "ask" }
    const store = useInboxStore.getState()
    expect(displayedReplyDraft(useInboxStore.getState().replyDrafts.t1, [first])).toBe("first draft")
    store.setReplyDraft("t1", "typed")
    expect(displayedReplyDraft(useInboxStore.getState().replyDrafts.t1, [first])).toBe("typed")
    store.settleReplyDraft("t1", first.id)
    expect(displayedReplyDraft(useInboxStore.getState().replyDrafts.t1, [first])).toBe("")
    expect(displayedReplyDraft(useInboxStore.getState().replyDrafts.t1, [first, second])).toBe("second draft")
  })

  test("loading a draft version puts its text in the box even after the draft was dismissed", () => {
    const first: InboxDraft = { id: "d1", text: "first draft", at: 1, origin: "triage" }
    useInboxStore.getState().settleReplyDraft("t1", first.id)
    useInboxStore.getState().loadDraftVersion("t1", first)
    expect(displayedReplyDraft(useInboxStore.getState().replyDrafts.t1, [first])).toBe("first draft")
  })
})
