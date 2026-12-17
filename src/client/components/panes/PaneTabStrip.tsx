import { useDroppable } from "@dnd-kit/core"
import { horizontalListSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable"
import { SessionMark } from "../ui/session-mark"
import { ChevronsUpDown, Columns2, Menu, Rows2, X } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef } from "react"
import { activeTabIdOf, type PaneLeaf, type SplitPosition } from "../../lib/paneTree"
import {
  chatDotBgClass,
  type ChatStatusIndicator,
  type SessionStateBadge,
} from "../../lib/chatStatusIndicator"
import { cn } from "../../lib/utils"
import { isMobileViewport } from "../../lib/viewport"
import { DEFAULT_TAB_MIN_WIDTH } from "../../../shared/pane-tab-width"
import { useAppSettingsStore } from "../../stores/appSettingsStore"
import { useViewportStore } from "../../stores/viewportStore"
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip"
import { Kbd } from "../ui/kbd"
import { tabJumpHint } from "../../lib/tabSwitcher"
import { useTabSwitcherStore } from "../../stores/tabSwitcherStore"
import { SHELL_TOP_BAND_CLASS } from "../../lib/shellChrome"
import { computeTabStripLayout } from "./tabStripLayout"
import { stripDropId, tabDragId } from "./paneDndIds"
import { describeTab, type TabPresentationContext } from "./tabPresentation"
import { Button } from "../ui/button"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "../ui/popover"
import { useKannaStateStore } from "../../stores/kannaStateStore"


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

const ACTIONS_WIDTH = 52

const SPLIT_NEEDS_TWO_TABS = "Open another tab to split — a pane cannot be left empty"

const MIDDLE_MOUSE_BUTTON = 1

export function PaneTabStrip(props: PaneTabStripProps) {
  const viewportWidth = useViewportStore((state) => state.width)
  if (isMobileViewport(viewportWidth)) return <PhoneTabHeader {...props} />
  return <DesktopTabStrip {...props} />
}

function PhoneTabHeader({ pane, presentation, onSelectTab, onCloseTab }: PaneTabStripProps) {
  const setSidebarOpen = useKannaStateStore((state) => state.setSidebarOpen)
  const activeTabId = activeTabIdOf(pane)
  const activeTab = pane.tabs.find((tab) => tab.tabId === activeTabId) ?? pane.tabs[0] ?? null
  const active = activeTab ? describeTab(activeTab.target, presentation) : null
  const ActiveIcon = active?.icon ?? null

  return (
    <div
      data-pane-tab-strip
      className={cn("flex shrink-0 items-center gap-1 border-b border-border bg-background px-1", SHELL_TOP_BAND_CLASS)}
    >
      <Button variant="ghost" size="icon-mobile" aria-label="Open sidebar" className="shrink-0" onClick={() => setSidebarOpen(true)}>
        <Menu aria-hidden className="size-5" />
      </Button>
      <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-foreground">
        {ActiveIcon ? <ActiveIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
        <span data-active-destination className="min-w-0 truncate">{active?.label ?? ""}</span>
        {active?.indicator ? <span className="sr-only">{active.indicator.label}</span> : null}
      </p>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Switch tab, ${pane.tabs.length} open`}
            className="flex h-11 shrink-0 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span aria-hidden className="tabular-nums">{pane.tabs.length}</span>
            <ChevronsUpDown aria-hidden className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[min(20rem,calc(100vw-1rem))] p-1">
          <nav aria-label="Open tabs">
            <ul data-phone-tab-list className="flex max-h-[60vh] flex-col overflow-y-auto">
              {pane.tabs.map((tab) => (
                <PhoneTabRow
                  key={tab.tabId}
                  tabId={tab.tabId}
                  isActive={tab.tabId === activeTabId}
                  view={describeTab(tab.target, presentation)}
                  onSelect={onSelectTab}
                  onClose={onCloseTab}
                />
              ))}
            </ul>
          </nav>
        </PopoverContent>
      </Popover>
    </div>
  )
}

function PhoneTabRow({ tabId, isActive, view, onSelect, onClose }: {
  tabId: string
  isActive: boolean
  view: ReturnType<typeof describeTab>
  onSelect: (tabId: string) => void
  onClose: (tabId: string) => void
}) {
  const Icon = view.icon
  return (
    <li className="flex min-w-0 items-center">
      <PopoverClose asChild>
        <button
          type="button"
          data-tab-id={tabId}
          aria-current={isActive ? "page" : undefined}
          onClick={() => onSelect(tabId)}
          className={cn(
            "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm",
            isActive ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60",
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
          className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
        >
          <X aria-hidden className="size-4" />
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

  return (
    <div
      ref={setStripRef}
      data-pane-tab-strip
      className={cn(
        "flex shrink-0 items-stretch border-b border-border bg-background",
        SHELL_TOP_BAND_CLASS,
      )}
    >
      <div
        ref={scrollerRef}
        role="tablist"
        aria-label="Open tabs"
        data-swipe-scroll-x={layout.scrolls ? "true" : undefined}
        className={cn(
          "flex min-w-0 flex-1 items-stretch",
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
              onShift={onShiftTab}
            />
          )
        })}
        </SortableContext>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 px-1">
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
      if (event.key !== "Delete" || !closable) return
      event.preventDefault()
      onClose(tabId)
    },
    [closable, onClose, onShift, tabId],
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
      className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch focus-visible:outline-none"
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

      {showLabel ? <span data-flip-title className="min-w-0 flex-1 truncate text-xs">{label}</span> : null}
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
        "group relative flex shrink-0 cursor-pointer items-center gap-1.5 border-r border-border px-3 has-[[role=tab]:focus-visible]:ring-2 has-[[role=tab]:focus-visible]:ring-ring has-[[role=tab]:focus-visible]:ring-inset",
        isActive ? "bg-background text-foreground" : "text-muted-foreground hover:bg-muted/40",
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
            "absolute inset-x-0 top-0 h-0.5",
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
          className="ml-auto flex size-8 max-md:size-11 shrink-0 items-center justify-center rounded-sm opacity-0 hover:bg-muted focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <X className="size-3" />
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
        className="h-4 min-w-4 shrink-0 rounded-sm border-border bg-background px-0.5 text-xs text-foreground"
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
        <span className={cn("h-2 w-2 rounded-full", chatDotBgClass(indicator.tone))} />
      </span>
    )
  }
  return <Icon className="size-3.5 shrink-0" />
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
            "flex size-[22px] items-center justify-center rounded-sm text-muted-icon",
            disabled ? "cursor-default opacity-40" : "hover:bg-muted hover:text-foreground",
          )}
        >
          <Icon className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {disabled && disabledReason ? disabledReason : label}
      </TooltipContent>
    </Tooltip>
  )
}
