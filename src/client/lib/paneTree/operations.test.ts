import { describe, expect, test } from "vite-plus/test"
import {
  closeTab,
  focusPane,
  focusTab,
  moveTabToPane,
  openTab,
  placeTab,
  reorderPaneTabs,
  resizeGroup,
  shiftTab,
  splitPane,
} from "#client/lib/paneTree/operations.ts"
import { MIN_PANE_FRACTION } from "#client/lib/paneTree/sizes.ts"
import { buildTabId } from "#client/lib/paneTree/tabTarget.ts"
import { collectPanes, createGroup, createPane, createTab, findPaneContainingTab, getTreeDepth } from "#client/lib/paneTree/tree.ts"
import { DEFAULT_PANE_ID, MAX_TREE_DEPTH, type PaneLayout } from "#client/lib/paneTree/types.ts"

const CHAT_C1_TAB_ID = buildTabId({ kind: "chat", chatId: "c1" })

const term = (id: string) => createTab({ kind: "terminal", terminalId: id }, 0)
const TA = term("a").tabId
const TB = term("b").tabId
const TC = term("c").tabId

function ids(n: string) {
  return { paneId: `pane-${n}`, groupId: `group-${n}` }
}

function singlePane(): PaneLayout {
  return {
    root: createPane("p1", [term("a"), term("b"), term("c")], TA),
    focusedPaneId: "p1",
  }
}

function twoPaneLayout(): PaneLayout {
  return {
    root: createGroup("g1", "horizontal", [
      createPane("pa", [term("a")]),
      createPane("pb", [term("b")]),
    ]),
    focusedPaneId: "pa",
  }
}

function skewed(left: number) {
  return createGroup(
    "g1",
    "horizontal",
    [createPane("pa", [term("a")]), createPane("pb", [term("b")])],
    [left, 1 - left],
  )
}

