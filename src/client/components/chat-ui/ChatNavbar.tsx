import { useCallback, useMemo, useRef, type MouseEvent as ReactMouseEvent, type RefObject } from "react"
import { Activity, BellOff, BellRing, GitBranch, Link2, MoreHorizontal, PanelRight, Terminal } from "lucide-react"
import { SharePopover } from "#client/components/share/SharePopover.tsx"
import type { ShareSummary } from "#shared/session-share/types.ts"
import type { EditorOpenSettings, OpenExternalAction } from "#shared/protocol.ts"
import type { AgentProvider, ChatStateTimings, KannaStatus, ResolvedProjectBinding, SidebarData } from "#shared/types.ts"
import { NavbarSessionStatus, SESSION_ACTIVITY_LABEL } from "#client/components/chat-ui/NavbarSessionStatus.tsx"
import { PeerWorktreeStrip } from "#client/components/chat-ui/PeerWorktreeStrip.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { HotkeyTooltip, HotkeyTooltipContent, HotkeyTooltipTrigger, Tooltip, TooltipContent, TooltipTrigger } from "#client/components/ui/tooltip.tsx"
import { cn } from "#client/lib/utils.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { HOME_PATH, projectPath } from "#client/lib/paneTree/index.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { sessionIndexOf, type SessionOwner } from "#client/lib/sessionIndex.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { WorkspaceHeader, WorkspaceNavigation, type WorkspaceCrumb, type WorkspaceNavigate } from "#client/components/workspace/WorkspaceHeader.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"

import { branchLabel as computeBranchLabel, checkoutLabel } from "#client/lib/branchLabel.ts"
import { openContextMenuFromButton } from "#client/lib/openContextMenuFromButton.ts"
import { selectRoomyViewport, useViewportStore } from "#client/stores/viewportStore.ts"
import { OpenExternalMenuItems, OpenExternalSelect } from "#client/components/open-external-menu.tsx"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "#client/components/ui/context-menu.tsx"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import { useFollowedSessionsStore, selectIsFollowing } from "#client/stores/followedSessionsStore.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

const NAV_ICON_BUTTON_CLASS = "size-8 shrink-0 text-header-text"

const NAV_PRESSED_CLASS = "bg-hover text-foreground"

const NAV_WIDE_ONLY_CLASS = "hidden @2xl:flex"

const NAV_FOLDED_ONLY_CLASS = "flex @2xl:hidden"

function silenceLabel(silent: boolean): string {
  return silent ? "Unsilence notifications" : "Silence notifications"
}

function SilentIcon({ pending, silent, className }: { pending: boolean; silent: boolean; className?: string }) {
  if (pending) return <Spinner className={className} />
  if (silent) return <BellOff strokeWidth={1.7} className={className} />
  return <BellRing strokeWidth={1.7} className={className} />
}

function InspectorIcon({ pending, className }: { pending: boolean; className?: string }) {
  if (pending) return <Spinner className={className} />
  return <PanelRight strokeWidth={1.7} className={cn("shrink-0", className)} />
}

interface MenuToggle {
  readonly label: string
  readonly pending: boolean
  readonly onToggle: () => void
}

interface NavbarMoreMenuProps {
  folded: boolean
  buttonRef: RefObject<HTMLButtonElement | null>
  dom: DomPort
  onNewChat: () => void
  newChatPending: boolean
  onOpenExternal?: (action: OpenExternalAction, editor?: EditorOpenSettings) => void
  onToggleEmbeddedTerminal?: () => void
  inspector?: MenuToggle
  onShare?: () => void
  silence?: MenuToggle & { readonly silent: boolean }
  onShowActivity?: () => void
}

