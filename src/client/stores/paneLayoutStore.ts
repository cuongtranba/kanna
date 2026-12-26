import { create } from "zustand"
import { persist } from "zustand/middleware"
import { localPersistStorage } from "#client/stores/localPersistStorage.ts"
import {
  activeTabIdOf,
  closeTab as closeTabInLayout,
  collectPanes,
  createDefaultLayout,
  findAdjacentPane,
  findPaneContainingTab,
  findResizeBoundary,
  focusPane as focusPaneInLayout,
  focusTab as focusTabInLayout,
  moveTabToPane as moveTabInLayout,
  normalizeLayout,
  openTab as openTabInLayout,
  placeTab as placeTabInLayout,
  reorderPaneTabs as reorderPaneTabsInLayout,
  resizeGroup as resizeGroupInLayout,
  setGroupSizes as setGroupSizesInLayout,
  shiftTab as shiftTabInLayout,
  splitPane as splitPaneInLayout,
  type PaneDirection,
  type PaneLayout,
  type PaneTabTarget,
  type SplitPosition,
} from "#client/lib/paneTree/index.ts"
import { isRecord } from "#shared/errors.ts"
import { asJsonValue } from "#client/lib/asJsonValue.ts"
import { buildLayoutFromLegacy, type LegacyProjectLayout } from "#client/stores/paneLayoutMigration.ts"
import { recordRecentTab } from "#client/lib/tabSwitcher.ts"


interface PaneLayoutState {
  layout: PaneLayout
  nodeSequence: number
  recentTabIds: readonly string[]

  getLayout: () => PaneLayout
  openTab: (target: PaneTabTarget, options?: { focus?: boolean }) => void
  closeTab: (tabId: string) => void
  closeTabsFor: (targets: { chatIds: readonly string[]; boardIds: readonly string[] }) => void
  focusTab: (tabId: string) => void
  focusPane: (paneId: string) => void
  splitPane: (args: { tabId: string; targetPaneId: string; position: SplitPosition }) => void
  openTabBeside: (target: PaneTabTarget, position: SplitPosition) => void
  moveTabToPane: (tabId: string, toPaneId: string, index?: number) => void
  focusAdjacentPane: (direction: PaneDirection) => void
  resizeFocusedPane: (direction: PaneDirection) => void
  cycleFocusedPaneTab: (delta: number) => void
  closeFocusedTab: () => void
  splitFocusedPane: (position: SplitPosition) => void
  reorderPaneTabs: (paneId: string, orderedTabIds: readonly string[]) => void
  placeTab: (tabId: string, targetTabId: string) => void
  shiftTab: (tabId: string, delta: number) => void
  resizeGroup: (groupId: string, index: number, deltaRatio: number) => void
  setGroupSizes: (groupId: string, sizes: readonly number[]) => void
  seedFromLegacy: (legacy: LegacyProjectLayout) => void
}

function hasAnyTab(layout: PaneLayout): boolean {
  return collectPanes(layout.root).some((pane) => pane.tabs.length > 0)
}

