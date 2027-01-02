import { useDroppable } from "@dnd-kit/core"
import { horizontalListSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable"
import { SessionMark } from "#client/components/ui/session-mark.tsx"
import { ArrowLeft, ArrowRight, ChevronsUpDown, Columns2, Rows2 } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef } from "react"
import { activeTabIdOf, type PaneLeaf, type SplitPosition } from "#client/lib/paneTree/index.ts"
import {
  chatDotBgClass,
  type ChatStatusIndicator,
  type SessionStateBadge,
} from "#client/lib/chatStatusIndicator.ts"
import { SessionStatusGlyph } from "#client/app/project/SessionStatus.tsx"
import { cn } from "#client/lib/utils.ts"
import { isDrawerViewport } from "#client/lib/viewport.ts"
import { DEFAULT_TAB_MIN_WIDTH } from "#shared/pane-tab-width.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { Tooltip, TooltipContent, TooltipTrigger } from "#client/components/ui/tooltip.tsx"
import { Kbd } from "#client/components/ui/kbd.tsx"
import { tabJumpHint } from "#client/lib/tabSwitcher.ts"
import { useTabSwitcherStore } from "#client/stores/tabSwitcherStore.ts"
import { SHELL_TOP_BAND_CLASS } from "#client/lib/shellChrome.ts"
import { computeTabStripLayout } from "#client/components/panes/tabStripLayout.ts"
import { stripDropId, tabDragId } from "#client/components/panes/paneDndIds.ts"
import { describeTab, type TabPresentationContext } from "#client/components/panes/tabPresentation.ts"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "#client/components/ui/popover.tsx"
import { WorkspaceHeader } from "#client/components/workspace/WorkspaceHeader.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"


export interface PaneTabStripProps {
  pane: PaneLeaf
  isPaneFocused: boolean
  width: number
  presentation: TabPresentationContext
  onSelectTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onShiftTab: (tabId: string, delta: 1 | -1) => void
  onSplit: (position: SplitPosition) => void
}

const SHIFT_KEYS: Readonly<Record<string, 1 | -1>> = { ArrowLeft: -1, ArrowRight: 1 }

const ROW_SHIFT_KEYS: Readonly<Record<string, 1 | -1>> = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }

const ACTIONS_WIDTH = 52

const SPLIT_NEEDS_TWO_TABS = "Open another tab to split — a pane cannot be left empty"

const MIDDLE_MOUSE_BUTTON = 1

export function PaneTabStrip(props: PaneTabStripProps) {
  const viewportWidth = useViewportStore((state) => state.width)
  if (isDrawerViewport(viewportWidth)) return <PhoneTabHeader {...props} />
  return <DesktopTabStrip {...props} />
}

export type HeaderTabSwitcherProps = Pick<PaneTabStripProps, "pane" | "presentation" | "onSelectTab" | "onCloseTab"> & {
  onSplit?: (position: SplitPosition) => void
  onShiftTab?: (tabId: string, delta: 1 | -1) => void
}

function PhoneTabHeader({ pane, presentation, onSelectTab, onCloseTab }: PaneTabStripProps) {
  const activeTabId = activeTabIdOf(pane)
  const activeTab = pane.tabs.find((tab) => tab.tabId === activeTabId) ?? pane.tabs[0] ?? null
  const active = activeTab ? describeTab(activeTab.target, presentation) : null

  return (
    <div data-pane-tab-strip className="shrink-0 bg-background">
      <WorkspaceHeader
        crumbs={active ? [{ label: active.label }] : []}
        trailing={
          <>
            {active?.indicator ? <span className="sr-only">{active.indicator.label}</span> : null}
            {pane.tabs.length > 1 ? (
              <HeaderTabSwitcher pane={pane} presentation={presentation} onSelectTab={onSelectTab} onCloseTab={onCloseTab} />
            ) : null}
          </>
        }
      />
    </div>
  )
}

