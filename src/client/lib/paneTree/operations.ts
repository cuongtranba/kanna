import { clampPairSizes, normalizeSizes, redistributeToMinimum } from "#client/lib/paneTree/sizes.ts"
import { buildTabId, tabTargetsEqual } from "#client/lib/paneTree/tabTarget.ts"
import {
  collectPanes,
  createGroup,
  createPane,
  createTab,
  detachTab,
  findNearestSiblingPaneId,
  findPaneContainingTab,
  findPanePath,
  getNodeAtPath,
  getTreeDepth,
  insertTabIntoPane,
  replaceNodeAtPath,
} from "#client/lib/paneTree/tree.ts"
import {
  DEFAULT_PANE_ID,
  MAX_TREE_DEPTH,
  type NodeIdSource,
  type PaneLayout,
  type PaneLeaf,
  type PaneNode,
  type PaneTabTarget,
  type SplitPosition,
  isGroup,
  isPane,
} from "#client/lib/paneTree/types.ts"


function directionOf(position: SplitPosition) {
  return position === "left" || position === "right" ? "horizontal" : "vertical"
}

function insertsAfter(position: SplitPosition) {
  return position === "right" || position === "bottom"
}

function firstPaneId(root: PaneNode): string | null {
  return collectPanes(root)[0]?.id ?? null
}

function showsInspector(pane: PaneLeaf): boolean {
  return pane.tabs.find((tab) => tab.tabId === pane.focusedTabId)?.target.kind === "changes"
}

function paneForNewTab(layout: PaneLayout, target: PaneTabTarget): string | null {
  const panes = collectPanes(layout.root)
  const focused = panes.find((pane) => pane.id === layout.focusedPaneId)
  if (!focused) return firstPaneId(layout.root)
  if (target.kind === "changes" || !showsInspector(focused)) return focused.id
  const beside = panes.find((pane) => pane.id !== focused.id && pane.tabs.some((tab) => tab.target.kind === "chat"))
  return beside?.id ?? findNearestSiblingPaneId(layout.root, focused.id) ?? focused.id
}


export interface SplitPaneArgs {
  tabId: string
  targetPaneId: string
  position: SplitPosition
  ids: NodeIdSource
}

export function splitPane(layout: PaneLayout, args: SplitPaneArgs): PaneLayout | null {
  const { tabId, targetPaneId, position, ids } = args

  const targetPath = findPanePath(layout.root, targetPaneId)
  if (!targetPath) return null

  const source = findPaneContainingTab(layout.root, tabId)
  if (!source) return null

  if (source.pane.id === targetPaneId && source.pane.tabs.length <= 1) return null

  const detached = detachTab(layout.root, tabId, { preserveEmptyPaneId: targetPaneId })
  if (!detached.tab) return null

  const path = findPanePath(detached.root, targetPaneId)
  if (!path) return null

  const direction = directionOf(position)
  const after = insertsAfter(position)
  const newPane = createPane(ids.paneId, [detached.tab], detached.tab.tabId)

  const parentPath = path.slice(0, -1)
  const parent = parentPath.length > 0 || path.length > 0
    ? getNodeAtPath(detached.root, parentPath)
    : null

  let nextRoot: PaneNode

  if (parent && isGroup(parent) && parent.direction === direction) {
    const index = path.at(-1)!
    const children = [...parent.children]
    const sizes = [...parent.sizes]
    const share = sizes[index] ?? 1 / children.length
    const insertIndex = after ? index + 1 : index

    children.splice(insertIndex, 0, newPane)
    sizes.splice(insertIndex, 0, share / 2)
    sizes[after ? index : index + 1] = share / 2

    nextRoot = replaceNodeAtPath(
      detached.root,
      parentPath,
      createGroup(parent.id, parent.direction, children, sizes),
    )
  } else {
    const target = getNodeAtPath(detached.root, path)
    if (!target) return null
    const children = after ? [target, newPane] : [newPane, target]
    nextRoot = replaceNodeAtPath(
      detached.root,
      path,
      createGroup(ids.groupId, direction, children, [0.5, 0.5]),
    )
  }

  if (getTreeDepth(nextRoot) > MAX_TREE_DEPTH) return null

  return { root: nextRoot, focusedPaneId: ids.paneId }
}


