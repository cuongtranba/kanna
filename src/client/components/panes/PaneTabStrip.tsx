import { useDraggable } from "@dnd-kit/core"
import { SessionMark } from "#client/components/ui/session-mark.tsx"
import { Columns2, Rows2, X } from "lucide-react"
import { useCallback, useEffect, useRef } from "react"
import { activeTabIdOf, type PaneLeaf, type SplitPosition } from "#client/lib/paneTree/index.ts"
import {
  chatDotBgClass,
  type ChatStatusIndicator,
  type SessionStateBadge,
} from "#client/lib/chatStatusIndicator.ts"
import { cn } from "#client/lib/utils.ts"
import { isMobileViewport } from "#client/lib/viewport.ts"
import { DEFAULT_TAB_MIN_WIDTH } from "#shared/pane-tab-width.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { Tooltip, TooltipContent, TooltipTrigger } from "#client/components/ui/tooltip.tsx"
import { Kbd } from "#client/components/ui/kbd.tsx"
import { tabJumpHint } from "#client/lib/tabSwitcher.ts"
import { useTabSwitcherStore } from "#client/stores/tabSwitcherStore.ts"
import { SHELL_TOP_BAND_CLASS } from "#client/lib/shellChrome.ts"
import { computeTabStripLayout, PHONE_MIN_TAB_WIDTH } from "#client/components/panes/tabStripLayout.ts"
import { describeTab, type TabPresentationContext } from "#client/components/panes/tabPresentation.ts"


export interface PaneTabStripProps {
  pane: PaneLeaf
  isPaneFocused: boolean
  width: number
  presentation: TabPresentationContext
  onSelectTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onSplit: (position: SplitPosition) => void
}

const ACTIONS_WIDTH = 52

const SPLIT_NEEDS_TWO_TABS = "Open another tab to split — a pane cannot be left empty"

const MIDDLE_MOUSE_BUTTON = 1

export function PaneTabStrip({
  pane,
  isPaneFocused,
  width,
  presentation,
  onSelectTab,
  onCloseTab,
  onSplit,
}: PaneTabStripProps) {
  const viewportWidth = useViewportStore((state) => state.width)
  const isPhone = isMobileViewport(viewportWidth)
  const tabMinWidth = useAppSettingsStore(
    (state) => state.settings?.panes.tabMinWidth ?? DEFAULT_TAB_MIN_WIDTH,
  )
  const jumpHintsVisible = useTabSwitcherStore((state) => state.jumpHintsVisible)
  const showJumpHints = jumpHintsVisible && isPaneFocused && !isPhone
  const canSplit = !isPhone
  const hasTabToKeep = pane.tabs.length > 1

  const layout = computeTabStripLayout({
    availableWidth: width,
    tabCount: pane.tabs.length,
    actionsWidth: canSplit ? ACTIONS_WIDTH : 0,
    minTabWidth: isPhone ? PHONE_MIN_TAB_WIDTH : tabMinWidth,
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
      data-pane-tab-strip
      className={cn(
        "flex shrink-0 items-stretch border-b border-border bg-background",
        SHELL_TOP_BAND_CLASS,
      )}
    >
      <div
        ref={scrollerRef}
        data-swipe-scroll-x={layout.scrolls ? "true" : undefined}
        className={cn(
          "flex min-w-0 flex-1 items-stretch",
          layout.scrolls &&
            "overflow-x-auto overscroll-x-contain touch-pan-x motion-safe:scroll-smooth",
        )}
        style={{ WebkitOverflowScrolling: "touch" }}
      >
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
              isPhone={isPhone}
              width={layout.tabWidth}
              onSelect={onSelectTab}
              onClose={onCloseTab}
            />
          )
        })}
      </div>

      {canSplit ? (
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
      ) : null}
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
  isPhone: boolean
  width: number
  onSelect: (tabId: string) => void
  onClose: (tabId: string) => void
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
  isPhone,
  width,
  onSelect,
  onClose,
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

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: tabId,
    disabled: isPhone,
  })

  const tab = (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="tab"
      aria-selected={isActive}
      data-tab-id={tabId}
      data-tab-active={isActive ? "true" : "false"}
      onClick={handleSelect}
      onAuxClick={handleAuxClick}
      onMouseDown={handleMouseDown}
      className={cn(
        "group relative flex shrink-0 cursor-pointer items-center gap-1.5 border-r border-border px-3",
        isActive ? "bg-background text-foreground" : "text-muted-foreground hover:bg-muted/40",
        isPhone ? "touch-pan-x" : "touch-none",
        isDragging && "opacity-50",
      )}
      style={{ width }}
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

      {closable ? (
        <button
          type="button"
          aria-label={`Close ${label}`}
          onClick={handleClose}
          className="ml-auto flex size-8 max-md:size-11 shrink-0 items-center justify-center rounded-sm opacity-0 hover:bg-muted focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <X className="size-3" />
        </button>
      ) : null}
    </div>
  )

  const statusLines: string[] = []
  if (indicator) statusLines.push(indicator.label)
  if (sessionBadge) statusLines.push(sessionBadge.title)
  if (showLabel && statusLines.length === 0) return tab
  return (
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
