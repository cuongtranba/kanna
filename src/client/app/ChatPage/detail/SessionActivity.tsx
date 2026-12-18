import { useMemo } from "react"
import { allProjectGroups } from "../../../../shared/sidebar-data"
import { ActivitySections } from "../../../components/inspector/Inspector"
import { subagentRunEntriesLoader } from "../../../components/messages/subagent-run-entries-context"
import { shortenHomePath } from "../../../lib/pathUtils"
import { projectOwnerLabels } from "../../../lib/sessionIndex"
import { toolTitle } from "../../../lib/toolPresentation"
import { SessionStatus } from "../../project/SessionStatus"
import { useChatTabState } from "../ChatTabRoot"
import { DetailActions } from "./DetailActions"
import { useOpenInspectorSection } from "./useOpenInspectorSection"
import { WaitingForDecision } from "./WaitingForDecision"

const RECENT_ACTION_LIMIT = 5
const NO_RUNS = {}

function changedFilesLine(count: number): string {
  if (count === 0) return "No file changes yet"
  return count === 1 ? "1 changed file in this checkout" : `${count} changed files in this checkout`
}

export function SessionActivity({ onAnswer }: { readonly onAnswer: () => void }) {
  const state = useChatTabState()
  const projectId = state.activeProjectId
  const chatId = state.activeChatId
  const runtime = state.runtime
  const socket = state.socket
  const messages = state.messages
  const localPath = runtime?.localPath ?? null
  const openInspectorSection = useOpenInspectorSection()
  const loadRunEntries = useMemo(() => subagentRunEntriesLoader(socket), [socket])
  const projectName = useMemo(() => (projectId ? projectOwnerLabels(allProjectGroups(state.sidebarData)).get(projectId) ?? null : null), [projectId, state.sidebarData])
  const recentActions = useMemo(
    () => messages.flatMap((message) => (message.kind === "tool" && !message.hidden ? [{ id: message.id, title: toolTitle(message, localPath) }] : [])).slice(-RECENT_ACTION_LIMIT).reverse(),
    [localPath, messages],
  )
  if (!projectId || !chatId || !runtime) return null

  const assistant = state.availableProviders.find((provider) => provider.id === runtime.provider)?.label ?? null
  const snapshot = state.chatDiffSnapshot
  const changes = snapshot?.status === "ready" ? changedFilesLine(snapshot.files.length) : null
  const agentLine = [assistant, changes].filter((part) => part !== null).join(" · ")
  const homeDir = state.localProjects?.machine.homeDir
  const place = localPath && homeDir ? shortenHomePath(localPath, homeDir) : localPath
  const subagentRuns = state.chatSnapshot?.subagentRuns ?? NO_RUNS
  const hasBackgroundWork = state.queuedMessages.length > 0 || runtime.backgroundTasks.length > 0 || Object.keys(subagentRuns).length > 0

  return (
    <section aria-label="Session activity" className="pb-6">
      <div className="text-base leading-[1.65] text-foreground">
        {projectName ? <p className="my-4">Session started in {projectName}</p> : null}
        {agentLine ? <p className="my-4">{agentLine}</p> : null}
        <div className="my-4"><SessionStatus status={runtime.status} /></div>
      </div>
      {runtime.status === "waiting_for_user" ? <WaitingForDecision onAnswer={onAnswer} /> : null}
      {recentActions.length > 0 ? (
        <section aria-label="Recent actions" className="my-[18px]">
          <h3 className="mb-[7px] text-13 font-[550] text-muted-foreground">Recent actions</h3>
          <ol className="space-y-1 border-l border-border pl-[9px]">
            {recentActions.map((action) => (
              <li key={action.id} className="truncate text-13 text-foreground">{action.title}</li>
            ))}
          </ol>
        </section>
      ) : null}
      {hasBackgroundWork ? (
        <div className="my-[18px] space-y-[22px]">
          <ActivitySections omitEmpty chatId={chatId} queuedMessages={state.queuedMessages} backgroundTasks={runtime.backgroundTasks} subagentRuns={subagentRuns} loadRunEntries={loadRunEntries} />
        </div>
      ) : null}
      <DetailActions owner={place} onOpenInspector={() => openInspectorSection("activity")} />
    </section>
  )
}
