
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
} from "./types"

export { MIN_PANE_FRACTION, clampPairSizes, normalizeSizes, redistributeToMinimum } from "./sizes"

export {
  AUTOMATION_PATH_PREFIXES,
  AUTOMATIONS_PATH,
  CHAT_ROUTE_PATTERN,
  HOME_PATH,
  PLUGIN_PAGE_ROUTE_PATTERN,
  PROJECT_SECTIONS,
  PROJECTS_PATH,
  STACKS_PATH,
  chatPath,
  fallbackPathAfterClose,
  isProjectSection,
  pageTargetForPath,
  pluginPagePath,
  projectPath,
  resolvePageRoute,
  stackPath,
  type PageRoute,
  type ProjectSection,
} from "./pageTabs"

export { buildTabId, isSingletonTabKind, normalizeTabTarget, tabTargetsEqual } from "./tabTarget"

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
} from "./tree"

export {
  closeTab,
  focusPane,
  focusTab,
  moveTabToPane,
  openTab,
  placeTab,
  reorderPaneTabs,
  resizeGroup,
  setGroupSizes,
  shiftTab,
  splitPane,
  type OpenTabResult,
  type SplitPaneArgs,
} from "./operations"

export {
  collectPaneBounds,
  findAdjacentPane,
  type PaneBounds,
  type PaneDirection,
  type PaneRect,
} from "./navigation"

export { KEYBOARD_RESIZE_STEP, findResizeBoundary, type PaneResizeBoundary } from "./resize"

export { normalizeLayout } from "./normalize"

export {
  PANE_MIN_EXTENT,
  axisOf,
  fitPaneTree,
  foldPanes,
  requiredExtent,
  toSourceSizes,
  type FittedPaneTree,
  type PaneExtent,
} from "./fit"
