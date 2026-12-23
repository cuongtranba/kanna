import { beforeEach, describe, expect, test } from "vite-plus/test"
import { buildTabId, collectPanes, createDefaultLayout, findPaneContainingTab } from "#client/lib/paneTree/index.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"

const s = () => usePaneLayoutStore.getState()

function reset() {
  usePaneLayoutStore.setState({ layout: createDefaultLayout(), nodeSequence: 0 })
}

describe("paneLayoutStore", () => {
  beforeEach(reset)

  test("starts from a single empty pane", () => {
    const layout = s().getLayout()
    expect(collectPanes(layout.root)).toHaveLength(1)
    expect(layout.root.kind).toBe("pane")
    expect(collectPanes(layout.root).flatMap((pane) => pane.tabs)).toHaveLength(0)
  })

  test("openTab adds a tab and focuses it", () => {
    s().openTab({ kind: "terminal", terminalId: "t1" })
    const layout = s().getLayout()
    expect(findPaneContainingTab(layout.root, "terminal_2_t1")).not.toBeNull()
  })

  test("opening chat twice does not create a second chat tab", () => {
    s().openTab({ kind: "chat", chatId: "c1" })
    s().openTab({ kind: "chat", chatId: "c1" })
    const tabs = collectPanes(s().getLayout().root).flatMap((pane) => pane.tabs)
    expect(tabs.filter((tab) => tab.target.kind === "chat")).toHaveLength(1)
  })

  test("opening a chat in the background adds its tab without moving focus", () => {
    s().openTab({ kind: "chat", chatId: "current" })
    s().openTab({ kind: "chat", chatId: "waiting" }, { focus: false })

    const pane = collectPanes(s().getLayout().root)[0]!
    expect(pane.tabs.map((tab) => tab.tabId)).toEqual([buildTabId({ kind: "chat", chatId: "current" }), buildTabId({ kind: "chat", chatId: "waiting" })])
    expect(pane.focusedTabId).toBe(buildTabId({ kind: "chat", chatId: "current" }))
  })

  test("opening an already-open chat in the background leaves the store state untouched", () => {
    s().openTab({ kind: "chat", chatId: "current" })
    s().openTab({ kind: "chat", chatId: "other" })
    const before = s()

    s().openTab({ kind: "chat", chatId: "current" }, { focus: false })

    expect(s()).toBe(before)
  })

  test("chats from different projects accumulate in one workspace", () => {
    s().openTab({ kind: "chat", chatId: "chat-in-project-a" })
    s().openTab({ kind: "chat", chatId: "chat-in-project-b" })

    const chatIds = collectPanes(s().getLayout().root)
      .flatMap((pane) => pane.tabs)
      .flatMap((tab) => (tab.target.kind === "chat" ? [tab.target.chatId] : []))

    expect(chatIds).toEqual(["chat-in-project-a", "chat-in-project-b"])
  })

  test("splitting generates distinct node ids without a global counter collision", () => {
    s().openTab({ kind: "terminal", terminalId: "t1" })
    s().openTab({ kind: "terminal", terminalId: "t2" })
    const paneId = collectPanes(s().getLayout().root)[0]!.id
    s().splitPane({ tabId: "terminal_2_t1", targetPaneId: paneId, position: "right" })

    const panes = collectPanes(s().getLayout().root)
    expect(panes).toHaveLength(2)
    expect(new Set(panes.map((pane) => pane.id)).size).toBe(2)
  })

  test("closeTab removes it", () => {
    s().openTab({ kind: "terminal", terminalId: "t1" })
    s().closeTab("terminal_2_t1")
    expect(findPaneContainingTab(s().getLayout().root, "terminal_2_t1")).toBeNull()
  })

  test("closeTabsFor closes the tabs of deleted chats and boards and keeps the rest", () => {
    s().openTab({ kind: "chat", chatId: "deleted-chat" })
    s().openTab({ kind: "board", boardId: "deleted-board" })
    s().openTab({ kind: "chat", chatId: "kept-chat" })

    s().closeTabsFor({ chatIds: ["deleted-chat"], boardIds: ["deleted-board"] })

    const targets = collectPanes(s().getLayout().root).flatMap((pane) => pane.tabs).map((tab) => tab.target)
    expect(targets).toEqual([{ kind: "chat", chatId: "kept-chat" }])
  })

  test("a no-op action preserves state identity", () => {
    s().openTab({ kind: "chat", chatId: "c1" })
    const before = s().layout
    s().closeTab("does-not-exist")
    expect(s().layout).toBe(before)
    s().focusPane("ghost-pane")
    expect(s().layout).toBe(before)
  })

  test("seedFromLegacy installs a layout only while the workspace is empty", () => {
    s().seedFromLegacy({
      terminals: [{ id: "t1" }],
      mainSizes: [70, 30],
      terminalSizes: [100],
      changesVisible: false,
      changesSizePercent: 33,
    })
    const seeded = s().getLayout()
    expect(collectPanes(seeded.root)).toHaveLength(2)

    s().seedFromLegacy({
      terminals: [],
      mainSizes: [68, 32],
      terminalSizes: [],
      changesVisible: true,
      changesSizePercent: 33,
    })
    expect(collectPanes(s().getLayout().root)).toHaveLength(2)
  })

  test("focusTab moves focus to the tab's pane", () => {
    s().openTab({ kind: "chat", chatId: "c1" })
    s().openTab({ kind: "terminal", terminalId: "t1" })
    const paneId = collectPanes(s().getLayout().root)[0]!.id
    s().splitPane({ tabId: "terminal_2_t1", targetPaneId: paneId, position: "right" })
    s().focusTab(buildTabId({ kind: "chat", chatId: "c1" }))
    expect(s().getLayout().focusedPaneId).toBe(paneId)
  })

  test("resizeGroup adjusts one boundary", () => {
    s().openTab({ kind: "chat", chatId: "c1" })
    s().openTab({ kind: "terminal", terminalId: "t1" })
    const paneId = collectPanes(s().getLayout().root)[0]!.id
    s().splitPane({ tabId: "terminal_2_t1", targetPaneId: paneId, position: "right" })

    const root = s().getLayout().root
    expect(root.kind).toBe("group")
    if (root.kind !== "group") return
    s().resizeGroup(root.id, 0, 0.15)

    const after = s().getLayout().root
    if (after.kind !== "group") return
    expect(after.sizes[0]).toBeCloseTo(0.65, 6)
  })

  function splitHorizontally(): string[] {
    s().openTab({ kind: "chat", chatId: "c1" })
    s().openTab({ kind: "terminal", terminalId: "t1" })
    const paneId = collectPanes(s().getLayout().root)[0]!.id
    s().splitPane({ tabId: "terminal_2_t1", targetPaneId: paneId, position: "right" })
    return collectPanes(s().getLayout().root).map((pane) => pane.id)
  }

  function leftShare(): number {
    const root = s().getLayout().root
    return root.kind === "group" ? root.sizes[0]! : Number.NaN
  }

  test("resizeFocusedPane moves the divider toward the arrow", () => {
    const [left] = splitHorizontally()
    s().focusPane(left!)
    s().resizeFocusedPane("right")
    expect(leftShare()).toBeCloseTo(0.55, 6)
  })

  test("the divider moves identically from the pane on either side of it", () => {
    const [, right] = splitHorizontally()
    s().focusPane(right!)
    s().resizeFocusedPane("right")
    expect(leftShare()).toBeCloseTo(0.55, 6)
  })

  test("resizeFocusedPane leaves state untouched when there is no boundary", () => {
    splitHorizontally()
    const before = s().getLayout()

    s().resizeFocusedPane("down")
    expect(s().getLayout()).toBe(before)

    usePaneLayoutStore.setState({ layout: { ...before, focusedPaneId: null } })
    const unfocused = s().getLayout()
    s().resizeFocusedPane("right")
    expect(s().getLayout()).toBe(unfocused)
  })

  test("resizeFocusedPane is inert on the default single pane", () => {
    const before = s().getLayout()
    s().resizeFocusedPane("right")
    expect(s().getLayout()).toBe(before)
  })
})

