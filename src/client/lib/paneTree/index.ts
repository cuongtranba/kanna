
export {
  MAX_TREE_DEPTH,
  DEFAULT_PANE_ID,
  isGroup,
  isPane,
  type NodeIdSource,
  type PageKind,
  type PageTabTarget,
  type PaneLayout,
  type PaneLeaf,
  type PaneGroup,
  type PaneNode,
  type PaneTab,
  type PaneTabKind,
  type PaneTabTarget,
  type SplitDirection,
  type SplitPosition,
} from "#client/lib/paneTree/types.ts"

export { MIN_PANE_FRACTION, clampPairSizes, normalizeSizes, redistributeToMinimum } from "#client/lib/paneTree/sizes.ts"

export {
  CHAT_ROUTE_PATTERN,
  PLUGIN_PAGE_ROUTE_PATTERN,
  chatPath,
  fallbackPathAfterClose,
  pageTargetForPath,
  pluginPagePath,
  resolvePageRoute,
  type PageRoute,
} from "#client/lib/paneTree/pageTabs.ts"

export { buildTabId, isSingletonTabKind, normalizeTabTarget, tabTargetsEqual } from "#client/lib/paneTree/tabTarget.ts"

export {
  activeTabIdOf,
  collectPanes,
  createDefaultLayout,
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
  removePaneByPath,
  replaceNodeAtPath,
  type DetachTabResult,
} from "#client/lib/paneTree/tree.ts"

export {
  closeTab,
  focusPane,
  focusTab,
  moveTabToPane,
  openTab,
  reorderPaneTabs,
  resizeGroup,
  setGroupSizes,
  splitPane,
  type OpenTabResult,
  type SplitPaneArgs,
} from "#client/lib/paneTree/operations.ts"

export {
  collectPaneBounds,
  findAdjacentPane,
  type PaneBounds,
  type PaneDirection,
  type PaneRect,
} from "#client/lib/paneTree/navigation.ts"

export { KEYBOARD_RESIZE_STEP, findResizeBoundary, type PaneResizeBoundary } from "#client/lib/paneTree/resize.ts"

export { normalizeLayout } from "#client/lib/paneTree/normalize.ts"
