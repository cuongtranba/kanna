import { Bell, BellOff, Flower, GitBranch, MoreHorizontal, PanelLeft, PanelRight, SquarePen, Terminal } from "lucide-react"
import { ShareButton } from "../share/ShareButton"
import { SharePopover } from "../share/SharePopover"
import type { ShareSummary } from "../../../shared/session-share/types"
import type { EditorOpenSettings, OpenExternalAction } from "../../../shared/protocol"
import type { AgentProvider, ChatStateTimings, KannaStatus, ResolvedStackBinding } from "../../../shared/types"
import { PeerWorktreeStrip } from "./PeerWorktreeStrip"
import { Button } from "../ui/button"
import { CardHeader } from "../ui/card"
import { HotkeyTooltip, HotkeyTooltipContent, HotkeyTooltipTrigger, Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip"
import { cn } from "../../lib/utils"
import { formatCompactDuration, formatLiveDuration } from "../../lib/formatDuration"
import { statusLabel, statusTone, statusToneClass } from "../../lib/statusLabel"
import { StateMark } from "../ui/state-mark"
import { Reduction } from "../ui/reduction"
import { Spinner } from "../ui/spinner"

const EMPTY_DURATIONS: readonly number[] = []

function SilentIcon({ pending, silent }: { pending: boolean; silent: boolean }) {
  if (pending) return <Spinner className="size-4.5" />
  if (silent) return <BellOff strokeWidth={2} className="size-4.5" />
  return <Bell strokeWidth={2} className="size-4.5" />
}

function RightSidebarIcon({ pending, visible }: { pending: boolean; visible: boolean }) {
  if (pending) return <Spinner className="size-4" />
  if (visible) return <PanelRight strokeWidth={2.25} className="h-4" />
  return <GitBranch strokeWidth={2.25} className="h-4" />
}

function SessionSigil({
  durationsMs,
  status,
}: {
  durationsMs?: readonly number[]
  status?: KannaStatus
}) {
  const completed = durationsMs ?? EMPTY_DURATIONS
  const live = status === "running"
  if (completed.length === 0 && !live) return null
  const shown = completed.length + (live ? 1 : 0)
  return (
    <Reduction
      durationsMs={completed}
      live={live}
      label={`Session shape: ${String(shown)} ${shown === 1 ? "turn" : "turns"}${live ? ", running" : ""}`}
    />
  )
}

import { branchLabel as computeBranchLabel } from "../../lib/branchLabel"
import { openContextMenuFromButton } from "../../lib/openContextMenuFromButton"
import { OpenExternalSelect } from "../open-external-menu"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "../ui/context-menu"
import { ChatTabScopedStore } from "../../stores/chatTabScopedStore"
import { useFollowedSessionsStore, selectIsFollowing } from "../../stores/followedSessionsStore"
import type { DomPort } from "../../ports/domPort"
import { domAdapter } from "../../adapters/dom.adapter"

function NavbarOverflowMenu({
  showOnDesktop,
  onToggleEmbeddedTerminal,
  silent,
  onToggleSilent,
  dom,
}: {
  showOnDesktop: boolean
  onToggleEmbeddedTerminal?: () => void
  silent: boolean
  onToggleSilent?: () => void
  dom: DomPort
}) {
  if (!onToggleEmbeddedTerminal && !onToggleSilent) return null
  const silenceLabel = silent ? "Unsilence notifications" : "Silence notifications"

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <Button
          variant="ghost"
          size="none"
          onClick={(e) => openContextMenuFromButton(e, dom)}
          aria-label="More actions"
          className={cn(
            "border border-border/0 hover:!border-border/0 px-1.5 h-9 hover:!bg-transparent",
            showOnDesktop ? "flex" : "flex @2xl:hidden"
          )}
        >
          <MoreHorizontal strokeWidth={2} className="h-4.5" />
        </Button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {onToggleEmbeddedTerminal ? (
          <ContextMenuItem
            onSelect={(event) => {
              event.preventDefault()
              onToggleEmbeddedTerminal()
            }}
          >
            <Terminal strokeWidth={2} className="h-3.5 w-3.5" />
            <span className="text-xs font-medium">Toggle Terminal</span>
          </ContextMenuItem>
        ) : null}
        {onToggleSilent ? (
          <ContextMenuItem onSelect={onToggleSilent}>
            {silent ? <BellOff strokeWidth={2} className="h-3.5 w-3.5" /> : <Bell strokeWidth={2} className="h-3.5 w-3.5" />}
            <span className="text-xs font-medium">{silenceLabel}</span>
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  )
}

function FollowingPill({ chatId }: { chatId?: string }) {
  const isFollowing = useFollowedSessionsStore(selectIsFollowing(chatId))
  if (!isFollowing) return null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-full text-xs font-mono tracking-wide flex-shrink-0"
          style={{ background: "color-mix(in oklch, var(--muted) 60%, transparent)" }}
        >
          <span aria-hidden className="inline-block w-[6px] h-[6px] rounded-full" style={{ backgroundColor: "var(--warning)" }} />
          <span className="sr-only @2xl:not-sr-only" style={{ color: "var(--warning)" }}>following</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        Live view of an external Claude session. Sending a message takes over and stops following.
      </TooltipContent>
    </Tooltip>
  )
}

interface Props {
  sidebarCollapsed: boolean
  onExpandSidebar: () => void
  onNewChat: () => void
  newChatPending?: boolean
  localPath?: string
  embeddedTerminalVisible?: boolean
  onToggleEmbeddedTerminal?: () => void
  rightSidebarVisible?: boolean
  onToggleRightSidebar?: () => void
  rightSidebarPending?: boolean
  onOpenExternal?: (action: OpenExternalAction, editor?: EditorOpenSettings) => void
  openExternalPending?: boolean
  terminalShortcut?: string[]
  rightSidebarShortcut?: string[]
  branchName?: string
  homeDir?: string
  hasGitRepo?: boolean
  gitStatus?: "unknown" | "ready" | "no_repo"
  timings?: ChatStateTimings
  status?: KannaStatus
  resolvedBindings?: ResolvedStackBinding[]
  provider?: AgentProvider | null
  onOpenPath?: (path: string) => void
  currentChatId?: string
  shareShares?: readonly ShareSummary[]
  onShareMint?: (chatId: string) => Promise<void>
  onShareRevoke?: (tokenId: string) => Promise<void>
  silent?: boolean
  silentPending?: boolean
  onToggleSilent?: () => void
  dom?: DomPort
  turnDurationsMs?: readonly number[]
}

const SESSION_TOTAL_MIN_LEAD_MS = 1_000

function sessionTotalAddsTime(timings: ChatStateTimings): boolean {
  return timings.stateEnteredAt - timings.activeSessionStartedAt >= SESSION_TOTAL_MIN_LEAD_MS
}

export function ChatNavbar({
  turnDurationsMs,
  sidebarCollapsed,
  onExpandSidebar,
  onNewChat,
  newChatPending = false,
  localPath,
  embeddedTerminalVisible = false,
  onToggleEmbeddedTerminal,
  rightSidebarVisible = false,
  onToggleRightSidebar,
  rightSidebarPending = false,
  onOpenExternal,
  openExternalPending = false,
  terminalShortcut,
  rightSidebarShortcut,
  branchName,
  homeDir,
  hasGitRepo = true,
  gitStatus = "unknown",
  timings,
  status,
  resolvedBindings,
  provider,
  onOpenPath = () => undefined,
  currentChatId,
  shareShares,
  onShareMint,
  onShareRevoke,
  silent,
  silentPending = false,
  onToggleSilent,
  dom: domProp,
}: Props) {
  const dom = domProp ?? domAdapter
  const branchLabel = computeBranchLabel({ hasGitRepo, gitStatus, localPath, branchName, homeDir })
  const sharePopoverOpen = ChatTabScopedStore.useScopedStore((s) => s.sharePopoverOpen)
  const setSharePopoverOpen = ChatTabScopedStore.useScopedStore((s) => s.setSharePopoverOpen)
  const silenceInOverflow = Boolean(localPath && (onToggleEmbeddedTerminal || onToggleRightSidebar))

  return (
    <CardHeader
      data-chat-navbar
      className={cn(
        "@container absolute top-0 left-0 right-0 z-10 pt-2 md:pt-3 px-3 border-border/0 md:pb-0 flex items-center justify-center",
        "bg-background"
      )}
    >
      <div className="relative flex items-center gap-2 w-full">
        <div className={`flex items-center gap-1 flex-shrink-0 border border-border/0 rounded-2xl ${sidebarCollapsed ? 'px-1.5  border-border' : ''} p-1`}>
          {sidebarCollapsed && (
            <>
              <div className="flex items-center justify-center w-[36px] h-[36px]">
                <Flower className="h-4 w-4 sm:h-5 sm:w-5 text-logo ml-1 hidden md:block" />
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="hidden md:flex"
                onClick={onExpandSidebar}
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <PanelLeft className="size-4.5" />
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="hover:!border-border/0 hover:!bg-transparent"
            onClick={onNewChat}
            pending={newChatPending}
            title="Compose"
            aria-label="New chat"
          >
            <SquarePen className="size-4.5" />
          </Button>
        </div>

        {timings && status ? (
          <div className="flex-1 min-w-min flex items-center justify-start md:justify-center overflow-hidden select-none">
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-2 cursor-default min-w-0">
                  <span className="flex shrink-0 items-center gap-1">
                    <StateMark tone={statusTone(status)} className={statusToneClass(statusTone(status))} />
                    <span className="shrink-0 whitespace-nowrap text-xs font-medium text-foreground">{statusLabel(status)}</span>
                  </span>
                  <span className="flex h-5 min-w-0 flex-wrap items-center gap-x-2 overflow-hidden">
                    <span className="flex h-5 shrink-0 items-center text-xs font-mono tabular-nums text-foreground/80">
                      {formatLiveDuration(timings.derivedAtMs - timings.stateEnteredAt)}
                    </span>
                    <span className="flex h-5 shrink-0 items-center">
                      <SessionSigil durationsMs={turnDurationsMs} status={status} />
                    </span>
                    {sessionTotalAddsTime(timings) ? (
                      <span className="flex h-5 shrink-0 items-center gap-2">
                        <span className="h-3 w-px bg-border/60" aria-hidden />
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {formatCompactDuration(timings.derivedAtMs - timings.activeSessionStartedAt)}
                        </span>
                      </span>
                    ) : null}
                    {timings.lastTurnDurationMs != null ? (
                      <span className="flex h-5 shrink-0 items-center gap-2">
                        <span className="h-3 w-px bg-border/60" aria-hidden />
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {formatCompactDuration(timings.lastTurnDurationMs)}
                        </span>
                      </span>
                    ) : null}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-left">
                <div className="space-y-0.5 text-xs">
                  <div>Chat created {formatCompactDuration(timings.derivedAtMs - timings.chatCreatedAt)} ago</div>
                  <div>Idle {formatCompactDuration(timings.cumulativeMs.idle)}</div>
                  <div>Running {formatCompactDuration(timings.cumulativeMs.running)}</div>
                  <div>Waiting {formatCompactDuration(timings.cumulativeMs.waiting_for_user)}</div>
                </div>
              </TooltipContent>
            </Tooltip>
          </div>
        ) : (
          <div className="flex-1 min-w-0" />
        )}

        <FollowingPill chatId={currentChatId} />

        {onToggleSilent != null ? (
          <div className={cn("items-center flex-shrink-0 border border-border rounded-2xl", silenceInOverflow ? "hidden @2xl:flex" : "flex")}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="none"
                  onClick={onToggleSilent}
                  disabled={silentPending}
                  aria-busy={silentPending || undefined}
                  aria-pressed={silent ?? false}
                  aria-label={silent ? "Unsilence notifications" : "Silence notifications"}
                  className={cn(
                    "border border-border/0 hover:!border-border/0 px-1.5 h-9 hover:!bg-transparent",
                    silent && "text-muted-foreground"
                  )}
                >
                  <SilentIcon pending={silentPending} silent={silent ?? false} />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {silent ? "Unsilence notifications" : "Silence notifications"}
              </TooltipContent>
            </Tooltip>
          </div>
        ) : null}

        {localPath && (onOpenExternal || onToggleEmbeddedTerminal || onToggleRightSidebar) ? (
          <div className="flex min-w-0 items-center gap-2">
            {onOpenExternal ? (
              <div className="hidden py-0.5 @2xl:block border border-border rounded-2xl">
                <OpenExternalSelect
                  onOpenExternal={onOpenExternal}
                  pending={openExternalPending}
                />
              </div>
            ) : null}
            {(onToggleEmbeddedTerminal || onToggleRightSidebar) ? (
              <div className="flex min-w-0 items-center border border-border rounded-2xl px-2 py-0.5">
                <NavbarOverflowMenu
                  showOnDesktop={rightSidebarVisible}
                  onToggleEmbeddedTerminal={onToggleEmbeddedTerminal}
                  silent={silent ?? false}
                  onToggleSilent={onToggleSilent}
                  dom={dom}
                />
                {onToggleEmbeddedTerminal ? (
                <HotkeyTooltip>
                  <HotkeyTooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="none"
                      onClick={onToggleEmbeddedTerminal}
                      aria-label="Toggle terminal"
                      aria-pressed={embeddedTerminalVisible}
                      className={cn(
                        rightSidebarVisible ? "hidden" : "hidden @2xl:flex",
                        "border border-border/0 hover:!border-border/0 px-1.5 h-9 hover:!bg-transparent",
                        embeddedTerminalVisible && "text-foreground"
                      )}
                    >
                      <Terminal strokeWidth={2} className="h-4.5" />
                    </Button>
                  </HotkeyTooltipTrigger>
                  <HotkeyTooltipContent side="bottom" shortcut={terminalShortcut} />
                </HotkeyTooltip>
              ) : null}
                {currentChatId && onShareMint && onShareRevoke ? (
                  <SharePopover
                    chatId={currentChatId}
                    shares={shareShares ?? []}
                    open={sharePopoverOpen}
                    onOpenChange={setSharePopoverOpen}
                    trigger={<ShareButton />}
                    onMint={onShareMint}
                    onRevoke={onShareRevoke}
                  />
                ) : null}
                {onToggleRightSidebar ? (
                  <HotkeyTooltip>
                    <HotkeyTooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        onClick={onToggleRightSidebar}
                        disabled={rightSidebarPending}
                        aria-label={branchLabel ? `Inspector, ${branchLabel}` : "Inspector"}
                        aria-pressed={rightSidebarVisible}
                        aria-busy={rightSidebarPending || undefined}
                        className={cn(
                          "border flex min-w-0 flex-row items-center gap-1.5 h-9 border-border/0 pl-1.5 pr-2 hover:!border-border/0 hover:!bg-transparent",
                          rightSidebarVisible && "text-foreground"
                        )}
                      >
                        <RightSidebarIcon pending={rightSidebarPending} visible={rightSidebarVisible} />
                        {branchLabel && !rightSidebarVisible ? <div className="text-13 font-mono min-w-0 max-w-[280px] truncate hidden @2xl:block">{branchLabel}</div> : null}
                      </Button>
                    </HotkeyTooltipTrigger>
                    <HotkeyTooltipContent side="bottom" shortcut={rightSidebarShortcut} />
                  </HotkeyTooltip>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {resolvedBindings && resolvedBindings.length > 1 && (
        <PeerWorktreeStrip
          bindings={resolvedBindings}
          provider={provider ?? null}
          onOpenPath={onOpenPath}
        />
      )}
    </CardHeader>
  )
}
