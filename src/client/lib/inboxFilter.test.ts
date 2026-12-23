import { describe, expect, test } from "vite-plus/test"
import type { InboxActivityItem, InboxThread, InboxThreadState } from "#shared/inbox/types.ts"
import { groupRecords, hasActiveFilter, inboxQuickCounts, oldestTimestamp, olderPageCursors, visibleRecords } from "#client/lib/inboxFilter.ts"

function thread(id: string, state: InboxThreadState, lastMessageAt: number, overrides: Partial<InboxThread> = {}): InboxThread {
  return {
    id,
    sourceKind: "webhook",
    sourceId: "h1",
    sourceName: "CI",
    threadKey: id,
    sender: "ada",
    messages: [],
    outbound: [],
    drafts: [],
    state,
    unread: false,
    lastMessageAt,
    replyCount: 0,
    muted: false,
    ...overrides,
  }
}

function item(id: string, ts: number, overrides: Partial<InboxActivityItem> = {}): InboxActivityItem {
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
    ...overrides,
  }
}

function ids(records: ReturnType<typeof visibleRecords>): string[] {
  return records.map((record) => record.id)
}

describe("visibleRecords", () => {
  test("the inbox tab holds live threads and attention items, unread first then newest", () => {
    const threads = [
      thread("old-unread", "needs_you", 100, { unread: true }),
      thread("new-read", "fyi", 300),
      thread("replied", "replied", 400),
      thread("archived", "archived", 500),
    ]
    const items = [item("quiet", 600), item("alarm", 200, { attention: true })]
    expect(ids(visibleRecords("inbox", threads, items, {}))).toEqual(["old-unread", "new-read", "alarm"])
  })

  test("snoozed threads leave every Inbox view except Snoozed, which shows only them", () => {
    const threads = [
      thread("awake", "needs_you", 100, { unread: true }),
      thread("asleep", "needs_you", 200, { unread: true, snoozedUntil: 9_000 }),
    ]
    const items = [item("alarm", 300, { attention: true })]
    for (const quick of ["all", "needs_you", "unread"] as const) {
      expect(ids(visibleRecords("inbox", threads, items, {}, quick))).not.toContain("asleep")
    }
    expect(ids(visibleRecords("inbox", threads, items, {}, "snoozed"))).toEqual(["asleep"])
    expect(inboxQuickCounts(threads, items, "")).toMatchObject({ all: 2, snoozed: 1 })
  })

  test("the activity tab holds every record newest first", () => {
    const threads = [thread("a", "archived", 500), thread("b", "needs_you", 100)]
    const items = [item("c", 300)]
    expect(ids(visibleRecords("activity", threads, items, {}))).toEqual(["a", "c", "b"])
  })

  test("source kind and attention filters narrow both threads and items", () => {
    const threads = [thread("w", "needs_you", 100), thread("m", "fyi", 200, { sourceKind: "mcp" })]
    const items = [item("i", 300, { attention: true, source: { kind: "webhook", hookId: "h", hookName: "CI" } })]
    expect(ids(visibleRecords("activity", threads, items, { sourceKind: "mcp" }))).toEqual(["m"])
    expect(ids(visibleRecords("activity", threads, items, { attentionOnly: true }))).toEqual(["i", "w"])
  })

  test("a project filter matches items only because threads carry no project", () => {
    const threads = [thread("t", "new", 100)]
    const items = [item("a", 200, { projectId: "p1" }), item("b", 300, { projectId: "p2" })]
    expect(ids(visibleRecords("activity", threads, items, { projectId: "p1" }))).toEqual(["a"])
  })
})

describe("hasActiveFilter", () => {
  test("is false for an empty filter and true once any field is set", () => {
    expect(hasActiveFilter({})).toBe(false)
    expect(hasActiveFilter({ attentionOnly: false })).toBe(false)
    expect(hasActiveFilter({ chatId: "c" })).toBe(true)
  })
})

