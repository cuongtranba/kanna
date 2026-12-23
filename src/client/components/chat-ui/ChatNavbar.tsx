import { useRef, type RefObject } from "react"
import { BellOff, BellRing, GitBranch, Link2, MoreHorizontal, PanelRight, Terminal } from "lucide-react"
import { ShareButton } from "#client/components/share/ShareButton.tsx"
import { SharePopover } from "#client/components/share/SharePopover.tsx"
import type { ShareSummary } from "#shared/session-share/types.ts"
import type { EditorOpenSettings, OpenExternalAction } from "#shared/protocol.ts"
import type { AgentProvider, ChatStateTimings, KannaStatus, ResolvedStackBinding, SidebarData } from "#shared/types.ts"
import { PeerWorktreeStrip } from "#client/components/chat-ui/PeerWorktreeStrip.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { HotkeyTooltip, HotkeyTooltipContent, HotkeyTooltipTrigger, Tooltip, TooltipContent, TooltipTrigger } from "#client/components/ui/tooltip.tsx"
import { cn } from "#client/lib/utils.ts"
import { formatCompactDuration, formatLiveDuration } from "#client/lib/formatDuration.ts"
import { statusLabel, statusTone, statusToneClass } from "#client/lib/statusLabel.ts"
import { StateMark } from "#client/components/ui/state-mark.tsx"
import { Reduction } from "#client/components/ui/reduction.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { HOME_PATH, projectPath, stackPath } from "#client/lib/paneTree/index.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { sessionIndexOf, type SessionOwner } from "#client/lib/sessionIndex.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { selectRoomyViewport, useViewportStore } from "#client/stores/viewportStore.ts"
import { WorkspaceHeader, WorkspaceNavigation, type WorkspaceCrumb, type WorkspaceNavigate } from "#client/components/workspace/WorkspaceHeader.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"

import { branchLabel as computeBranchLabel } from "#client/lib/branchLabel.ts"
import { openContextMenuFromButton } from "#client/lib/openContextMenuFromButton.ts"
import { OpenExternalSelect } from "#client/components/open-external-menu.tsx"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "#client/components/ui/context-menu.tsx"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import { useFollowedSessionsStore, selectIsFollowing } from "#client/stores/followedSessionsStore.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

const EMPTY_DURATIONS: readonly number[] = []

const NAV_ICON_BUTTON_CLASS = "size-8 shrink-0 text-header-text"

const NAV_PRESSED_CLASS = "bg-hover text-foreground"

function SilentIcon({ pending, silent }: { pending: boolean; silent: boolean }) {
  if (pending) return <Spinner className="size-4.5" />
  if (silent) return <BellOff strokeWidth={1.7} className="size-4.5" />
  return <BellRing strokeWidth={1.7} className="size-4.5" />
}

function RightSidebarIcon({ pending, visible }: { pending: boolean; visible: boolean }) {
  if (pending) return <Spinner className="size-4" />
  if (visible) return <PanelRight strokeWidth={1.7} className="size-[18px] shrink-0" />
  return <GitBranch strokeWidth={1.7} className="size-[18px] shrink-0" />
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

interface FoldedInspector {
  readonly label: string
  readonly visible: boolean
  readonly pending: boolean
  readonly onToggle: () => void
}

function NavbarOverflowMenu({
  showOnDesktop,
  onToggleEmbeddedTerminal,
  silent,
  onToggleSilent,
  onNewChat,
  newChatPending,
  dom,
  buttonRef,
  onShare,
  inspector,
}: {
  showOnDesktop: boolean
  onToggleEmbeddedTerminal?: () => void
  silent: boolean
  onToggleSilent?: () => void
  onNewChat: () => void
  newChatPending: boolean
  dom: DomPort
  buttonRef: RefObject<HTMLButtonElement | null>
  onShare?: () => void
  inspector?: FoldedInspector
}) {
  const silenceLabel = silent ? "Unsilence notifications" : "Silence notifications"
  const shareChosen = useRef(false)

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <Button
          ref={buttonRef}
          variant="ghost"
          size="none"
          onClick={(e) => openContextMenuFromButton(e, dom)}
          aria-label="More actions"
          className={cn(NAV_ICON_BUTTON_CLASS, showOnDesktop ? "flex" : "flex rail:@2xl:hidden @3xl:hidden")}
        >
          <MoreHorizontal strokeWidth={1.7} className="size-[18px]" />
        </Button>
      </ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(event) => {
          if (!shareChosen.current || !onShare) return
          shareChosen.current = false
          event.preventDefault()
          onShare()
        }}
      >
        <ContextMenuItem disabled={newChatPending} aria-busy={newChatPending || undefined} onSelect={onNewChat}>
          {newChatPending ? <Spinner className="size-3.5" /> : <WorkspaceIcon name="plus" className="size-3.5" />}
          <span className="text-xs font-medium">New chat</span>
        </ContextMenuItem>
        {onShare ? (
          <ContextMenuItem onSelect={() => { shareChosen.current = true }}>
            <Link2 strokeWidth={2} className="size-3.5" />
            <span className="text-xs font-medium">Public link</span>
          </ContextMenuItem>
        ) : null}
        {inspector ? (
          <ContextMenuItem
            disabled={inspector.pending}
            aria-busy={inspector.pending || undefined}
            onSelect={inspector.onToggle}
          >
            {inspector.pending ? <Spinner className="size-3.5" /> : <RightSidebarIcon pending={false} visible={inspector.visible} />}
            <span className="min-w-0 truncate text-xs font-medium">{inspector.label}</span>
          </ContextMenuItem>
        ) : null}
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
            {silent ? <BellOff strokeWidth={2} className="h-3.5 w-3.5" /> : <BellRing strokeWidth={2} className="h-3.5 w-3.5" />}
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
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border border-input px-2 py-[3px] text-xs text-muted-foreground @max-xl:border-transparent @max-xl:px-0">
          <span aria-hidden className="inline-block size-1.5 rounded-full bg-warning" />
          <span className="sr-only text-warning-text rail:@2xl:not-sr-only">following</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        Live view of an external Claude session. Sending a message takes over and stops following.
      </TooltipContent>
    </Tooltip>
  )
}

