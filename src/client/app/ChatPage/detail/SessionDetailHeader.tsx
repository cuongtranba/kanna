import { useCallback, useMemo } from "react"
import type { KannaStatus, SidebarChatRow, SidebarProjectGroup } from "../../../../shared/types"
import { allProjectGroups } from "../../../../shared/sidebar-data"
import type { InspectorSection } from "../../../components/inspector/Inspector"
import { chatRowActionKey } from "../../../components/chat-ui/sidebar/sidebarPendingActions"
import { Button } from "../../../components/ui/button"
import { ProjectBadge } from "../../../components/workspace/ProjectBadge"
import { WorkspaceIcon } from "../../../components/workspace/WorkspaceIcon"
import { WorkspaceNavigation } from "../../../components/workspace/WorkspaceHeader"
import { projectPath } from "../../../lib/paneTree"
import { projectOwnerLabels } from "../../../lib/sessionIndex"
import { runPendingAction, usePendingAction } from "../../../stores/pendingActionsStore"
import { useChatTabState } from "../ChatTabRoot"
import { cn } from "../../../lib/utils"
import { CARD_GHOST_ACTION, TOUCH_HIT_AREA } from "./cardActions"
import { SessionStatus } from "../../project/SessionStatus"
import { useOpenInspectorSection } from "./useOpenInspectorSection"
import { ChatTabScopedStore, type SessionDetailView } from "../../../stores/chatTabScopedStore"

const TAB_CLASS = cn("flex shrink-0 items-center gap-[7px] whitespace-nowrap rounded-[8px] px-3 py-1.5 text-sm leading-[1.45] max-roomy:p-1.5 max-roomy:text-13", TOUCH_HIT_AREA)

const TAB_IDLE = "cursor-pointer text-muted-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand"
const TAB_CURRENT = "cursor-pointer bg-chip font-[550] text-tab-text-active focus-visible:outline-2 focus-visible:outline-brand"

const DETAIL_VIEWS: ReadonlyArray<{ readonly view: SessionDetailView; readonly label: string }> = [
  { view: "conversation", label: "Conversation" },
  { view: "changes", label: "Changes" },
]

const INSPECTOR_TABS: ReadonlyArray<{ readonly section: InspectorSection; readonly label: string }> = [
  { section: "activity", label: "Activity" },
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
  const openInspectorSection = useOpenInspectorSection()
  const detailView = ChatTabScopedStore.useScopedStore((store) => store.detailView)
  const setDetailView = ChatTabScopedStore.useScopedStore((store) => store.setDetailView)
  const pinKey = chatRowActionKey("chat.setPin", chatId ?? "")
  const pinPending = usePendingAction(pinKey)
  const pinned = row?.pinnedAt !== undefined
  const toggleChatPin = state.handleToggleChatPin

  const handleTogglePin = useCallback(() => {
    if (!chatId) return
    runPendingAction(pinKey, () => toggleChatPin(chatId, !pinned))
  }, [chatId, pinKey, pinned, toggleChatPin])

  if (!chatId || !projectId) return null

  const title = state.runtime?.title ?? row?.title ?? ""
  const status: KannaStatus = state.runtime?.status ?? row?.status ?? "idle"

  return (
    <div className="pb-7 pt-[26px]">
      <div className="flex items-center gap-[9px]">
        <ProjectBadge projectId={projectId} className="max-roomy:size-[31px]" />
        <span className="min-w-0 truncate text-sm text-foreground">{projectName}</span>
        <span aria-hidden className="ml-auto" />
        <SessionStatus status={status} />
        <Button
          variant="none"
          size="none"
          pending={pinPending}
          onClick={handleTogglePin}
          className={cn("shrink-0", CARD_GHOST_ACTION, TOUCH_HIT_AREA, "max-md:min-h-0")}
        >
          {pinPending ? null : <WorkspaceIcon name="pin" />}
          {pinned ? "Unpin" : "Pin"}
        </Button>
      </div>
      <h2 className="my-[17px] text-27 font-semibold leading-[1.45] tracking-[-0.65px] text-foreground [overflow-wrap:anywhere] max-roomy:text-22">
        {title}
      </h2>
      <div className="overflow-x-auto max-md:-mt-[6.6px] max-md:pt-[6.6px]">
      <nav aria-label="Session views" className="flex w-max min-w-full gap-[3px] border-b border-border pb-[13px]">
        {DETAIL_VIEWS.map((tab) => (
          <button
            key={tab.view}
            type="button"
            aria-current={detailView === tab.view ? "page" : undefined}
            onClick={() => setDetailView(tab.view)}
            className={cn(TAB_CLASS, detailView === tab.view ? TAB_CURRENT : TAB_IDLE)}
          >
            {tab.label}
          </button>
        ))}
        {INSPECTOR_TABS.map((tab) => (
          <button
            key={tab.section}
            type="button"
            onClick={() => openInspectorSection(tab.section)}
            className={cn(TAB_CLASS, TAB_IDLE)}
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
    </div>
  )
}