function closeSuccessorTabId(tabIds: readonly string[], tabId: string): string | null {
  const index = tabIds.indexOf(tabId)
  if (index < 0) return null
  return tabIds[index + 1] ?? (index > 0 ? (tabIds[index - 1] ?? null) : null)
}

export function closeTab(layout: PaneLayout, tabId: string): PaneLayout | null {
  const found = findPaneContainingTab(layout.root, tabId)
  if (!found) return null

  const { pane } = found
  const wasFocused = pane.focusedTabId === tabId
  const successor = wasFocused
    ? closeSuccessorTabId(pane.tabs.map((tab) => tab.tabId), tabId)
    : null
  const fallbackPaneId = findNearestSiblingPaneId(layout.root, pane.id)

  const detached = detachTab(layout.root, tabId)
  const root = detached.root

  const focusedPaneId =
    layout.focusedPaneId === null
      ? null
      : ((findPanePath(root, layout.focusedPaneId) ? layout.focusedPaneId : null) ??
        (fallbackPaneId && findPanePath(root, fallbackPaneId) ? fallbackPaneId : null) ??
        firstPaneId(root) ??
        DEFAULT_PANE_ID)

  const next: PaneLayout = { root, focusedPaneId }
  if (!successor) return next
  return focusTab(next, successor) ?? next
}


export function moveTabToPane(
  layout: PaneLayout,
  tabId: string,
  toPaneId: string,
  index?: number,
): PaneLayout | null {
  const source = findPaneContainingTab(layout.root, tabId)
  if (!source) return null
  if (!findPanePath(layout.root, toPaneId)) return null

  const samePane = source.pane.id === toPaneId
  const detached = detachTab(layout.root, tabId, {
    preserveEmptyPaneId: samePane ? toPaneId : undefined,
  })
  if (!detached.tab) return null

  const root = insertTabIntoPane(detached.root, toPaneId, detached.tab, { index })
  if (!root) return null

  return { root, focusedPaneId: toPaneId }
}


export function focusTab(layout: PaneLayout, tabId: string): PaneLayout | null {
  const found = findPaneContainingTab(layout.root, tabId)
  if (!found) return null

  const { pane, path } = found
  if (pane.focusedTabId === tabId && layout.focusedPaneId === pane.id) return null

  const root = replaceNodeAtPath(layout.root, path, createPane(pane.id, pane.tabs, tabId))
  return { root, focusedPaneId: pane.id }
}

export function focusPane(layout: PaneLayout, paneId: string): PaneLayout | null {
  if (layout.focusedPaneId === paneId) return null
  if (!findPanePath(layout.root, paneId)) return null
  return { ...layout, focusedPaneId: paneId }
}


export function reorderPaneTabs(
  layout: PaneLayout,
  paneId: string,
  orderedTabIds: readonly string[],
): PaneLayout | null {
  const path = findPanePath(layout.root, paneId)
  if (!path) return null
  const pane = getNodeAtPath(layout.root, path)
  if (!pane || !isPane(pane)) return null

  const byId = new Map(pane.tabs.map((tab) => [tab.tabId, tab]))
  const seen = new Set<string>()
  const ordered = []

  for (const tabId of orderedTabIds) {
    const tab = byId.get(tabId)
    if (!tab || seen.has(tabId)) continue
    seen.add(tabId)
    ordered.push(tab)
  }
  for (const tab of pane.tabs) {
    if (!seen.has(tab.tabId)) ordered.push(tab)
  }

  const unchanged = ordered.every((tab, index) => tab.tabId === pane.tabs[index]?.tabId)
  if (unchanged) return null

  const root = replaceNodeAtPath(
    layout.root,
    path,
    createPane(pane.id, ordered, pane.focusedTabId),
  )
  return { ...layout, root }
}


export function placeTab(layout: PaneLayout, tabId: string, targetTabId: string): PaneLayout | null {
  if (tabId === targetTabId) return null
  const source = findPaneContainingTab(layout.root, tabId)
  const target = findPaneContainingTab(layout.root, targetTabId)
  if (!source || !target) return null

  const targetIndex = target.pane.tabs.findIndex((tab) => tab.tabId === targetTabId)
  if (source.pane.id !== target.pane.id) return moveTabToPane(layout, tabId, target.pane.id, targetIndex)

  const order = target.pane.tabs.map((tab) => tab.tabId).filter((id) => id !== tabId)
  order.splice(targetIndex, 0, tabId)
  return reorderPaneTabs(layout, target.pane.id, order)
}