describe("splitPane", () => {
  test("moves the tab into a new sibling pane", () => {
    const next = splitPane(singlePane(), {
      tabId: TB,
      targetPaneId: "p1",
      position: "right",
      ids: ids("1"),
    })
    expect(next).not.toBeNull()
    if (!next) return
    expect(next.root.kind).toBe("group")
    expect(collectPanes(next.root).map((pane) => pane.id)).toEqual(["p1", "pane-1"])
    expect(findPaneContainingTab(next.root, TB)?.pane.id).toBe("pane-1")
    expect(next.focusedPaneId).toBe("pane-1")
  })

  test("position decides direction and side", () => {
    const right = splitPane(singlePane(), {
      tabId: TB, targetPaneId: "p1", position: "right", ids: ids("r"),
    })
    const left = splitPane(singlePane(), {
      tabId: TB, targetPaneId: "p1", position: "left", ids: ids("l"),
    })
    const bottom = splitPane(singlePane(), {
      tabId: TB, targetPaneId: "p1", position: "bottom", ids: ids("d"),
    })
    expect(right?.root.kind === "group" && right.root.direction).toBe("horizontal")
    expect(bottom?.root.kind === "group" && bottom.root.direction).toBe("vertical")
    expect(collectPanes(right!.root).map((p) => p.id)).toEqual(["p1", "pane-r"])
    expect(collectPanes(left!.root).map((p) => p.id)).toEqual(["pane-l", "p1"])
  })

  test("splitting the same direction repeatedly stays flat", () => {
    let layout: PaneLayout | null = {
      root: createPane("p1", [term("a"), term("b"), term("c")], TA),
      focusedPaneId: "p1",
    }
    layout = splitPane(layout!, { tabId: TB, targetPaneId: "p1", position: "right", ids: ids("1") })
    layout = splitPane(layout!, { tabId: TC, targetPaneId: "pane-1", position: "right", ids: ids("2") })
    expect(layout).not.toBeNull()
    if (!layout) return
    expect(getTreeDepth(layout.root)).toBe(2)
    expect(layout.root.kind).toBe("group")
    if (layout.root.kind !== "group") return
    expect(layout.root.children).toHaveLength(3)
    expect(layout.root.sizes.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10)
  })

  test("splitting the opposite direction nests", () => {
    let layout = splitPane(singlePane(), {
      tabId: TB, targetPaneId: "p1", position: "right", ids: ids("1"),
    })
    layout = splitPane(layout!, {
      tabId: TC, targetPaneId: "pane-1", position: "bottom", ids: ids("2"),
    })
    expect(getTreeDepth(layout!.root)).toBe(3)
  })

  test("splitting the only tab of a pane is refused rather than stranding it", () => {
    const layout: PaneLayout = {
      root: createPane("p1", [term("a")], TA),
      focusedPaneId: "p1",
    }
    const next = splitPane(layout, {
      tabId: TA, targetPaneId: "p1", position: "right", ids: ids("1"),
    })
    expect(next).toBeNull()
  })

  test("rejects a split that would exceed the depth cap", () => {
    const layout: PaneLayout = {
      root: createGroup("outer", "vertical", [
        createPane("pA", [term("a")]),
        createGroup("mid", "horizontal", [
          createPane("pB", [term("b")]),
          createGroup("inner", "vertical", [
            createPane("pC", [term("c"), createTab({ kind: "chat", chatId: "c1" }, 0)], TC),
            createPane("pD", [createTab({ kind: "changes" }, 0)]),
          ]),
        ]),
      ]),
      focusedPaneId: "pC",
    }
    expect(getTreeDepth(layout.root)).toBe(MAX_TREE_DEPTH)

    expect(
      splitPane(layout, { tabId: TC, targetPaneId: "pC", position: "right", ids: ids("x") }),
    ).toBeNull()

    expect(
      splitPane(layout, { tabId: TC, targetPaneId: "pC", position: "bottom", ids: ids("y") }),
    ).not.toBeNull()
  })

  test("a collapsing source pane can make room for an otherwise-too-deep split", () => {
    const layout: PaneLayout = {
      root: createGroup("outer", "vertical", [
        createPane("pA", [term("a")]),
        createGroup("mid", "horizontal", [
          createPane("pB", [term("b")]),
          createGroup("inner", "vertical", [
            createPane("pC", [term("c")]),
            createPane("pD", [createTab({ kind: "chat", chatId: "c1" }, 0)]),
          ]),
        ]),
      ]),
      focusedPaneId: "pC",
    }
    expect(getTreeDepth(layout.root)).toBe(MAX_TREE_DEPTH)

    const next = splitPane(layout, {
      tabId: TC, targetPaneId: "pD", position: "right", ids: ids("z"),
    })
    expect(next).not.toBeNull()
    expect(getTreeDepth(next!.root)).toBeLessThanOrEqual(MAX_TREE_DEPTH)
  })

  test("returns null for an unknown tab or pane", () => {
    expect(splitPane(singlePane(), { tabId: "nope", targetPaneId: "p1", position: "right", ids: ids("1") })).toBeNull()
    expect(splitPane(singlePane(), { tabId: TA, targetPaneId: "nope", position: "right", ids: ids("1") })).toBeNull()
  })
})

describe("closeTab", () => {
  test("focus moves to the tab on the right", () => {
    const next = closeTab(singlePane(), TB)
    expect(next).not.toBeNull()
    if (!next || next.root.kind !== "pane") return
    expect(next.root.tabs.map((tab) => tab.tabId)).toEqual([TA, TC])
  })

  test("closing the focused tab picks the right neighbour, then the left", () => {
    const focusedB: PaneLayout = {
      root: createPane("p1", [term("a"), term("b"), term("c")], TB),
      focusedPaneId: "p1",
    }
    const afterB = closeTab(focusedB, TB)
    expect(afterB?.root.kind === "pane" && afterB.root.focusedTabId).toBe(TC)

    const focusedC: PaneLayout = {
      root: createPane("p1", [term("a"), term("b"), term("c")], TC),
      focusedPaneId: "p1",
    }
    const afterC = closeTab(focusedC, TC)
    expect(afterC?.root.kind === "pane" && afterC.root.focusedTabId).toBe(TB)
  })

  test("closing a background tab does not move focus", () => {
    const next = closeTab(singlePane(), TC)
    expect(next?.root.kind === "pane" && next.root.focusedTabId).toBe(TA)
  })

  test("closing the last tab of the last pane leaves one empty focused pane", () => {
    const layout: PaneLayout = { root: createPane("p1", [term("a")], TA), focusedPaneId: "p1" }
    const next = closeTab(layout, TA)
    expect(next).not.toBeNull()
    if (!next || next.root.kind !== "pane") return
    expect(next.root.tabs).toEqual([])
    expect(next.focusedPaneId).toBe("p1")
  })

  test("closing the last tab of a pane collapses it and moves focus to a sibling", () => {
    const next = closeTab(twoPaneLayout(), TA)
    expect(next).not.toBeNull()
    if (!next) return
    expect(next.root.kind).toBe("pane")
    expect(next.root.id).toBe("pb")
    expect(next.focusedPaneId).toBe("pb")
  })

  test("returns null for an unknown tab", () => {
    expect(closeTab(singlePane(), "nope")).toBeNull()
  })
})