describe("groupRecords", () => {
  const now = new Date(2026, 9, 20, 15, 0).getTime()

  test("names today and yesterday and starts a new group per local day", () => {
    const records = visibleRecords("activity", [], [
      item("a", new Date(2026, 9, 20, 9, 0).getTime()),
      item("b", new Date(2026, 9, 20, 1, 0).getTime()),
      item("c", new Date(2026, 9, 19, 23, 0).getTime()),
      item("d", new Date(2026, 9, 10, 12, 0).getTime()),
    ], {})
    const groups = groupRecords("activity", records, now)
    expect(groups.map((group) => group.label).slice(0, 2)).toEqual(["Today", "Yesterday"])
    expect(groups.map((group) => group.records.map((record) => record.id))).toEqual([["a", "b"], ["c"], ["d"]])
  })
})

describe("inbox grouping", () => {
  const now = new Date(2026, 9, 20, 15, 0).getTime()

  test("unread-first ordering never repeats a day heading (Today, Yesterday, Today)", () => {
    const threads = [
      thread("unread-yesterday", "needs_you", new Date(2026, 9, 19, 9, 0).getTime(), { unread: true }),
      thread("read-today", "fyi", new Date(2026, 9, 20, 9, 0).getTime()),
      thread("read-yesterday", "fyi", new Date(2026, 9, 19, 8, 0).getTime()),
      thread("read-today-early", "fyi", new Date(2026, 9, 20, 7, 0).getTime()),
    ]
    const groups = groupRecords("inbox", visibleRecords("inbox", threads, [], {}), now)
    expect(groups.map((group) => group.label)).toEqual(["Unread", "Today", "Yesterday"])
    expect(groups.map((group) => group.records.map((record) => record.id))).toEqual([
      ["unread-yesterday"],
      ["read-today", "read-today-early"],
      ["read-yesterday"],
    ])
  })

  test("a quick filter and a search narrow the inbox records", () => {
    const threads = [
      thread("pay", "needs_you", 300, { sender: "Ada", report: { verdict: "needs_you", summary: "Pay the invoice", at: 1, chatId: "c" } }),
      thread("news", "fyi", 200, { sender: "Newsletter" }),
      thread("fresh", "new", 100, { unread: true, sender: "Bob" }),
    ]
    expect(ids(visibleRecords("inbox", threads, [], {}, "fyi"))).toEqual(["news"])
    expect(ids(visibleRecords("inbox", threads, [], {}, "unread"))).toEqual(["fresh"])
    expect(ids(visibleRecords("inbox", threads, [], {}, "all", "INVOICE"))).toEqual(["pay"])
  })
})

describe("oldestTimestamp", () => {
  test("is null when nothing is loaded", () => {
    expect(oldestTimestamp([])).toBeNull()
    expect(oldestTimestamp(visibleRecords("activity", [thread("a", "fyi", 50)], [item("b", 20)], {}))).toBe(20)
  })
})

describe("olderPageCursors", () => {
  test("pages each kind from its own oldest record so a busy kind never hides the older rows of a quiet one", () => {
    const threads = [thread("a", "fyi", 100), thread("b", "fyi", 400)]
    const items = [item("c", 900), item("d", 700)]
    expect(olderPageCursors(threads, items, {})).toEqual({ threadBefore: 100, itemBefore: 700 })
  })

  test("starts from the top when nothing of a kind matches the filter", () => {
    const cursors = olderPageCursors([thread("a", "fyi", 100)], [item("c", 900)], { chatId: "none" })
    expect(cursors).toEqual({ threadBefore: Number.MAX_SAFE_INTEGER, itemBefore: Number.MAX_SAFE_INTEGER })
  })
})

describe("sent by agent filter", () => {
  test("keeps only threads the agent sent on and drops activity items", () => {
    const sentByAgent = thread("agent", "replied", 300, {
      outbound: [{ id: "o1", ts: 250, text: "on my way", by: "agent", status: "sent" }],
    })
    const sentByYou = thread("you", "replied", 400, {
      outbound: [{ id: "o2", ts: 350, text: "hi", by: "you", status: "sent" }],
    })
    const records = visibleRecords("activity", [sentByAgent, sentByYou, thread("quiet", "fyi", 200)], [item("i1", 100)], { sentByAgent: true })
    expect(ids(records)).toEqual(["agent"])
    expect(hasActiveFilter({ sentByAgent: true })).toBe(true)
  })
})