export function shiftTab(layout: PaneLayout, tabId: string, delta: number): PaneLayout | null {
  const found = findPaneContainingTab(layout.root, tabId)
  if (!found) return null
  const tabs = found.pane.tabs
  const neighbour = tabs[tabs.findIndex((tab) => tab.tabId === tabId) + delta]
  return neighbour ? placeTab(layout, tabId, neighbour.tabId) : null
}


function retargetTab(
  layout: PaneLayout,
  panePath: readonly number[],
  tabId: string,
  target: PaneTabTarget,
): PaneLayout {
  const pane = getNodeAtPath(layout.root, panePath)
  if (!pane || !isPane(pane)) return layout
  const tabs = pane.tabs.map((tab) => (tab.tabId === tabId ? { ...tab, target } : tab))
  return {
    ...layout,
    root: replaceNodeAtPath(layout.root, panePath, createPane(pane.id, tabs, pane.focusedTabId)),
  }
}

export interface OpenTabResult {
  layout: PaneLayout
  tabId: string
}

export function openTab(
  layout: PaneLayout,
  target: PaneTabTarget,
  options: { createdAt: number; focus?: boolean } = { createdAt: 0 },
): OpenTabResult | null {
  const tabId = buildTabId(target)
  const focus = options.focus ?? true

  const existing = findPaneContainingTab(layout.root, tabId)
  if (existing) {
    const stored = existing.pane.tabs.find((tab) => tab.tabId === tabId)
    const retargeted =
      stored && !tabTargetsEqual(stored.target, target)
        ? retargetTab(layout, existing.path, tabId, target)
        : layout
    if (!focus) return { layout: retargeted, tabId }
    return { layout: focusTab(retargeted, tabId) ?? retargeted, tabId }
  }

  const paneId = paneForNewTab(layout, target)
  if (!paneId) return null

  const root = insertTabIntoPane(layout.root, paneId, createTab(target, options.createdAt), {
    focus,
  })
  if (!root) return null

  return { layout: { root, focusedPaneId: focus ? paneId : layout.focusedPaneId }, tabId }
}


function findGroupPath(node: PaneNode, groupId: string, path: number[] = []): number[] | null {
  if (isGroup(node)) {
    if (node.id === groupId) return path
    for (const [index, child] of node.children.entries()) {
      const found = findGroupPath(child, groupId, [...path, index])
      if (found) return found
    }
  }
  return null
}

export function setGroupSizes(
  layout: PaneLayout,
  groupId: string,
  sizes: readonly number[],
): PaneLayout | null {
  const path = findGroupPath(layout.root, groupId)
  if (!path) return null
  const group = getNodeAtPath(layout.root, path)
  if (!group || !isGroup(group)) return null
  if (sizes.length !== group.children.length) return null

  const next = redistributeToMinimum(normalizeSizes(sizes, group.children.length))
  const unchanged = next.every((size, i) => Math.abs(size - (group.sizes[i] ?? 0)) < 1e-6)
  if (unchanged) return null

  const root = replaceNodeAtPath(
    layout.root,
    path,
    createGroup(group.id, group.direction, group.children, next),
  )
  return { ...layout, root }
}

export function resizeGroup(
  layout: PaneLayout,
  groupId: string,
  index: number,
  deltaRatio: number,
): PaneLayout | null {
  if (deltaRatio === 0 || !Number.isFinite(deltaRatio)) return null

  const path = findGroupPath(layout.root, groupId)
  if (!path) return null
  const group = getNodeAtPath(layout.root, path)
  if (!group || !isGroup(group)) return null

  const sizes = clampPairSizes(group.sizes, index, deltaRatio)
  const unchanged = sizes.every((size, i) => Math.abs(size - (group.sizes[i] ?? 0)) < 1e-9)
  if (unchanged) return null

  const root = replaceNodeAtPath(
    layout.root,
    path,
    createGroup(group.id, group.direction, group.children, sizes),
  )
  return { ...layout, root }
}
