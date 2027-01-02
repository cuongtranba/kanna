import { useShallow } from "zustand/react/shallow"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useId, useMemo } from "react"
import { ChevronRight } from "lucide-react"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { ActivitySections } from "#client/components/inspector/Inspector.tsx"
import { subagentRunEntriesLoader } from "#client/components/messages/subagent-run-entries-context.tsx"
import { projectOwnerLabels } from "#client/lib/sessionIndex.ts"
import { toolTitle } from "#client/lib/toolPresentation.ts"
import { cn } from "#client/lib/utils.ts"
import { SessionStatus } from "#client/app/project/SessionStatus.tsx"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import { useChatTabStateStore } from "#client/app/ChatPage/ChatTabRoot.tsx"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { WaitingForDecision } from "#client/app/ChatPage/detail/WaitingForDecision.tsx"

const RECENT_ACTION_LIMIT = 5
const ACTIONS_KEY = "activity:actions"
const WORK_KEY = "activity:work"
const NO_RUNS = {}

function changedFilesLine(count: number): string {
  if (count === 0) return "No file changes yet"
  return count === 1 ? "1 changed file in this checkout" : `${count} changed files in this checkout`
}

function counted(count: number, singular: string, plural: string): string | null {
  if (count === 0) return null
  return `${count} ${count === 1 ? singular : plural}`
}

function RowDisclosure({ label, expanded, controls, onToggle }: { readonly label: string; readonly expanded: boolean; readonly controls: string; readonly onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onToggle}
      className={cn(TOUCH_HIT_AREA, "inline-flex shrink-0 items-center gap-1 rounded-[7px] text-13 leading-[1.45] text-muted-foreground tabular-nums transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand")}
    >
      {label}
      <ChevronRight aria-hidden strokeWidth={1.7} className={cn("size-4 text-chevron transition-transform motion-reduce:transition-none", expanded && "rotate-90")} />
    </button>
  )
}

const selectActivityState = (state: KannaState) => ({
  activeProjectId: state.activeProjectId,
  activeChatId: state.activeChatId,
  runtime: state.runtime,
  socket: state.socket,
  messages: state.messages,
  sidebarData: state.sidebarData,
  availableProviders: state.availableProviders,
  chatDiffSnapshot: state.chatDiffSnapshot,
  subagentRuns: state.chatSnapshot?.subagentRuns,
  queuedMessages: state.queuedMessages,
})

export function SessionActivity({ onOpenRequest }: { readonly onOpenRequest: () => void }) {
  const state = useChatTabStateStore(useShallow(selectActivityState))
  const projectId = state.activeProjectId
  const chatId = state.activeChatId
  const runtime = state.runtime
  const socket = state.socket
  const messages = state.messages
  const localPath = runtime?.localPath ?? null
  const actionsId = useId()
  const workId = useId()
  const actionsShown = ChatTabScopedStore.useScopedStore((store) => store.toolGroupExpanded[ACTIONS_KEY] ?? false)
  const workShown = ChatTabScopedStore.useScopedStore((store) => store.toolGroupExpanded[WORK_KEY] ?? false)
  const toggleExpanded = ChatTabScopedStore.useScopedStore((store) => store.toggleExpanded)
  const loadRunEntries = useMemo(() => subagentRunEntriesLoader(socket), [socket])
  const projectName = useMemo(() => (projectId ? projectOwnerLabels(allProjectGroups(state.sidebarData)).get(projectId) ?? null : null), [projectId, state.sidebarData])
  const actions = useMemo(
    () => messages.flatMap((message) => (message.kind === "tool" && !message.hidden ? [{ id: message.id, title: toolTitle(message, localPath) }] : [])),
    [localPath, messages],
  )
  const recentActions = useMemo(() => actions.slice(-RECENT_ACTION_LIMIT).reverse(), [actions])
  if (!projectId || !chatId || !runtime) return null

  const assistant = state.availableProviders.find((provider) => provider.id === runtime.provider)?.label ?? null
  const snapshot = state.chatDiffSnapshot
  const changes = snapshot?.status === "ready" ? changedFilesLine(snapshot.files.length) : null
  const agentLine = [assistant, changes].filter((part) => part !== null).join(" · ")
  const subagentRuns = state.subagentRuns ?? NO_RUNS
  const workLabel = [
    counted(state.queuedMessages.length, "queued message", "queued messages"),
    counted(runtime.backgroundTasks.length, "background task", "background tasks"),
    counted(Object.keys(subagentRuns).length, "subagent run", "subagent runs"),
  ].filter((part) => part !== null).join(", ")
  const actionsLabel = counted(actions.length, "action", "actions")

  return (
    <section aria-label="Session activity" className="pb-[14px]">
      <div className="text-base leading-[1.65] text-foreground">
        {projectName ? <p className="my-4">Session started in {projectName}</p> : null}
        {agentLine ? <p className="my-4">{agentLine}</p> : null}
        <div className="my-4 flex min-h-[1.65em] flex-wrap items-center gap-x-[18px]">
          <SessionStatus status={runtime.status} />
          {actionsLabel ? <RowDisclosure label={actionsLabel} expanded={actionsShown} controls={actionsId} onToggle={() => toggleExpanded(ACTIONS_KEY)} /> : null}
          {workLabel ? <RowDisclosure label={workLabel} expanded={workShown} controls={workId} onToggle={() => toggleExpanded(WORK_KEY)} /> : null}
        </div>
        {actionsShown && actionsLabel ? (
          <section id={actionsId} aria-label="Recent actions" className="my-4">
            {actions.length > RECENT_ACTION_LIMIT ? <p className="mb-[7px] text-13 text-muted-foreground tabular-nums">Latest {RECENT_ACTION_LIMIT} of {actions.length}</p> : null}
            <ol className="space-y-1 border-l border-border pl-[9px]">
              {recentActions.map((action) => (
                <li key={action.id} className="truncate text-13 text-foreground">{action.title}</li>
              ))}
            </ol>
          </section>
        ) : null}
      </div>
      {workShown && workLabel ? (
        <div id={workId} className="my-[18px] space-y-[22px]">
          <ActivitySections omitEmpty chatId={chatId} queuedMessages={state.queuedMessages} backgroundTasks={runtime.backgroundTasks} subagentRuns={subagentRuns} loadRunEntries={loadRunEntries} />
        </div>
      ) : null}
      {runtime.status === "waiting_for_user" ? <WaitingForDecision onOpenRequest={onOpenRequest} /> : null}
    </section>
  )
}