export const usePaneLayoutStore = create<PaneLayoutState>()(
  persist(
    (set, get) => {
      function apply(operation: (layout: PaneLayout) => PaneLayout | null): void {
        set((state) => {
          const next = operation(state.layout)
          if (!next || next === state.layout) return state
          return { ...state, layout: next, recentTabIds: recordRecentTab(state.recentTabIds, next) }
        })
      }

      function takeNodeIds() {
        const sequence = get().nodeSequence + 1
        set({ nodeSequence: sequence })
        return { paneId: `pane-${sequence}`, groupId: `group-${sequence}` }
      }

      return {
        layout: createDefaultLayout(),
        nodeSequence: 0,
        recentTabIds: [],

        getLayout: () => get().layout,

        openTab: (target, options) =>
          apply((layout) =>
            openTabInLayout(layout, target, { createdAt: 0, focus: options?.focus })?.layout ?? null),

        closeTab: (tabId) => apply((layout) => closeTabInLayout(layout, tabId)),

        closeTabsFor: ({ chatIds, boardIds }) =>
          apply((layout) => {
            const doomed = collectPanes(layout.root).flatMap((pane) => pane.tabs).filter(({ target }) =>
              (target.kind === "chat" && chatIds.includes(target.chatId))
              || (target.kind === "board" && boardIds.includes(target.boardId)))
            if (doomed.length === 0) return null
            return doomed.reduce((current, tab) => closeTabInLayout(current, tab.tabId) ?? current, layout)
          }),

        focusTab: (tabId) => apply((layout) => focusTabInLayout(layout, tabId)),

        focusPane: (paneId) => apply((layout) => focusPaneInLayout(layout, paneId)),

        splitPane: (args) => {
          const ids = takeNodeIds()
          apply((layout) => splitPaneInLayout(layout, { ...args, ids }))
        },

        openTabBeside: (target, position) => {
          const ids = takeNodeIds()
          apply((layout) => {
            const opened = openTabInLayout(layout, target, { createdAt: 0, focus: false })
            const paneId = layout.focusedPaneId
            if (!opened || !paneId) return opened?.layout ?? null
            if (findPaneContainingTab(opened.layout.root, opened.tabId)?.pane.id !== paneId) return opened.layout
            const split = splitPaneInLayout(opened.layout, { tabId: opened.tabId, targetPaneId: paneId, position, ids })
            return split ? focusPaneInLayout(split, paneId) ?? split : opened.layout
          })
        },

        moveTabToPane: (tabId, toPaneId, index) =>
          apply((layout) => moveTabInLayout(layout, tabId, toPaneId, index)),


        focusAdjacentPane: (direction) =>
          apply((layout) => {
            if (!layout.focusedPaneId) return null
            const nextId = findAdjacentPane(layout.root, layout.focusedPaneId, direction)
            return nextId ? focusPaneInLayout(layout, nextId) : null
          }),

        resizeFocusedPane: (direction) =>
          apply((layout) => {
            if (!layout.focusedPaneId) return null
            const boundary = findResizeBoundary(layout.root, layout.focusedPaneId, direction)
            if (!boundary) return null
            return resizeGroupInLayout(layout, boundary.groupId, boundary.index, boundary.deltaRatio)
          }),

        cycleFocusedPaneTab: (delta) =>
          apply((layout) => {
            const pane = collectPanes(layout.root).find((p) => p.id === layout.focusedPaneId)
            if (!pane || pane.tabs.length === 0) return null

            const current = pane.tabs.findIndex((tab) => tab.tabId === pane.focusedTabId)
            const from = current === -1 ? 0 : current
            const next = (((from + delta) % pane.tabs.length) + pane.tabs.length) % pane.tabs.length
            return focusTabInLayout(layout, pane.tabs[next].tabId)
          }),

        closeFocusedTab: () =>
          apply((layout) => {
            const pane = collectPanes(layout.root).find((p) => p.id === layout.focusedPaneId)
            const tabId = pane ? activeTabIdOf(pane) : null
            return tabId ? closeTabInLayout(layout, tabId) : null
          }),

        splitFocusedPane: (position) => {
          const layout = get().layout
          const pane = collectPanes(layout.root).find((p) => p.id === layout.focusedPaneId)
          const tabId = pane ? activeTabIdOf(pane) : null
          if (!pane || !tabId) return

          const ids = takeNodeIds()
          apply((current) =>
            splitPaneInLayout(current, { tabId, targetPaneId: pane.id, position, ids }),
          )
        },

        reorderPaneTabs: (paneId, orderedTabIds) =>
          apply((layout) => reorderPaneTabsInLayout(layout, paneId, orderedTabIds)),

        placeTab: (tabId, targetTabId) => apply((layout) => placeTabInLayout(layout, tabId, targetTabId)),

        shiftTab: (tabId, delta) => apply((layout) => shiftTabInLayout(layout, tabId, delta)),

        resizeGroup: (groupId, index, deltaRatio) =>
          apply((layout) => resizeGroupInLayout(layout, groupId, index, deltaRatio)),

        setGroupSizes: (groupId, sizes) =>
          apply((layout) => setGroupSizesInLayout(layout, groupId, sizes)),

        seedFromLegacy: (legacy) =>
          set((state) => {
            if (hasAnyTab(state.layout)) return state
            const layout = buildLayoutFromLegacy(legacy)
            return { ...state, layout, recentTabIds: recordRecentTab(state.recentTabIds, layout) }
          }),
      }
    },
    {
      name: "pane-layouts",
      storage: localPersistStorage(),
      version: 2,
      migrate: (persisted, version) => {
        if (version >= 2) return persisted
        const rawSequence = isRecord(persisted) ? persisted.nodeSequence : undefined
        return { nodeSequence: typeof rawSequence === "number" ? rawSequence : 0 }
      },
      merge: (persisted, current) => {
        if (!isRecord(persisted)) return current

        const normalized = normalizeLayout(asJsonValue(persisted.layout))
        const layout = hasAnyTab(normalized) ? normalized : current.layout

        const rawSequence = persisted.nodeSequence
        const nodeSequence =
          typeof rawSequence === "number" && Number.isFinite(rawSequence) ? rawSequence : 0

        const rawRecent = persisted.recentTabIds
        const recentTabIds = Array.isArray(rawRecent)
          ? rawRecent.filter((tabId): tabId is string => typeof tabId === "string")
          : current.recentTabIds

        return { ...current, layout, nodeSequence, recentTabIds }
      },
      partialize: (state) => ({
        layout: state.layout,
        nodeSequence: state.nodeSequence,
        recentTabIds: state.recentTabIds,
      }),
    },
  ),
)