export function HeaderTabSwitcher({ pane, presentation, onSelectTab, onCloseTab, onSplit, onShiftTab }: HeaderTabSwitcherProps) {
  const activeTabId = activeTabIdOf(pane)
  const activeIndex = pane.tabs.findIndex((tab) => tab.tabId === activeTabId)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Switch tab, ${pane.tabs.length} open`}
          className="flex shrink-0 items-center justify-center gap-1 rounded-[9px] p-[7px] text-13 text-muted-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand max-rail:min-h-11 max-rail:min-w-11"
        >
          <span aria-hidden className="tabular-nums">{pane.tabs.length}</span>
          <ChevronsUpDown aria-hidden className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(20rem,calc(100vw-1rem))] rounded-[14px] p-[6px]">
        <nav aria-label="Open tabs">
          <ul data-phone-tab-list className="flex max-h-[60vh] flex-col gap-0.5 overflow-y-auto">
            {pane.tabs.map((tab) => (
              <TabSwitcherRow
                key={tab.tabId}
                tabId={tab.tabId}
                isActive={tab.tabId === activeTabId}
                view={describeTab(tab.target, presentation)}
                onSelect={onSelectTab}
                onClose={onCloseTab}
                onShift={onShiftTab}
              />
            ))}
          </ul>
        </nav>
        {onShiftTab && activeTabId && activeIndex !== -1 ? (
          <div role="group" aria-label="Arrange tabs" className="mt-[6px] flex flex-col gap-0.5 border-t border-border pt-[6px]">
            <ArrangeChoice label="Move tab left" icon={ArrowLeft} disabled={activeIndex === 0} onClick={() => onShiftTab(activeTabId, -1)} />
            <ArrangeChoice label="Move tab right" icon={ArrowRight} disabled={activeIndex === pane.tabs.length - 1} onClick={() => onShiftTab(activeTabId, 1)} />
          </div>
        ) : null}
        {onSplit ? (
          <div role="group" aria-label="Split this pane" className="mt-[6px] flex flex-col gap-0.5 border-t border-border pt-[6px]">
            <SplitChoice label="Split right" icon={Columns2} onSplit={() => onSplit("right")} />
            <SplitChoice label="Split down" icon={Rows2} onSplit={() => onSplit("bottom")} />
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

function SplitChoice({ label, icon: Icon, onSplit }: { label: string; icon: React.ComponentType<{ className?: string }>; onSplit: () => void }) {
  return (
    <PopoverClose asChild>
      <button
        type="button"
        onClick={onSplit}
        className="flex min-h-9 min-w-0 items-center gap-[9px] rounded-[9px] px-[10px] text-left text-sm text-rail-text transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand"
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 truncate">{label}</span>
      </button>
    </PopoverClose>
  )
}

function ArrangeChoice({ label, icon: Icon, disabled, onClick }: { label: string; icon: React.ComponentType<{ className?: string }>; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-9 min-w-0 items-center gap-[9px] rounded-[9px] px-[10px] text-left text-sm text-rail-text transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default disabled:text-muted-foreground disabled:hover:bg-transparent"
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 truncate">{label}</span>
    </button>
  )
}

function TabSwitcherRow({ tabId, isActive, view, onSelect, onClose, onShift }: {
  tabId: string
  isActive: boolean
  view: ReturnType<typeof describeTab>
  onSelect: (tabId: string) => void
  onClose: (tabId: string) => void
  onShift?: (tabId: string, delta: 1 | -1) => void
}) {
  const Icon = view.icon
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      const delta = event.altKey && event.shiftKey ? ROW_SHIFT_KEYS[event.key] : undefined
      if (delta === undefined || !onShift) return
      event.preventDefault()
      event.stopPropagation()
      onShift(tabId, delta)
    },
    [onShift, tabId],
  )
  return (
    <li className="flex min-w-0 items-center">
      <PopoverClose asChild>
        <button
          type="button"
          data-tab-id={tabId}
          aria-current={isActive ? "page" : undefined}
          aria-keyshortcuts={onShift ? "Alt+Shift+ArrowUp Alt+Shift+ArrowDown" : undefined}
          onClick={() => onSelect(tabId)}
          onKeyDown={handleKeyDown}
          className={cn(
            "flex min-h-11 min-w-0 flex-1 items-center gap-[9px] rounded-[9px] px-[10px] text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-brand",
            isActive ? "bg-selected font-[550] text-tab-text-active" : "text-rail-text hover:bg-hover",
          )}
        >
          <Icon aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 truncate">{view.label}</span>
        </button>
      </PopoverClose>
      {view.closable ? (
        <button
          type="button"
          aria-label={`Close ${view.label}`}
          onClick={() => onClose(tabId)}
          className="flex size-11 shrink-0 items-center justify-center rounded-[9px] text-muted-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand"
        >
          <WorkspaceIcon name="close" className="size-4" />
        </button>
      ) : null}
    </li>
  )
}

function DesktopTabStrip({
  pane,
  isPaneFocused,
  width,
  presentation,
  onSelectTab,
  onCloseTab,
  onShiftTab,
  onSplit,
}: PaneTabStripProps) {
  const { setNodeRef: setStripRef } = useDroppable({ id: stripDropId(pane.id) })
  const sortableIds = useMemo(() => pane.tabs.map((tab) => tabDragId(tab.tabId)), [pane.tabs])
  const tabMinWidth = useAppSettingsStore(
    (state) => state.settings?.panes.tabMinWidth ?? DEFAULT_TAB_MIN_WIDTH,
  )
  const jumpHintsVisible = useTabSwitcherStore((state) => state.jumpHintsVisible)
  const showJumpHints = jumpHintsVisible && isPaneFocused
  const hasTabToKeep = pane.tabs.length > 1

  const layout = computeTabStripLayout({
    availableWidth: width,
    tabCount: pane.tabs.length,
    actionsWidth: ACTIONS_WIDTH,
    minTabWidth: tabMinWidth,
  })

  const handleSplitRight = useCallback(() => onSplit("right"), [onSplit])
  const handleSplitDown = useCallback(() => onSplit("bottom"), [onSplit])

  const scrollerRef = useRef<HTMLDivElement>(null)
  const hasAlignedRef = useRef(false)
  const activeTabId = activeTabIdOf(pane)

  useEffect(() => {
    const active = scrollerRef.current?.querySelector<HTMLElement>('[data-tab-active="true"]')
    if (typeof active?.scrollIntoView !== "function") return

    const instant = !hasAlignedRef.current
    hasAlignedRef.current = true
    active.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      ...(instant ? { behavior: "instant" as const } : {}),
    })
  }, [activeTabId])

  const focusActiveAfterCloseRef = useRef(false)
  const handleCloseByKey = useCallback(
    (tabId: string) => {
      focusActiveAfterCloseRef.current = true
      onCloseTab(tabId)
    },
    [onCloseTab],
  )

  useEffect(() => {
    if (!focusActiveAfterCloseRef.current) return
    focusActiveAfterCloseRef.current = false
    scrollerRef.current?.querySelector<HTMLElement>('[role="tab"][data-tab-active="true"]')?.focus()
  }, [activeTabId, pane.tabs])

  return (
    <div
      ref={setStripRef}
      data-pane-tab-strip
      className={cn(
        "flex shrink-0 items-center border-b border-border bg-shell",
        SHELL_TOP_BAND_CLASS,
      )}
    >
      <div
        ref={scrollerRef}
        role="tablist"
        aria-label="Open tabs"
        data-swipe-scroll-x={layout.scrolls ? "true" : undefined}
        className={cn(
          "flex min-w-0 flex-1 items-center self-stretch",
          layout.scrolls &&
            "overflow-x-auto overscroll-x-contain touch-pan-x motion-safe:scroll-smooth",
        )}
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        <SortableContext items={sortableIds} strategy={horizontalListSortingStrategy}>
        {pane.tabs.map((tab, index) => {
          const isActive = activeTabId === tab.tabId
          const { label, icon: Icon, closable, indicator, sessionBadge } = describeTab(
            tab.target,
            presentation,
          )

          return (
            <PaneTab
              key={tab.tabId}
              tabId={tab.tabId}
              label={label}
              Icon={Icon}
              indicator={indicator}
              sessionBadge={sessionBadge}
              jumpHint={showJumpHints ? tabJumpHint(index, pane.tabs.length) : null}
              isActive={isActive}
              isPaneFocused={isPaneFocused}
              showLabel={layout.showLabel}
              closable={closable}
              width={layout.tabWidth}
              onSelect={onSelectTab}
              onClose={onCloseTab}
              onCloseByKey={handleCloseByKey}
              onShift={onShiftTab}
            />
          )
        })}
        </SortableContext>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 pr-0.5">
          <StripAction
            label="Split right"
            disabledReason={SPLIT_NEEDS_TWO_TABS}
            disabled={!hasTabToKeep}
            onClick={handleSplitRight}
            icon={Columns2}
          />
          <StripAction
            label="Split down"
            disabledReason={SPLIT_NEEDS_TWO_TABS}
            disabled={!hasTabToKeep}
            onClick={handleSplitDown}
            icon={Rows2}
          />
        </div>
    </div>
  )
}

interface PaneTabProps {
  tabId: string
  label: string
  Icon: React.ComponentType<{ className?: string }>
  indicator: ChatStatusIndicator | null
  sessionBadge: SessionStateBadge | null
  jumpHint: string | null
  isActive: boolean
  isPaneFocused: boolean
  showLabel: boolean
  closable: boolean
  width: number
  onSelect: (tabId: string) => void
  onClose: (tabId: string) => void
  onCloseByKey: (tabId: string) => void
  onShift: (tabId: string, delta: 1 | -1) => void
}

function PaneTab({
  tabId,
  label,
  Icon,
  indicator,
  sessionBadge,
  jumpHint,
  isActive,
  isPaneFocused,
  showLabel,
  closable,
  width,
  onSelect,
  onClose,
  onCloseByKey,
  onShift,
}: PaneTabProps) {
  const handleSelect = useCallback(() => onSelect(tabId), [onSelect, tabId])
  const handleClose = useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation()
      onClose(tabId)
    },
    [onClose, tabId],
  )

  const handleAuxClick = useCallback(
    (event: React.MouseEvent) => {
      if (event.button !== MIDDLE_MOUSE_BUTTON || !closable) return
      event.preventDefault()
      event.stopPropagation()
      onClose(tabId)
    },
    [closable, onClose, tabId],
  )

  const handleMouseDown = useCallback((event: React.MouseEvent) => {
    if (event.button === MIDDLE_MOUSE_BUTTON) event.preventDefault()
  }, [])

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      const shift = event.altKey && event.shiftKey ? SHIFT_KEYS[event.key] : undefined
      if (shift) {
        event.preventDefault()
        event.stopPropagation()
        onShift(tabId, shift)
        return
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault()
        onSelect(tabId)
        return
      }
      if (event.key !== "Delete" || !closable) return
      event.preventDefault()
      onCloseByKey(tabId)
    },
    [closable, onCloseByKey, onSelect, onShift, tabId],
  )

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: tabDragId(tabId) })

  const statusLines: string[] = []
  if (indicator) statusLines.push(indicator.label)
  if (sessionBadge) statusLines.push(sessionBadge.title)

  const tab = (
    <div
      {...attributes}
      role="tab"
      aria-selected={isActive}
      data-tab-id={tabId}
      data-tab-active={isActive ? "true" : "false"}
      aria-keyshortcuts={closable ? "Delete Alt+Shift+ArrowLeft Alt+Shift+ArrowRight" : "Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"}
      onKeyDown={handleKeyDown}
      className="flex min-w-0 flex-1 items-center gap-[7px] self-stretch focus-visible:outline-none"
    >
      <TabGlyph jumpHint={jumpHint} indicator={indicator} Icon={Icon} />
      {indicator ? <span className="sr-only">{indicator.label}</span> : null}

      {sessionBadge && showLabel ? (
        <span
          aria-hidden
          data-tab-session-badge
          className={cn("flex shrink-0 items-center", sessionBadge.toneClass)}
        >
          <SessionMark kind={sessionBadge.kind} />
        </span>
      ) : null}

      {showLabel ? <span data-flip-title className="min-w-0 flex-1 truncate text-13">{label}</span> : null}
    </div>
  )

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      onClick={handleSelect}
      onAuxClick={handleAuxClick}
      onMouseDown={handleMouseDown}
      className={cn(
        "group relative flex h-9 shrink-0 cursor-pointer items-center gap-[7px] rounded-[9px] border-x-2 border-transparent bg-clip-padding px-2 text-13 transition-colors has-[[role=tab]:focus-visible]:outline-2 has-[[role=tab]:focus-visible]:outline-brand",
        isActive ? "bg-background font-[550] text-tab-text-active" : "text-muted-foreground hover:bg-hover",
        "touch-none",
        isDragging && "opacity-50",
      )}
      style={{ width, transform: transform ? `translate3d(${transform.x}px, 0, 0)` : undefined, transition }}
    >
      {isActive ? (
        <span
          aria-hidden
          data-tab-indicator={isPaneFocused ? "focused" : "unfocused"}
          className={cn(
            "absolute inset-x-2 bottom-[3px] h-0.5 rounded-full",
            isPaneFocused ? "bg-destructive" : "bg-border",
          )}
        />
      ) : null}

      {showLabel && statusLines.length === 0 ? (
        tab
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>{tab}</TooltipTrigger>
          <TooltipContent side="bottom">
            <span>{label}</span>
            {statusLines.map((line) => (
              <span key={line} className="block text-muted-foreground">
                {line}
              </span>
            ))}
          </TooltipContent>
        </Tooltip>
      )}

      {closable ? (
        <button
          type="button"
          aria-label={`Close ${label}`}
          aria-hidden
          tabIndex={-1}
          onClick={handleClose}
          className="ml-auto flex size-6 shrink-0 items-center justify-center rounded-[7px] opacity-0 transition-colors hover:bg-selected focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <WorkspaceIcon name="close" className="size-3.5" />
        </button>
      ) : null}
    </div>
  )
}

function TabGlyph({ jumpHint, indicator, Icon }: {
  jumpHint: string | null
  indicator: ChatStatusIndicator | null
  Icon: React.ComponentType<{ className?: string }>
}) {
  if (jumpHint) {
    return (
      <Kbd
        aria-hidden
        data-tab-jump-hint={jumpHint}
        className="h-4 min-w-4 shrink-0 rounded-[5px] border-border bg-background px-0.5 text-xs text-foreground"
      >
        {jumpHint}
      </Kbd>
    )
  }
  if (indicator) {
    return (
      <span
        aria-hidden
        data-tab-status={indicator.tone}
        className="flex size-3.5 shrink-0 items-center justify-center"
      >
        {indicator.liveStatus
          ? <SessionStatusGlyph status={indicator.liveStatus} className="size-3.5" />
          : <span className={cn("h-2 w-2 rounded-full", chatDotBgClass(indicator.tone))} />}
      </span>
    )
  }
  return <Icon className="size-4 shrink-0" />
}

interface StripActionProps {
  label: string
  icon: React.ComponentType<{ className?: string }>
  onClick: () => void
  disabled?: boolean
  disabledReason?: string
}

function StripAction({ label, icon: Icon, onClick, disabled, disabledReason }: StripActionProps) {
  const handleClick = useCallback(() => {
    if (!disabled) onClick()
  }, [disabled, onClick])

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-disabled={disabled}
          onClick={handleClick}
          className={cn(
            "flex size-6 items-center justify-center rounded-[7px] text-header-text transition-colors focus-visible:outline-2 focus-visible:outline-brand",
            disabled ? "cursor-default opacity-40" : "hover:bg-hover hover:text-foreground",
          )}
        >
          <Icon className="size-4" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {disabled && disabledReason ? disabledReason : label}
      </TooltipContent>
    </Tooltip>
  )
}
