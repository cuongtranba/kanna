import { useShallow } from "zustand/react/shallow"
import type { KannaState } from "#client/app/useKannaState.ts"
import { toggleChatPin } from "#client/app/useSidebarActions.ts"
import { useCallback, useEffect, useId, useMemo, useRef } from "react"
import type { KannaStatus, SidebarChatRow, SidebarProjectGroup } from "#shared/types.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { chatRowActionKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import { Button } from "#client/components/ui/button.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { ProjectBadge } from "#client/components/workspace/ProjectBadge.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { WorkspaceNavigation } from "#client/components/workspace/WorkspaceHeader.tsx"
import { projectPath } from "#client/lib/paneTree/index.ts"
import { projectOwnerLabels } from "#client/lib/sessionIndex.ts"
import { shortenHomePath } from "#client/lib/pathUtils.ts"
import { useOpenInspectorSection } from "#client/app/ChatPage/detail/useOpenInspectorSection.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useChatTabStateStore } from "#client/app/ChatPage/ChatTabRoot.tsx"
import { WrongProjectButton } from "#client/app/ChatPage/detail/WrongProjectButton.tsx"
import { cn } from "#client/lib/utils.ts"
import { CARD_GHOST_ACTION, TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { ChatSessionStatusIcon } from "#client/app/project/SessionStatus.tsx"
import { ChatTabScopedStore, type SessionDetailView } from "#client/stores/chatTabScopedStore.ts"

const TAB_CLASS = cn("flex shrink-0 items-center gap-[7px] rounded-[8px] max-roomy:whitespace-nowrap px-3 py-1.5 text-sm leading-[1.45] max-roomy:p-1.5 max-roomy:text-13", TOUCH_HIT_AREA)

const TAB_IDLE = "cursor-pointer text-row-meta transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"
const TAB_CURRENT = "cursor-pointer bg-chip font-[550] text-tab-text-active focus-visible:outline-2 focus-visible:outline-brand"

const DETAIL_VIEWS: ReadonlyArray<{ readonly view: SessionDetailView; readonly label: string }> = [
  { view: "conversation", label: "Conversation" },
  { view: "changes", label: "Changes" },
  { view: "activity", label: "Activity" },
]

function findChatRow(groups: readonly SidebarProjectGroup[], chatId: string | null): SidebarChatRow | null {
  if (!chatId) return null
  for (const group of groups) {
    const row = group.chats.find((chat) => chat.chatId === chatId) ?? group.archivedChats?.find((chat) => chat.chatId === chatId)
    if (row) return row
  }
  return null
}

const selectHeaderState = (state: KannaState) => ({
  activeChatId: state.activeChatId,
  activeProjectId: state.activeProjectId,
  sidebarData: state.sidebarData,
  socket: state.socket,
  title: state.runtime?.title,
  status: state.runtime?.status,
  checkoutPath: state.runtime?.localPath ?? null,
  homeDir: state.localProjects?.machine.homeDir,
  chatDiffSnapshot: state.chatDiffSnapshot,
})

export function SessionDetailHeader() {
  const state = useChatTabStateStore(useShallow(selectHeaderState))
  const chatId = state.activeChatId
  const projectId = state.activeProjectId
  const groups = useMemo(() => allProjectGroups(state.sidebarData), [state.sidebarData])
  const projectName = useMemo(() => (projectId ? projectOwnerLabels(groups).get(projectId) ?? null : null), [groups, projectId])
  const row = useMemo(() => findChatRow(groups, chatId), [groups, chatId])
  const detailView = ChatTabScopedStore.useScopedStore((store) => store.detailView)
  const showDetailView = ChatTabScopedStore.useScopedStore((store) => store.showDetailView)
  const focusPending = ChatTabScopedStore.useScopedStore((store) => store.detailFocusPending)
  const settleDetailFocus = ChatTabScopedStore.useScopedStore((store) => store.settleDetailFocus)
  const navRef = useRef<HTMLElement>(null)
  const pinKey = chatRowActionKey("chat.setPin", chatId ?? "")
  const pinPending = usePendingAction(pinKey)
  const pinned = row?.pinnedAt !== undefined
  const pinLabel = pinned ? "Unpin" : "Pin"
  const { socket } = state
  const titleId = useId()
  const ownerId = useId()
  const openInspectorSection = useOpenInspectorSection()

  const handleTogglePin = useCallback(() => {
    if (!chatId) return
    runPendingAction(pinKey, () => toggleChatPin(socket, chatId, !pinned))
  }, [chatId, pinKey, pinned, socket])

  useEffect(() => {
    const nav = navRef.current
    if (!focusPending || !nav || nav.closest("[inert]")) return
    const current = nav.querySelector('[aria-current="page"]')
    if (current instanceof HTMLElement) current.focus({ preventScroll: true })
    settleDetailFocus()
  }, [focusPending, settleDetailFocus])

  if (!chatId || !projectId) return null

  const title = state.title ?? row?.title ?? ""
  const status: KannaStatus = state.status ?? row?.status ?? "idle"
  const { checkoutPath, homeDir } = state
  const place = checkoutPath && homeDir ? shortenHomePath(checkoutPath, homeDir) : checkoutPath
  const snapshot = state.chatDiffSnapshot
  const branch = snapshot?.status === "ready" ? snapshot.branchName ?? null : null
  const inspectorSection = detailView === "conversation" ? null : detailView
  const showsOwner = inspectorSection !== null && (place !== null || branch !== null)

  return (
    <header aria-labelledby={titleId} className="@container pt-2 max-md:pt-1">
      <div className="mb-2 grid grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] items-center gap-x-[9px] max-md:mb-3 max-roomy:mb-2.5">
        <ProjectBadge projectId={projectId} className="max-roomy:size-[31px] @max-lg:self-start" />
        <div className="flex min-w-0 flex-col">
          <HoverHint label={title}>
            <h2 id={titleId} className="min-w-0 truncate text-16 font-semibold leading-[1.3] tracking-[-0.2px] text-foreground @max-lg:line-clamp-2 @max-lg:whitespace-normal @max-lg:[overflow-wrap:anywhere]">
              {title}
            </h2>
          </HoverHint>
          {showsOwner ? (
            <p id={ownerId} className="min-w-0 truncate text-xs leading-[1.4] text-muted-foreground">
              {branch ? <span className="font-medium text-foreground">{branch}</span> : null}
              {branch && place ? " · " : null}
              {place}
            </p>
          ) : (
            <span className="min-w-0 truncate text-xs leading-[1.4] text-muted-foreground @max-lg:hidden">{projectName}</span>
          )}
          <WrongProjectButton chatId={chatId} />
        </div>
        {inspectorSection !== null ? (
          <Button
            variant="none"
            size="none"
            aria-describedby={showsOwner ? ownerId : undefined}
            onClick={() => openInspectorSection(inspectorSection)}
            className={cn(CARD_GHOST_ACTION, "col-start-3 row-start-1 shrink-0 @max-md:px-1.5")}
          >
            <WorkspaceIcon name="code" />
            <span className="@max-md:sr-only">Open in Inspector</span>
          </Button>
        ) : null}
        <span data-session-state className="col-start-4 row-start-1 w-8 @max-lg:w-[18px]">
          <ChatSessionStatusIcon chatId={chatId} status={status} />
        </span>
        <HoverHint label={pinLabel}>
          <Button
            variant="ghost"
            size="icon-sm"
            pending={pinPending}
            aria-label={pinLabel}
            onClick={handleTogglePin}
            className={cn("col-start-5 row-start-1 shrink-0 text-foreground @max-lg:w-7", TOUCH_HIT_AREA, "max-md:min-h-0 max-md:min-w-0")}
          >
            <WorkspaceIcon name="pin" className={cn(pinned && "fill-current")} />
          </Button>
        </HoverHint>
      </div>
      <div className="overflow-x-auto max-md:-mt-[6.6px] max-md:pt-[6.6px]">
      <nav ref={navRef} aria-label="Session views" className="flex w-max min-w-full gap-[3px] border-b border-border pb-2">
        {DETAIL_VIEWS.map((tab) => (
          <button
            key={tab.view}
            type="button"
            aria-current={detailView === tab.view ? "page" : undefined}
            onClick={() => showDetailView(tab.view)}
            className={cn(TAB_CLASS, detailView === tab.view ? TAB_CURRENT : TAB_IDLE)}
          >
            {tab.label}
          </button>
        ))}
        <WorkspaceNavigation>
          {(navigate) => (
            <button
              type="button"
              onClick={() => navigate(projectPath(projectId, "sessions"))}
              className={cn(TAB_CLASS, "ml-auto", TAB_IDLE)}
            >
              All sessions
            </button>
          )}
        </WorkspaceNavigation>
      </nav>
      </div>
    </header>
  )
}
