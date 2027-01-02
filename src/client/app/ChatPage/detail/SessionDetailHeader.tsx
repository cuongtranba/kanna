import { toggleChatPin } from "#client/app/useSidebarActions.ts"
import { useCallback, useEffect, useId, useMemo, useRef } from "react"
import type { KannaStatus, SidebarChatRow, SidebarProjectGroup } from "#shared/types.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { chatRowActionKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import { Button } from "#client/components/ui/button.tsx"
import { ProjectBadge } from "#client/components/workspace/ProjectBadge.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { WorkspaceNavigation } from "#client/components/workspace/WorkspaceHeader.tsx"
import { projectPath } from "#client/lib/paneTree/index.ts"
import { projectOwnerLabels } from "#client/lib/sessionIndex.ts"
import { shortenHomePath } from "#client/lib/pathUtils.ts"
import { useOpenInspectorSection } from "#client/app/ChatPage/detail/useOpenInspectorSection.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useChatTabState } from "#client/app/ChatPage/ChatTabRoot.tsx"
import { WrongProjectButton } from "#client/app/ChatPage/detail/WrongProjectButton.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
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

export function SessionDetailHeader() {
  const state = useChatTabState()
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

  const title = state.runtime?.title ?? row?.title ?? ""
  const status: KannaStatus = state.runtime?.status ?? row?.status ?? "idle"
  const checkoutPath = state.runtime?.localPath ?? null
  const homeDir = state.localProjects?.machine.homeDir
  const place = checkoutPath && homeDir ? shortenHomePath(checkoutPath, homeDir) : checkoutPath
  const snapshot = state.chatDiffSnapshot
  const branch = snapshot?.status === "ready" ? snapshot.branchName ?? null : null
  const inspectorSection = detailView === "conversation" ? null : detailView
  const showsOwner = inspectorSection !== null && (place !== null || branch !== null)

  return (
    <header aria-labelledby={titleId} className="@container pt-[26px]">
      <div className="flex items-center gap-[9px]">
        <ProjectBadge projectId={projectId} className="max-roomy:size-[31px]" />
        <div className="flex min-w-0 flex-col">
          <span className={cn("min-w-0 truncate text-sm text-foreground", showsOwner && "leading-[1.3]")}>{projectName}</span>
          {showsOwner ? (
            <p id={ownerId} className="min-w-0 truncate text-xs leading-[1.4] text-muted-foreground">
              {branch ? <span className="font-medium text-foreground">{branch}</span> : null}
              {branch && place ? " · " : null}
              {place}
            </p>
          ) : null}
          <WrongProjectButton chatId={chatId} />
        </div>
        {inspectorSection !== null ? (
          <Button
            variant="none"
            size="none"
            aria-describedby={showsOwner ? ownerId : undefined}
            onClick={() => openInspectorSection(inspectorSection)}
            className={cn(CARD_GHOST_ACTION, "shrink-0")}
          >
            <WorkspaceIcon name="code" />
            <span className="@max-md:sr-only">Open in Inspector</span>
          </Button>
        ) : null}
        <span aria-hidden className="ml-auto" />
        <ChatSessionStatusIcon chatId={chatId} status={status} />
        <HoverHint label={pinLabel}>
          <Button
            variant="ghost"
            size="icon-sm"
            pending={pinPending}
            aria-label={pinLabel}
            onClick={handleTogglePin}
            className={cn("shrink-0 text-foreground", TOUCH_HIT_AREA, "max-md:min-h-0 max-md:min-w-0")}
          >
            <WorkspaceIcon name="pin" className={cn(pinned && "fill-current")} />
          </Button>
        </HoverHint>
      </div>
      <h2 id={titleId} className="my-[17px] text-27 font-semibold leading-[1.45] tracking-[-0.65px] text-foreground [overflow-wrap:anywhere] max-roomy:text-22">
        {title}
      </h2>
      <div className="overflow-x-auto max-md:-mt-[6.6px] max-md:pt-[6.6px]">
      <nav ref={navRef} aria-label="Session views" className="flex w-max min-w-full gap-[3px] border-b border-border pb-[13px]">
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
              Back to list
            </button>
          )}
        </WorkspaceNavigation>
      </nav>
      </div>
    </header>
  )
}
