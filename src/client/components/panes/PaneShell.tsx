import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { activeTabIdOf, type PaneLeaf, type PaneTabTarget, type SplitPosition } from "#client/lib/paneTree/index.ts"
import { cn } from "#client/lib/utils.ts"
import { isDrawerViewport } from "#client/lib/viewport.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { PaneScopedStore } from "#client/stores/paneScopedStore.ts"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { WorkspaceHeaderAccessory } from "#client/components/workspace/WorkspaceHeader.tsx"
import type { PaneContentRegistry } from "#client/components/panes/paneContentRegistry.ts"
import { renderPaneContent, sameRenderers } from "#client/components/panes/paneContentRegistry.ts"
import { HeaderTabSwitcher, PaneTabStrip } from "#client/components/panes/PaneTabStrip.tsx"
import { selectRetainedTabIds } from "#client/components/panes/paneRetention.ts"
import { sameTabPresentation, type TabPresentationContext } from "#client/components/panes/tabPresentation.ts"


export interface SplitArgs {
  tabId: string
  paneId: string
  position: SplitPosition
}

export interface PaneShellProps {
  pane: PaneLeaf
  isFocused: boolean
  registry: PaneContentRegistry
  presentation: TabPresentationContext
  onSelectTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onShiftTab: (tabId: string, delta: 1 | -1) => void
  onSplit: (args: SplitArgs) => void
  revealTabId?: string | null
}

function rendersOwnHeader(target: PaneTabTarget | undefined): boolean {
  return target?.kind === "chat" || target?.kind === "page"
}

function samePaneShellProps(prev: PaneShellProps, next: PaneShellProps): boolean {
  const targets = next.pane.tabs.map((tab) => tab.target)
  return prev.pane === next.pane
    && prev.isFocused === next.isFocused
    && prev.onSelectTab === next.onSelectTab
    && prev.onCloseTab === next.onCloseTab
    && prev.onShiftTab === next.onShiftTab
    && prev.onSplit === next.onSplit
    && prev.revealTabId === next.revealTabId
    && sameRenderers(prev.registry, next.registry, targets)
    && sameTabPresentation(prev.presentation, next.presentation, targets)
}

function PaneShellScope(props: PaneShellProps) {
  return (
    <PaneScopedStore.Provider init={undefined}>
      <PaneShellInner {...props} />
    </PaneScopedStore.Provider>
  )
}

export const PaneShell = memo(PaneShellScope, samePaneShellProps)

function PaneShellInner({
  pane,
  isFocused,
  registry,
  presentation,
  onSelectTab,
  onCloseTab,
  onShiftTab,
  onSplit,
  revealTabId = null,
}: PaneShellProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const storeApi = PaneScopedStore.useScopedStoreApi()
  const setLayoutWidth = PaneScopedStore.useScopedStore((s) => s.setLayoutWidth)
  const layoutWidth = PaneScopedStore.useScopedStore((s) => s.layoutWidth)

  useLayoutEffect(() => {
    const element = containerRef.current
    if (!element) return

    const update = () => {
      const next = element.clientWidth
      const current = storeApi.getState().layoutWidth
      if (Math.abs(current - next) >= 1) {
        setLayoutWidth(next)
      }
    }

    const observer = new ResizeObserver(update)
    observer.observe(element)
    update()
    return () => observer.disconnect()
  }, [storeApi, setLayoutWidth])

  const activeTabId = activeTabIdOf(pane)

  useEffect(() => {
    if (revealTabId === null || revealTabId === activeTabId) return
    if (pane.tabs.some((tab) => tab.tabId === revealTabId)) onSelectTab(revealTabId)
  }, [activeTabId, onSelectTab, pane.tabs, revealTabId])

  const handleSplit = useCallback(
    (position: SplitPosition) => {
      if (activeTabId) onSplit({ tabId: activeTabId, paneId: pane.id, position })
    },
    [activeTabId, pane.id, onSplit],
  )

  const tabRecency = PaneScopedStore.useScopedStore((s) => s.tabRecency)
  const noteTabActivated = PaneScopedStore.useScopedStore((s) => s.noteTabActivated)

  useEffect(() => {
    if (activeTabId) noteTabActivated(activeTabId)
  }, [activeTabId, noteTabActivated])

  const phone = useViewportStore((state) => isDrawerViewport(state.width))
  const workspaceIsSplit = usePaneLayoutStore((state) => state.layout.root.kind === "group")
  const activeHasOwnHeader = rendersOwnHeader(pane.tabs.find((tab) => tab.tabId === activeTabId)?.target)
  const pageTabCount = pane.tabs.filter((tab) => tab.target.kind === "page").length
  const foldsIntoHeader = activeHasOwnHeader && !workspaceIsSplit && pageTabCount <= 1 && pane.tabs.length - pageTabCount <= 1
  const showTabStrip = phone ? !activeHasOwnHeader : !foldsIntoHeader

  const headerAccessory = useMemo(
    () => !showTabStrip && pane.tabs.length > 1 ? (
      <HeaderTabSwitcher
        pane={pane}
        presentation={presentation}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onSplit={phone ? undefined : handleSplit}
        onShiftTab={onShiftTab}
      />
    ) : null,
    [showTabStrip, phone, pane, presentation, onSelectTab, onCloseTab, onShiftTab, handleSplit],
  )

  const retainedTabIds = useMemo(
    () => new Set(selectRetainedTabIds({ tabs: pane.tabs, activeTabId, recency: tabRecency })),
    [pane.tabs, activeTabId, tabRecency],
  )

  return (
    <div ref={containerRef} className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
      {showTabStrip ? (
        <PaneTabStrip
          pane={pane}
          isPaneFocused={isFocused}
          width={layoutWidth}
          presentation={presentation}
          onSelectTab={onSelectTab}
          onCloseTab={onCloseTab}
          onShiftTab={onShiftTab}
          onSplit={handleSplit}
        />
      ) : null}
      <WorkspaceHeaderAccessory.Provider value={headerAccessory}>
        <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {pane.tabs
            .filter((tab) => retainedTabIds.has(tab.tabId))
            .map((tab) => {
              const isActiveTab = tab.tabId === activeTabId
              return (
                <div
                  key={tab.tabId}
                  className={cn(
                    "absolute inset-0 flex min-h-0 min-w-0 flex-col",
                    !isActiveTab && "invisible pointer-events-none",
                  )}
                  inert={!isActiveTab}
                >
                  {renderPaneContent(registry, tab.target, pane, isFocused && isActiveTab, isActiveTab)}
                </div>
              )
            })}
        </div>
      </WorkspaceHeaderAccessory.Provider>
    </div>
  )
}