describe("moveTabToPane", () => {
  test("moves across panes and follows focus", () => {
    const layout: PaneLayout = {
      root: createGroup("g1", "horizontal", [
        createPane("pa", [term("a"), term("b")], TA),
        createPane("pb", [term("c")]),
      ]),
      focusedPaneId: "pa",
    }
    const next = moveTabToPane(layout, TB, "pb")
    expect(next).not.toBeNull()
    if (!next) return
    expect(findPaneContainingTab(next.root, TB)?.pane.id).toBe("pb")
    expect(next.focusedPaneId).toBe("pb")
  })

  test("collapses the source pane when the move empties it", () => {
    const next = moveTabToPane(twoPaneLayout(), TA, "pb")
    expect(next?.root.kind).toBe("pane")
    expect(next?.root.id).toBe("pb")
  })

  test("returns null for an unknown tab or destination", () => {
    expect(moveTabToPane(twoPaneLayout(), "nope", "pb")).toBeNull()
    expect(moveTabToPane(twoPaneLayout(), TA, "nope")).toBeNull()
  })
})

describe("focusTab / focusPane", () => {
  test("focusing a tab focuses its pane too", () => {
    const next = focusTab(twoPaneLayout(), TB)
    expect(next).not.toBeNull()
    if (!next) return
    expect(next.focusedPaneId).toBe("pb")
  })

  test("focusing what is already focused is a no-op", () => {
    expect(focusTab(twoPaneLayout(), TA)).toBeNull()
    expect(focusPane(twoPaneLayout(), "pa")).toBeNull()
  })

  test("focusPane does not change which tab is active in that pane", () => {
    const layout: PaneLayout = {
      root: createGroup("g1", "horizontal", [
        createPane("pa", [term("a")]),
        createPane("pb", [term("b"), term("c")], TC),
      ]),
      focusedPaneId: "pa",
    }
    const next = focusPane(layout, "pb")
    const pane = collectPanes(next!.root).find((candidate) => candidate.id === "pb")
    expect(pane?.focusedTabId).toBe(TC)
  })

  test("returns null for unknown targets", () => {
    expect(focusTab(twoPaneLayout(), "nope")).toBeNull()
    expect(focusPane(twoPaneLayout(), "nope")).toBeNull()
  })
})

describe("reorderPaneTabs", () => {
  test("applies an explicit order", () => {
    const next = reorderPaneTabs(singlePane(), "p1", [TC, TA, TB])
    expect(next?.root.kind === "pane" && next.root.tabs.map((t) => t.tabId)).toEqual([TC, TA, TB])
  })

  test("appends tabs the caller did not mention", () => {
    const next = reorderPaneTabs(singlePane(), "p1", [TC])
    expect(next?.root.kind === "pane" && next.root.tabs.map((t) => t.tabId)).toEqual([TC, TA, TB])
  })

  test("ignores unknown ids", () => {
    const next = reorderPaneTabs(singlePane(), "p1", ["ghost", TC])
    expect(next?.root.kind === "pane" && next.root.tabs.map((t) => t.tabId)).toEqual([TC, TA, TB])
  })

  test("returns null for an unknown pane or a no-op order", () => {
    expect(reorderPaneTabs(singlePane(), "nope", [TA])).toBeNull()
    expect(reorderPaneTabs(singlePane(), "p1", [TA, TB, TC])).toBeNull()
  })
})