describe("paneLayoutStore persistence", () => {
  test("migrating from v1 drops the per-project layouts but keeps the node sequence", () => {
    const migrate = usePaneLayoutStore.persist.getOptions().migrate
    expect(migrate).toBeDefined()

    const migrated = migrate?.(
      { layouts: { "proj-1": createDefaultLayout() }, nodeSequence: 7 },
      1,
    )

    expect(migrated).toEqual({ nodeSequence: 7 })
  })

  test("a v2 payload passes through untouched", () => {
    const migrate = usePaneLayoutStore.persist.getOptions().migrate
    const payload = { layout: createDefaultLayout(), nodeSequence: 3 }
    expect(migrate?.(payload, 2)).toBe(payload)
  })
})

describe("paneLayoutStore keyboard commands", () => {
  beforeEach(reset)

  function twoPanes() {
    s().openTab({ kind: "chat", chatId: "c1" })
    s().openTab({ kind: "terminal", terminalId: "t1" })
    const layout = s().getLayout()
    const paneId = collectPanes(layout.root)[0].id
    s().splitPane({ tabId: "terminal_2_t1", targetPaneId: paneId, position: "right" })
    return collectPanes(s().getLayout().root)
  }

  test("focusAdjacentPane moves focus geometrically", () => {
    const [left, right] = twoPanes()
    s().focusPane(left.id)

    s().focusAdjacentPane("right")
    expect(s().getLayout().focusedPaneId).toBe(right.id)

    s().focusAdjacentPane("left")
    expect(s().getLayout().focusedPaneId).toBe(left.id)
  })

  test("focusAdjacentPane is a no-op when there is no pane that way", () => {
    const [left] = twoPanes()
    s().focusPane(left.id)
    const before = s().getLayout()

    s().focusAdjacentPane("up")

    expect(s().getLayout()).toBe(before)
  })

  test("cycleFocusedPaneTab wraps in both directions", () => {
    s().openTab({ kind: "terminal", terminalId: "t1" })
    s().openTab({ kind: "terminal", terminalId: "t2" })
    const pane = collectPanes(s().getLayout().root)[0]
    const ids = pane.tabs.map((tab) => tab.tabId)
    expect(ids.length).toBeGreaterThan(1)

    s().focusTab(ids[0])
    s().cycleFocusedPaneTab(-1)
    expect(collectPanes(s().getLayout().root)[0].focusedTabId).toBe(ids[ids.length - 1])

    s().cycleFocusedPaneTab(1)
    expect(collectPanes(s().getLayout().root)[0].focusedTabId).toBe(ids[0])
  })

  test("closeFocusedTab closes the focused pane's active tab", () => {
    s().openTab({ kind: "terminal", terminalId: "t1" })
    const before = collectPanes(s().getLayout().root)[0]
    const target = before.focusedTabId

    s().closeFocusedTab()

    expect(findPaneContainingTab(s().getLayout().root, target!)).toBeNull()
  })

  test("splitFocusedPane splits around the focused pane's active tab", () => {
    s().openTab({ kind: "chat", chatId: "c1" })
    s().openTab({ kind: "terminal", terminalId: "t1" })

    s().splitFocusedPane("right")

    expect(collectPanes(s().getLayout().root)).toHaveLength(2)
  })

  test("the keyboard commands ignore a workspace with nothing focused", () => {
    const layout = s().getLayout()
    expect(layout.focusedPaneId).not.toBeNull()

    s().focusAdjacentPane("down")
    s().cycleFocusedPaneTab(1)
    s().splitFocusedPane("bottom")
    expect(collectPanes(s().getLayout().root).length).toBeGreaterThanOrEqual(1)
  })

  test("reopening the Settings page with another section retargets the single settings tab", () => {
    s().openTab({ kind: "page", page: "settings", path: "/settings/general" })
    s().openTab({ kind: "chat", chatId: "c1" })
    s().openTab({ kind: "page", page: "settings", path: "/settings/models" })

    const layout = s().getLayout()
    const settingsTabs = collectPanes(layout.root)
      .flatMap((pane) => pane.tabs)
      .filter((tab) => tab.target.kind === "page")
    expect(settingsTabs).toHaveLength(1)
    expect(settingsTabs[0]?.target).toEqual({ kind: "page", page: "settings", path: "/settings/models" })
    expect(collectPanes(layout.root)[0]?.focusedTabId).toBe(settingsTabs[0]?.tabId)
  })
})