function NavbarMoreMenu({
  folded,
  buttonRef,
  dom,
  onNewChat,
  newChatPending,
  onOpenExternal,
  onToggleEmbeddedTerminal,
  inspector,
  onShare,
  silence,
  onShowActivity,
}: NavbarMoreMenuProps) {
  const afterClose = useRef<(() => void) | null>(null)
  const openMenu = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    openContextMenuFromButton(event, dom)
  }, [dom])

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <Button
          ref={buttonRef}
          variant="ghost"
          size="none"
          onClick={openMenu}
          aria-label="More actions"
          className={cn(NAV_ICON_BUTTON_CLASS, folded ? NAV_FOLDED_ONLY_CLASS : NAV_WIDE_ONLY_CLASS)}
        >
          <MoreHorizontal strokeWidth={1.7} className="size-[18px]" />
        </Button>
      </ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(event) => {
          const next = afterClose.current
          if (!next) return
          afterClose.current = null
          event.preventDefault()
          next()
        }}
      >
        {folded ? (
          <>
            <ContextMenuItem disabled={newChatPending} aria-busy={newChatPending || undefined} onSelect={onNewChat}>
              {newChatPending ? <Spinner className="size-3.5" /> : <WorkspaceIcon name="plus" className="size-3.5" />}
              <span className="text-xs font-medium">New session</span>
            </ContextMenuItem>
            {onToggleEmbeddedTerminal ? (
              <ContextMenuItem onSelect={onToggleEmbeddedTerminal}>
                <Terminal strokeWidth={2} className="size-3.5" />
                <span className="text-xs font-medium">Toggle terminal</span>
              </ContextMenuItem>
            ) : null}
            {inspector ? (
              <ContextMenuItem disabled={inspector.pending} aria-busy={inspector.pending || undefined} onSelect={inspector.onToggle}>
                <InspectorIcon pending={inspector.pending} className="size-3.5" />
                <span className="min-w-0 truncate text-xs font-medium">{inspector.label}</span>
              </ContextMenuItem>
            ) : null}
            {onOpenExternal ? <OpenExternalMenuItems onOpenExternal={onOpenExternal} /> : null}
            <ContextMenuSeparator />
          </>
        ) : null}
        {onShare ? (
          <ContextMenuItem onSelect={() => { afterClose.current = onShare }}>
            <Link2 strokeWidth={2} className="size-3.5" />
            <span className="text-xs font-medium">Public link</span>
          </ContextMenuItem>
        ) : null}
        {silence ? (
          <ContextMenuItem disabled={silence.pending} aria-busy={silence.pending || undefined} onSelect={silence.onToggle}>
            <SilentIcon pending={silence.pending} silent={!silence.silent} className="size-3.5" />
            <span className="text-xs font-medium">{silence.label}</span>
          </ContextMenuItem>
        ) : null}
        {onShowActivity ? (
          <ContextMenuItem onSelect={() => { afterClose.current = onShowActivity }}>
            <Activity strokeWidth={2} className="size-3.5" />
            <span className="text-xs font-medium">{SESSION_ACTIVITY_LABEL}</span>
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  )
}

function SilencedNote({ silent, pending, onToggle }: { silent: boolean; pending: boolean; onToggle: () => void }) {
  if (!silent && !pending) return null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="none"
          onClick={onToggle}
          disabled={pending}
          aria-busy={pending || undefined}
          aria-pressed={silent}
          aria-label={silenceLabel(silent)}
          className="h-8 shrink-0 gap-1.5 px-2 text-xs text-muted-foreground"
        >
          <SilentIcon pending={pending} silent className="size-3.5" />
          <span className="hidden @2xl:inline">Silenced</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{silenceLabel(silent)}</TooltipContent>
    </Tooltip>
  )
}

