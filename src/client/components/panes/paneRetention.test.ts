import { describe, expect, test } from "vite-plus/test"
import type { PaneTab } from "#client/lib/paneTree/index.ts"
import {
  noteTabActivated,
  selectRetainedTabIds,
} from "#client/components/panes/paneRetention.ts"

type FixtureKind = "chat" | "changes" | "terminal" | "page"

function targetFor(tabId: string, kind: FixtureKind): PaneTab["target"] {
  if (kind === "terminal") return { kind, terminalId: tabId }
  if (kind === "page") return { kind, page: "projects", path: "/" }
  if (kind === "chat") return { kind, chatId: tabId }
  return { kind }
}

function tab(tabId: string, kind: FixtureKind): PaneTab {
  return { tabId, target: targetFor(tabId, kind), createdAt: 0 }
}

describe("selectRetainedTabIds", () => {
  test("retains the active tab even when the cap leaves no room for anything else", () => {
    const tabs = [tab("chat", "chat"), tab("changes", "changes")]

    expect(selectRetainedTabIds({ tabs, activeTabId: "chat", recency: [], cap: 0 })).toEqual([
      "chat",
    ])
  })

  test("retains nothing when no tab is active and the cap is zero", () => {
    const tabs = [tab("chat", "chat")]

    expect(selectRetainedTabIds({ tabs, activeTabId: null, recency: [], cap: 0 })).toEqual([])
  })

  test("retains every terminal tab regardless of recency or cap", () => {
    const tabs = [
      tab("chat", "chat"),
      tab("t1", "terminal"),
      tab("t2", "terminal"),
      tab("t3", "terminal"),
      tab("t4", "terminal"),
    ]

    const retained = selectRetainedTabIds({
      tabs,
      activeTabId: "chat",
      recency: [],
      cap: 0,
    })

    expect(retained).toEqual(["chat", "t1", "t2", "t3", "t4"])
  })

  test("caps non-terminal tabs by recency, most recent first", () => {
    const tabs = [tab("a", "chat"), tab("b", "changes"), tab("c", "chat"), tab("d", "changes")]

    const retained = selectRetainedTabIds({
      tabs,
      activeTabId: "a",
      recency: ["d", "c", "b"],
      cap: 2,
    })

    expect(retained).toEqual(["a", "c", "d"])
  })

  test("returns retained ids in tab order, not recency order", () => {
    const tabs = [tab("a", "chat"), tab("b", "changes"), tab("c", "chat")]

    const retained = selectRetainedTabIds({
      tabs,
      activeTabId: "c",
      recency: ["b", "a"],
      cap: 3,
    })

    expect(retained).toEqual(["a", "b", "c"])
  })

  test("ignores recency entries for tabs that no longer exist", () => {
    const tabs = [tab("a", "chat")]

    const retained = selectRetainedTabIds({
      tabs,
      activeTabId: "a",
      recency: ["ghost", "gone"],
      cap: 3,
    })

    expect(retained).toEqual(["a"])
  })

  test("never emits an active id that is not among the tabs", () => {
    const tabs = [tab("a", "chat")]

    const retained = selectRetainedTabIds({ tabs, activeTabId: "stale", recency: [], cap: 3 })

    expect(retained).not.toContain("stale")
    expect(selectRetainedTabIds({ tabs, activeTabId: "stale", recency: [], cap: 0 })).toEqual([])
  })

  test("does not double-count the active tab against the cap", () => {
    const tabs = [tab("a", "chat"), tab("b", "changes"), tab("c", "chat")]

    const retained = selectRetainedTabIds({
      tabs,
      activeTabId: "a",
      recency: ["a", "b", "c"],
      cap: 2,
    })

    expect(retained).toEqual(["a", "b", "c"])
  })

  test("falls back to tab order for tabs absent from the recency list", () => {
    const tabs = [tab("a", "chat"), tab("b", "changes"), tab("c", "chat")]

    const retained = selectRetainedTabIds({
      tabs,
      activeTabId: null,
      recency: [],
      cap: 2,
    })

    expect(retained).toEqual(["a", "b"])
  })

  test("keeps every session of a busy workspace loaded, so cycling through them reloads none", () => {
    const sessions = Array.from({ length: 8 }, (_, i) => tab(`s${i}`, "chat"))
    const tabs = [tab("home", "page"), ...sessions]

    expect(selectRetainedTabIds({ tabs, activeTabId: "home", recency: tabs.map(({ tabId }) => tabId) })).toEqual(tabs.map(({ tabId }) => tabId))
  })

  test("opening a workspace loads a few unvisited sessions ahead, not all of them", () => {
    const tabs = Array.from({ length: 8 }, (_, i) => tab(`s${i}`, "chat"))

    expect(selectRetainedTabIds({ tabs, activeTabId: "s0", recency: ["s0"], preloadCap: 2 })).toEqual(["s0", "s1", "s2"])
    expect(selectRetainedTabIds({ tabs, activeTabId: "s1", recency: ["s1", "s0"], preloadCap: 2 })).toEqual(["s0", "s1", "s2", "s3"])
  })

  test("still unloads the least recent sessions once a workspace outgrows the cap", () => {
    const tabs = Array.from({ length: 30 }, (_, i) => tab(`s${i}`, "chat"))
    const retained = selectRetainedTabIds({ tabs, activeTabId: "s0", recency: ["s0", "s29"] })

    expect(retained).toContain("s29")
    expect(retained.length).toBeLessThan(tabs.length)
  })

  test("a backgrounded page takes no slot from a session", () => {
    const tabs = [tab("home", "page"), tab("settings", "page"), tab("a", "chat"), tab("b", "chat")]

    const retained = selectRetainedTabIds({
      tabs,
      activeTabId: "b",
      recency: ["b", "home", "settings", "a"],
      cap: 1,
    })

    expect(retained).toEqual(["a", "b"])
  })
})

describe("noteTabActivated", () => {
  test("puts the activated tab first", () => {
    expect(noteTabActivated(["b", "c"], "a")).toEqual(["a", "b", "c"])
  })

  test("moves an already-known tab to the front without duplicating it", () => {
    expect(noteTabActivated(["b", "a", "c"], "a")).toEqual(["a", "b", "c"])
  })

  test("returns the same reference when the tab is already most recent", () => {
    const recency = ["a", "b"]

    expect(noteTabActivated(recency, "a")).toBe(recency)
  })

  test("bounds the list so a long session cannot grow it without limit", () => {
    const recency = Array.from({ length: 64 }, (_, i) => `t${i}`)

    expect(noteTabActivated(recency, "new", 8)).toHaveLength(8)
    expect(noteTabActivated(recency, "new", 8)[0]).toBe("new")
  })
})