describe("openTab", () => {
  test("adds a tab to the focused pane and focuses it", () => {
    const layout: PaneLayout = { root: createPane("p1", []), focusedPaneId: "p1" }
    const result = openTab(layout, { kind: "chat", chatId: "c1" }, { createdAt: 5 })
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.tabId).toBe(CHAT_C1_TAB_ID)
    expect(result.layout.root.kind === "pane" && result.layout.root.focusedTabId).toBe(
      CHAT_C1_TAB_ID,
    )
  })

  test("reopening an existing target focuses it instead of duplicating", () => {
    const layout: PaneLayout = {
      root: createGroup("g1", "horizontal", [
        createPane("pa", [term("a")]),
        createPane("pb", [createTab({ kind: "chat", chatId: "c1" }, 0)]),
      ]),
      focusedPaneId: "pa",
    }
    const result = openTab(layout, { kind: "chat", chatId: "c1" }, { createdAt: 9 })
    expect(result).not.toBeNull()
    if (!result) return
    expect(collectPanes(result.layout.root).flatMap((p) => p.tabs)).toHaveLength(2)
    expect(result.layout.focusedPaneId).toBe("pb")
  })

  test("can open without stealing focus", () => {
    const layout: PaneLayout = { root: createPane("p1", [term("a")], TA), focusedPaneId: "p1" }
    const result = openTab(layout, { kind: "chat", chatId: "c1" }, { createdAt: 5, focus: false })
    expect(result?.layout.root.kind === "pane" && result.layout.root.focusedTabId).toBe(TA)
  })

  test("a tab opened while the focused pane shows the inspector goes to the pane beside it, so the inspector stays shown", () => {
    const inspector = createTab({ kind: "changes" }, 0)
    const layout: PaneLayout = {
      root: createGroup("g1", "horizontal", [
        createPane("chats", [createTab({ kind: "chat", chatId: "c0" }, 0)]),
        createPane("side", [inspector], inspector.tabId),
      ]),
      focusedPaneId: "side",
    }
    const result = openTab(layout, { kind: "chat", chatId: "c1" }, { createdAt: 5 })
    const panes = collectPanes(result!.layout.root)
    expect(panes.map((pane) => [pane.id, pane.focusedTabId])).toEqual([["chats", CHAT_C1_TAB_ID], ["side", inspector.tabId]])
    expect(result!.layout.focusedPaneId).toBe("chats")
  })

  test("with the inspector as the only pane, a new tab still opens there", () => {
    const inspector = createTab({ kind: "changes" }, 0)
    const layout: PaneLayout = { root: createPane("only", [inspector], inspector.tabId), focusedPaneId: "only" }
    const result = openTab(layout, { kind: "chat", chatId: "c1" }, { createdAt: 5 })
    expect(findPaneContainingTab(result!.layout.root, CHAT_C1_TAB_ID)?.pane.id).toBe("only")
  })

  test("falls back to the first pane when nothing is focused", () => {
    const layout: PaneLayout = { ...twoPaneLayout(), focusedPaneId: null }
    const result = openTab(layout, { kind: "chat", chatId: "c1" }, { createdAt: 5 })
    expect(findPaneContainingTab(result!.layout.root, CHAT_C1_TAB_ID)?.pane.id).toBe("pa")
  })
})

describe("resizeGroup", () => {
  test("moves one boundary and preserves the total", () => {
    const next = resizeGroup(twoPaneLayout(), "g1", 0, 0.2)
    expect(next).not.toBeNull()
    if (!next || next.root.kind !== "group") return
    expect(next.root.sizes[0]).toBeCloseTo(0.7, 10)
    expect(next.root.sizes[1]).toBeCloseTo(0.3, 10)
  })

  test("returns null for an unknown group or a zero delta", () => {
    expect(resizeGroup(twoPaneLayout(), "nope", 0, 0.2)).toBeNull()
    expect(resizeGroup(twoPaneLayout(), "g1", 0, 0)).toBeNull()
  })

  test("truncates the last step onto the floor rather than overshooting it", () => {
    const layout: PaneLayout = { ...twoPaneLayout(), root: skewed(0.13) }
    const next = resizeGroup(layout, "g1", 0, -0.05)
    expect(next?.root.kind === "group" && next.root.sizes[0]).toBeCloseTo(MIN_PANE_FRACTION, 10)
  })

  test("returns null once the boundary is already at the floor", () => {
    const layout: PaneLayout = { ...twoPaneLayout(), root: skewed(MIN_PANE_FRACTION) }
    expect(resizeGroup(layout, "g1", 0, -0.05)).toBeNull()
  })

  test("returns null for a boundary index past the last pair", () => {
    expect(resizeGroup(twoPaneLayout(), "g1", 1, 0.05)).toBeNull()
  })
})