function CheckoutButton({ label, hasGitRepo, pending, onToggle }: { label: string; hasGitRepo: boolean; pending: boolean; onToggle: () => void }) {
  return (
    <Button
      variant="ghost"
      size="none"
      onClick={onToggle}
      disabled={pending}
      aria-busy={pending || undefined}
      aria-label={hasGitRepo ? `Changes on ${label}` : undefined}
      className="hidden h-8 min-w-0 max-w-[240px] gap-1.5 px-[7px] text-13 text-muted-foreground hover:text-foreground @5xl:flex"
    >
      {hasGitRepo ? <GitBranch strokeWidth={1.7} className="size-[15px] shrink-0" /> : null}
      <span className={cn("min-w-0 truncate", hasGitRepo && "font-mono")}>{label}</span>
    </Button>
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
  resolvedBindings?: ResolvedProjectBinding[]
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
  const checkout = checkoutLabel({ hasGitRepo, gitStatus, branchName })
  const sharePopoverOpen = ChatTabScopedStore.useScopedStore((s) => s.sharePopoverOpen)
  const setSharePopoverOpen = ChatTabScopedStore.useScopedStore((s) => s.setSharePopoverOpen)
  const sessionActivityOpen = ChatTabScopedStore.useScopedStore((s) => s.sessionActivityOpen)
  const setSessionActivityOpen = ChatTabScopedStore.useScopedStore((s) => s.setSessionActivityOpen)
  const owner = useKannaStateStore(selectChatOwner(currentChatId))
  const wideMoreRef = useRef<HTMLButtonElement | null>(null)
  const foldedMoreRef = useRef<HTMLButtonElement | null>(null)
  const moreButtonRef = useMemo<RefObject<HTMLButtonElement | null>>(() => ({
    get current() {
      const folded = foldedMoreRef.current
      return folded && folded.getClientRects().length > 0 ? folded : wideMoreRef.current
    },
  }), [])
  const inspectorLabel = branchLabel ? `Inspector, ${branchLabel}` : "Inspector"
  const sharing = currentChatId && onShareMint && onShareRevoke ? { chatId: currentChatId, onMint: onShareMint, onRevoke: onShareRevoke } : null
  const inProject = Boolean(localPath)
  const toggleTerminal = inProject ? onToggleEmbeddedTerminal : undefined
  const toggleInspector = inProject ? onToggleRightSidebar : undefined
  const roomy = useViewportStore(selectRoomyViewport)
  const session = timings && status ? { timings, status } : null

  const moreMenu = (folded: boolean) => (
    <NavbarMoreMenu
      folded={folded}
      buttonRef={folded ? foldedMoreRef : wideMoreRef}
      dom={dom}
      onNewChat={onNewChat}
      newChatPending={newChatPending}
      onOpenExternal={inProject ? onOpenExternal : undefined}
      onToggleEmbeddedTerminal={toggleTerminal}
      inspector={toggleInspector && roomy ? { label: inspectorLabel, pending: rightSidebarPending, onToggle: toggleInspector } : undefined}
      onShare={sharing ? () => setSharePopoverOpen(true) : undefined}
      silence={onToggleSilent ? { label: silenceLabel(silent ?? false), silent: silent ?? false, pending: silentPending, onToggle: onToggleSilent } : undefined}
      onShowActivity={session ? () => setSessionActivityOpen(true) : undefined}
    />
  )

  const controls = (
    <>
      {session ? (
        <NavbarSessionStatus
          timings={session.timings}
          status={session.status}
          turnDurationsMs={turnDurationsMs}
          open={sessionActivityOpen}
          onOpenChange={setSessionActivityOpen}
          restingAnchor={moreButtonRef}
        />
      ) : null}

      {onToggleSilent ? <SilencedNote silent={silent ?? false} pending={silentPending} onToggle={onToggleSilent} /> : null}

      <FollowingPill chatId={currentChatId} />

      {inProject && onOpenExternal ? (
        <div className="hidden shrink-0 @2xl:block">
          <OpenExternalSelect onOpenExternal={onOpenExternal} pending={openExternalPending} />
        </div>
      ) : null}

      <div className="flex items-center gap-0.5">
        {toggleTerminal ? (
          <HotkeyTooltip>
            <HotkeyTooltipTrigger asChild>
              <Button
                variant="ghost"
                size="none"
                onClick={toggleTerminal}
                aria-label="Toggle terminal"
                aria-pressed={embeddedTerminalVisible}
                className={cn(NAV_ICON_BUTTON_CLASS, NAV_WIDE_ONLY_CLASS, embeddedTerminalVisible && NAV_PRESSED_CLASS)}
              >
                <Terminal strokeWidth={1.7} className="size-[18px]" />
              </Button>
            </HotkeyTooltipTrigger>
            <HotkeyTooltipContent side="bottom" shortcut={terminalShortcut} />
          </HotkeyTooltip>
        ) : null}
        {toggleInspector && !roomy ? (
          <HotkeyTooltip>
            <HotkeyTooltipTrigger asChild>
              <Button
                variant="ghost"
                size="none"
                onClick={toggleInspector}
                disabled={rightSidebarPending}
                aria-label={inspectorLabel}
                aria-pressed={rightSidebarVisible}
                aria-busy={rightSidebarPending || undefined}
                className={cn(NAV_ICON_BUTTON_CLASS, rightSidebarVisible && NAV_PRESSED_CLASS)}
              >
                <InspectorIcon pending={rightSidebarPending} className="size-[18px]" />
              </Button>
            </HotkeyTooltipTrigger>
            <HotkeyTooltipContent side="bottom" shortcut={rightSidebarShortcut} />
          </HotkeyTooltip>
        ) : null}
        {moreMenu(false)}
        {moreMenu(true)}
        {sharing ? (
          <SharePopover
            chatId={sharing.chatId}
            shares={shareShares ?? null}
            open={sharePopoverOpen}
            onOpenChange={setSharePopoverOpen}
            anchor={moreButtonRef}
            onMint={sharing.onMint}
            onRevoke={sharing.onRevoke}
          />
        ) : null}
      </div>

      <span aria-hidden className="hidden h-5 w-px shrink-0 bg-border @2xl:block" />

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="none"
            onClick={onNewChat}
            pending={newChatPending}
            aria-label="New session"
            className={cn(NAV_ICON_BUTTON_CLASS, NAV_WIDE_ONLY_CLASS)}
          >
            {newChatPending ? null : <WorkspaceIcon name="plus" />}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">New session</TooltipContent>
      </Tooltip>
    </>
  )

  const context = checkout && toggleInspector
    ? <CheckoutButton label={checkout} hasGitRepo={hasGitRepo} pending={rightSidebarPending} onToggle={toggleInspector} />
    : null

  return (
    <div data-chat-navbar className="@container absolute inset-x-0 top-0 z-10 bg-background">
      <WorkspaceNavigation>
        {(navigate) => <WorkspaceHeader crumbs={chatCrumbs(owner, localPath, navigate)} context={context} trailing={controls} />}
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