function chatPlaceCrumb(owner: SessionOwner | null, localPath: string | undefined, navigate: WorkspaceNavigate): WorkspaceCrumb | null {
  if (owner?.kind === "stack") return { label: owner.label, icon: "layers", onSelect: () => navigate(stackPath(owner.stackId)) }
  if (owner) return { label: owner.label, icon: "folder", onSelect: () => navigate(projectPath(owner.projectId)) }
  if (localPath) return { label: fileNameOfPath(localPath), icon: "folder" }
  return null
}

function chatCrumbs(owner: SessionOwner | null, localPath: string | undefined, navigate: WorkspaceNavigate): WorkspaceCrumb[] {
  const home: WorkspaceCrumb = { label: "Home", icon: "home", onSelect: () => navigate(HOME_PATH) }
  const place = chatPlaceCrumb(owner, localPath, navigate)
  return place ? [home, place] : [home]
}

function selectChatOwner(chatId: string | undefined) {
  return (state: { sidebarData: SidebarData }): SessionOwner | null =>
    chatId ? sessionIndexOf(state.sidebarData).byId.get(chatId)?.owner ?? null : null
}

function SessionStatus({ timings, status, turnDurationsMs }: {
  timings: ChatStateTimings
  status: KannaStatus
  turnDurationsMs?: readonly number[]
}) {
  return (
    <div data-session-status className="flex items-center select-none">
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex min-w-0 cursor-default items-center gap-2">
            <span className="flex shrink-0 items-center gap-1.5">
              <StateMark tone={statusTone(status)} className={cn(statusToneClass(statusTone(status)), "@max-xl:hidden")} />
              <span className="shrink-0 whitespace-nowrap text-13 text-status-text @max-xl:text-xs">{statusLabel(status)}</span>
            </span>
            <span className="hidden h-5 min-w-0 flex-wrap items-center gap-x-2 overflow-hidden @md:flex">
              <span className="flex h-5 shrink-0 items-center text-xs font-mono tabular-nums text-header-text">
                {formatLiveDuration(timings.derivedAtMs - timings.stateEnteredAt)}
              </span>
              <span className="flex h-5 shrink-0 items-center">
                <SessionSigil durationsMs={turnDurationsMs} status={status} />
              </span>
              {sessionTotalAddsTime(timings) ? (
                <span className="flex h-5 shrink-0 items-center gap-2">
                  <span className="h-3 w-px bg-border" aria-hidden />
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {formatCompactDuration(timings.derivedAtMs - timings.activeSessionStartedAt)}
                  </span>
                </span>
              ) : null}
              {timings.lastTurnDurationMs != null ? (
                <span className="flex h-5 shrink-0 items-center gap-2">
                  <span className="h-3 w-px bg-border" aria-hidden />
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
  )
}

interface Props {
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
  shareShares?: readonly ShareSummary[] | null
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
  const owner = useKannaStateStore(selectChatOwner(currentChatId))
  const roomy = useViewportStore(selectRoomyViewport)
  const silenceInOverflow = Boolean(localPath && (onToggleEmbeddedTerminal || onToggleRightSidebar))
  const overflowButtonRef = useRef<HTMLButtonElement>(null)
  const inspectorLabel = branchLabel ? `Inspector, ${branchLabel}` : "Inspector"
  const sharing = currentChatId && onShareMint && onShareRevoke ? { chatId: currentChatId, onMint: onShareMint, onRevoke: onShareRevoke } : null

  const controls = (
    <>
      {timings && status ? <SessionStatus timings={timings} status={status} turnDurationsMs={turnDurationsMs} /> : null}

      <FollowingPill chatId={currentChatId} />

      <div className="flex items-center gap-0.5">
        {onToggleSilent != null ? (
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
                  NAV_ICON_BUTTON_CLASS,
                  silenceInOverflow ? "hidden rail:@2xl:flex @3xl:flex" : "flex",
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
        ) : null}

        {localPath && onOpenExternal ? (
          <div className="hidden shrink-0 @2xl:block">
            <OpenExternalSelect
              onOpenExternal={onOpenExternal}
              pending={openExternalPending}
            />
          </div>
        ) : null}

        {localPath && (onToggleEmbeddedTerminal || onToggleRightSidebar) ? (
          <>
            <NavbarOverflowMenu
              showOnDesktop={rightSidebarVisible}
              onToggleEmbeddedTerminal={onToggleEmbeddedTerminal}
              silent={silent ?? false}
              onToggleSilent={onToggleSilent}
              onNewChat={onNewChat}
              newChatPending={newChatPending}
              dom={dom}
              buttonRef={overflowButtonRef}
              onShare={roomy && sharing ? () => setSharePopoverOpen(true) : undefined}
              inspector={roomy && onToggleRightSidebar ? { label: inspectorLabel, visible: rightSidebarVisible, pending: rightSidebarPending, onToggle: onToggleRightSidebar } : undefined}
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
                      NAV_ICON_BUTTON_CLASS,
                      rightSidebarVisible ? "hidden" : "hidden rail:@2xl:flex @3xl:flex",
                      embeddedTerminalVisible && NAV_PRESSED_CLASS
                    )}
                  >
                    <Terminal strokeWidth={1.7} className="size-[18px]" />
                  </Button>
                </HotkeyTooltipTrigger>
                <HotkeyTooltipContent side="bottom" shortcut={terminalShortcut} />
              </HotkeyTooltip>
            ) : null}
            {sharing && roomy ? (
              <SharePopover
                chatId={sharing.chatId}
                shares={shareShares ?? null}
                open={sharePopoverOpen}
                onOpenChange={setSharePopoverOpen}
                anchor={overflowButtonRef}
                onMint={sharing.onMint}
                onRevoke={sharing.onRevoke}
              />
            ) : null}
            {sharing && !roomy ? (
              <SharePopover
                chatId={sharing.chatId}
                shares={shareShares ?? null}
                open={sharePopoverOpen}
                onOpenChange={setSharePopoverOpen}
                trigger={<ShareButton className={NAV_ICON_BUTTON_CLASS} />}
                onMint={sharing.onMint}
                onRevoke={sharing.onRevoke}
              />
            ) : null}
            {onToggleRightSidebar && !roomy ? (
              <HotkeyTooltip>
                <HotkeyTooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="none"
                    onClick={onToggleRightSidebar}
                    disabled={rightSidebarPending}
                    aria-label={inspectorLabel}
                    aria-pressed={rightSidebarVisible}
                    aria-busy={rightSidebarPending || undefined}
                    className={cn(
                      "h-8 min-w-0 gap-1.5 px-[7px] text-header-text",
                      rightSidebarVisible && NAV_PRESSED_CLASS
                    )}
                  >
                    <RightSidebarIcon pending={rightSidebarPending} visible={rightSidebarVisible} />
                    {branchLabel && !rightSidebarVisible ? <span className="hidden min-w-0 max-w-[280px] break-all text-left font-mono text-13 whitespace-normal @2xl:line-clamp-1">{branchLabel}</span> : null}
                  </Button>
                </HotkeyTooltipTrigger>
                <HotkeyTooltipContent side="bottom" shortcut={rightSidebarShortcut} />
              </HotkeyTooltip>
            ) : null}
          </>
        ) : null}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="none"
              onClick={onNewChat}
              pending={newChatPending}
              aria-label="New chat"
              className={cn(NAV_ICON_BUTTON_CLASS, silenceInOverflow ? "hidden rail:@2xl:flex @3xl:flex" : "flex")}
            >
              {newChatPending ? null : <WorkspaceIcon name="plus" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">New chat</TooltipContent>
        </Tooltip>
      </div>
    </>
  )

  return (
    <div data-chat-navbar className="@container absolute inset-x-0 top-0 z-10 bg-background">
      <WorkspaceNavigation>
        {(navigate) => <WorkspaceHeader crumbs={chatCrumbs(owner, localPath, navigate)} trailing={controls} />}
      </WorkspaceNavigation>
      {resolvedBindings && resolvedBindings.length > 1 && (
        <PeerWorktreeStrip
          bindings={resolvedBindings}
          provider={provider ?? null}
          onOpenPath={onOpenPath}
        />
      )}
    </div>
  )
}