describe("default pane id", () => {
  test("is stable so a fresh layout is recognisable", () => {
    expect(DEFAULT_PANE_ID).toBe("main")
  })
})

describe("splitPane refuses to strand an empty pane", () => {
  test("returns null when the tab is the target pane's only tab", () => {
    const layout: PaneLayout = {
      root: createPane("p1", [createTab({ kind: "chat", chatId: "c1" }, 0)]),
      focusedPaneId: "p1",
    }

    const result = splitPane(layout, {
      tabId: CHAT_C1_TAB_ID,
      targetPaneId: "p1",
      position: "right",
      ids: { paneId: "p2", groupId: "g1" },
    })

    expect(result).toBeNull()
  })

  test("still splits when the pane has another tab to keep", () => {
    const layout: PaneLayout = {
      root: createPane("p1", [createTab({ kind: "chat", chatId: "c1" }, 0), createTab({ kind: "changes" }, 0)]),
      focusedPaneId: "p1",
    }

    const result = splitPane(layout, {
      tabId: CHAT_C1_TAB_ID,
      targetPaneId: "p1",
      position: "right",
      ids: { paneId: "p2", groupId: "g1" },
    })

    expect(result).not.toBeNull()
    expect(collectPanes(result!.root)).toHaveLength(2)
    expect(collectPanes(result!.root).every((pane) => pane.tabs.length > 0)).toBe(true)
  })

  test("still splits when the tab is dragged in from another pane", () => {
    const layout: PaneLayout = {
      root: createGroup("g0", "horizontal", [
        createPane("pa", [createTab({ kind: "chat", chatId: "c1" }, 0)]),
        createPane("pb", [createTab({ kind: "changes" }, 0)]),
      ]),
      focusedPaneId: "pa",
    }

    const result = splitPane(layout, {
      tabId: CHAT_C1_TAB_ID,
      targetPaneId: "pb",
      position: "bottom",
      ids: { paneId: "p2", groupId: "g1" },
    })

    expect(result).not.toBeNull()
    expect(collectPanes(result!.root).every((pane) => pane.tabs.length > 0)).toBe(true)
  })
})


describe("placeTab", () => {
  test("reorders within its own pane to the target tab's position without splitting or merging", () => {
    const next = placeTab(singlePane(), TA, TC)
    expect(next ? collectPanes(next.root).map((pane) => pane.tabs.map((tab) => tab.tabId)) : null).toEqual([[TB, TC, TA]])
  })

  test("moves into another pane at the target tab's index", () => {
    const layout: PaneLayout = {
      root: createGroup("g1", "horizontal", [createPane("pa", [term("a"), term("c")]), createPane("pb", [term("b")])]),
      focusedPaneId: "pa",
    }
    const next = placeTab(layout, TC, TB)
    expect(next ? collectPanes(next.root).map((pane) => pane.tabs.map((tab) => tab.tabId)) : null).toEqual([[TA], [TC, TB]])
  })

  test("does nothing when a tab is dropped on itself", () => {
    expect(placeTab(singlePane(), TB, TB)).toBeNull()
  })
})

describe("shiftTab", () => {
  test("moves a tab one place within its pane and stops at either end", () => {
    const right = shiftTab(singlePane(), TA, 1)
    expect(right ? collectPanes(right.root)[0]?.tabs.map((tab) => tab.tabId) : null).toEqual([TB, TA, TC])
    expect(shiftTab(singlePane(), TA, -1)).toBeNull()
    expect(shiftTab(singlePane(), TC, 1)).toBeNull()
  })
})
