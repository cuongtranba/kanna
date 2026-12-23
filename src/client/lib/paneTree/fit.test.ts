import { describe, expect, test } from "vite-plus/test"
import {
  createGroup,
  createPane,
  createTab,
  fitPaneTree,
  foldPaneTree,
  isGroup,
  isPane,
  toSourceSizes,
  type PaneLayout,
  type PaneNode,
} from "#client/lib/paneTree/index.ts"

const chat = createTab({ kind: "chat", chatId: "c1" }, 0)
const other = createTab({ kind: "chat", chatId: "c2" }, 0)
const changes = createTab({ kind: "changes" }, 0)
const t1 = createTab({ kind: "terminal", terminalId: "t1" }, 0)
const t2 = createTab({ kind: "terminal", terminalId: "t2" }, 0)

const MIN = { width: 360, height: 240 }

function tabIdsOf(node: PaneNode): string[][] {
  if (isPane(node)) return [node.tabs.map((tab) => tab.tabId)]
  return node.children.flatMap(tabIdsOf)
}

function threeColumns(focusedPaneId: string): PaneLayout {
  return {
    root: createGroup("g1", "horizontal", [
      createPane("pa", [chat]),
      createPane("pb", [changes, t1], t1.tabId),
      createPane("pc", [other]),
    ], [0.2, 0.2, 0.6]),
    focusedPaneId,
  }
}

describe("fitPaneTree", () => {
  test("leaves a layout whose panes all fit at their minimum untouched", () => {
    const layout = threeColumns("pa")
    expect(fitPaneTree(layout.root, layout.focusedPaneId, { width: 1200, height: 800 }, new Map(), MIN).root).toBe(layout.root)
  })

  test("folds the narrowest adjacent columns into one tabbed pane when three columns do not fit, keeping every tab", () => {
    const layout = threeColumns("pb")
    const fitted = fitPaneTree(layout.root, layout.focusedPaneId, { width: 900, height: 800 }, new Map(), MIN)
    expect(tabIdsOf(fitted.root)).toEqual([[chat.tabId, changes.tabId, t1.tabId], [other.tabId]])
    const folded = isGroup(fitted.root) ? fitted.root.children[0] : null
    expect(folded && isPane(folded) ? { id: folded.id, active: folded.focusedTabId } : null).toEqual({ id: "pb", active: t1.tabId })
  })

  test("folds stacked rows, not columns, when only the height runs out", () => {
    const root = createGroup("g1", "horizontal", [
      createPane("pa", [chat]),
      createGroup("g2", "vertical", [createPane("pb", [t1]), createPane("pc", [t2])]),
    ])
    const fitted = fitPaneTree(root, "pa", { width: 800, height: 400 }, new Map(), MIN)
    expect(tabIdsOf(fitted.root)).toEqual([[chat.tabId], [t1.tabId, t2.tabId]])
  })

  test("folds every pane into the focused one when even two panes do not fit", () => {
    const layout = threeColumns("pc")
    const fitted = fitPaneTree(layout.root, layout.focusedPaneId, { width: 500, height: 800 }, new Map(), MIN)
    expect(isPane(fitted.root) ? { id: fitted.root.id, tabs: fitted.root.tabs.length, active: fitted.root.focusedTabId } : null)
      .toEqual({ id: "pc", tabs: 4, active: other.tabId })
  })

  test("keeps a folded pane's render key while focus moves between the panes it holds, so nothing remounts", () => {
    const first = fitPaneTree(threeColumns("pb").root, "pb", { width: 900, height: 800 }, new Map(), MIN)
    const second = fitPaneTree(threeColumns("pa").root, "pa", { width: 900, height: 800 }, first.anchors, MIN)
    const folded = isGroup(second.root) ? second.root.children[0] : null
    expect(folded && isPane(folded) ? { id: folded.id, active: folded.focusedTabId, key: second.renderKeys.get(folded.id) } : null)
      .toEqual({ id: "pa", active: chat.tabId, key: "pb" })
  })

  test("maps a folded group's sizes back onto every source pane in proportion", () => {
    const layout = threeColumns("pa")
    const fitted = fitPaneTree(layout.root, layout.focusedPaneId, { width: 900, height: 800 }, new Map(), MIN)
    expect(toSourceSizes(fitted, "g1", [0.5, 0.5]).map((size) => Math.round(size * 100) / 100)).toEqual([0.25, 0.25, 0.5])
  })
})

describe("foldPaneTree", () => {
  test("passes a single pane through unchanged", () => {
    expect(foldPaneTree(createPane("p1", [chat]), "p1").root).toEqual(createPane("p1", [chat]))
  })

  test("gathers tabs from every pane in tree order, depth first, so none is unreachable", () => {
    const root = createGroup("g1", "horizontal", [
      createPane("pa", [chat]),
      createGroup("g2", "vertical", [createPane("pb", [t1]), createPane("pc", [t2])]),
    ])
    expect(foldPaneTree(root, "pc").root.tabs.map((tab) => tab.tabId)).toEqual([chat.tabId, t1.tabId, t2.tabId])
  })

  test("takes the focused pane's identity and active tab so split and scoping stay coherent", () => {
    const root = createGroup("g1", "horizontal", [createPane("pa", [chat]), createPane("pb", [changes, t1])])
    const folded = foldPaneTree(root, "pb").root
    expect({ id: folded.id, active: folded.focusedTabId }).toEqual({ id: "pb", active: changes.tabId })
  })

  test("falls back to the first pane when nothing, or a pane that no longer exists, is focused", () => {
    const root = createGroup("g1", "horizontal", [createPane("pa", [chat]), createPane("pb", [changes])])
    for (const focused of [null, "ghost"]) {
      const folded = foldPaneTree(root, focused).root
      expect({ id: folded.id, active: folded.focusedTabId }).toEqual({ id: "pa", active: chat.tabId })
    }
  })

  test("falls back to the first tab when the focused pane is empty", () => {
    const root = createGroup("g1", "horizontal", [createPane("pa", []), createPane("pb", [changes])])
    expect(foldPaneTree(root, "pa").root.focusedTabId).toBe(changes.tabId)
  })

  test("yields an empty pane for an empty layout rather than throwing", () => {
    const folded = foldPaneTree(createPane("p1", []), "p1").root
    expect({ tabs: folded.tabs, active: folded.focusedTabId }).toEqual({ tabs: [], active: null })
  })
})
