import { useMemo } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { Folder, SquareKanban } from "lucide-react"
import { Button } from "../components/ui/button"
import { useNow } from "../hooks/useNow"
import { chatPath, PROJECTS_PATH, projectPath } from "../lib/paneTree"
import { projectOwnerLabels, sessionIndexOf, sessionsInStack, type SessionEntry } from "../lib/sessionIndex"
import { allProjectGroups } from "../../shared/sidebar-data"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { stackScope } from "../stores/sessionScopeStore"
import { LocalProjectsPage } from "./LocalProjectsPage"
import { SessionList } from "./SessionList"
import type { KannaState } from "./useKannaState"
import { WorkspacePageFrame } from "./WorkspacePageFrame"

export interface StackViewProps {
  stack: { stackId: string; title: string; members: ReadonlyArray<{ projectId: string; label: string }> }
  sessions: readonly SessionEntry[]
  nowMs: number
  onNavigate: (path: string) => void
  onOpenChat: (chatId: string) => void
  offline?: boolean
}

export function StackView({ stack, sessions, nowMs, onNavigate, onOpenChat, offline = false }: StackViewProps) {
  return (
    <WorkspacePageFrame offline={offline}>
        <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">Stack</p>
            <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight text-foreground">{stack.title}</h1>
          </div>
          <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={() => onNavigate(`/boards/stack/${encodeURIComponent(stack.stackId)}`)}>
            <SquareKanban aria-hidden className="size-4" />Boards
          </Button>
        </header>
        <section aria-labelledby="stack-members-heading" className="mb-8">
          <h2 id="stack-members-heading" className="mb-2 text-base font-medium text-foreground">Projects in this stack</h2>
          <ul className="flex flex-wrap gap-2">
            {stack.members.map((member) => (
              <li key={member.projectId} className="min-w-0">
                <button
                  type="button"
                  onClick={() => onNavigate(projectPath(member.projectId))}
                  className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-full border border-border px-3 text-sm text-foreground hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Folder aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate">{member.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="stack-sessions-heading">
          <h2 id="stack-sessions-heading" className="mb-3 text-base font-medium text-foreground">Stack sessions</h2>
          <SessionList scope={stackScope(stack.stackId)} sessions={sessions} nowMs={nowMs} onOpenChat={onOpenChat} />
        </section>
    </WorkspacePageFrame>
  )
}

export function StackPage({ stackId }: { stackId: string }) {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()
  const data = useKannaStateStore((store) => store.sidebarData)
  const nowMs = useNow(30_000)
  const labels = useMemo(() => projectOwnerLabels(allProjectGroups(data)), [data])
  const summary = data.stacks.find((candidate) => candidate.id === stackId) ?? null
  const stack = useMemo(
    () => (summary
      ? { stackId, title: summary.title, members: summary.projectIds.map((projectId) => ({ projectId, label: labels.get(projectId) ?? projectId })) }
      : null),
    [labels, stackId, summary],
  )
  const allSessions = sessionIndexOf(data).sessions
  const sessions = useMemo(() => sessionsInStack(allSessions, stackId), [allSessions, stackId])

  const offline = state.connectionStatus !== "connected"
  if (offline && !stack) return <LocalProjectsPage />
  if (!stack) {
    return (
      <div className="mx-auto flex w-full max-w-[560px] flex-col items-start gap-3 px-6 pt-16">
        <h1 className="text-xl font-semibold text-foreground">This stack no longer exists</h1>
        <p className="text-sm text-muted-foreground">It may have been deleted. Its member projects and their sessions are unchanged.</p>
        <Button variant="outline" onClick={() => {
          navigate(PROJECTS_PATH)
        }}>Back to Projects</Button>
      </div>
    )
  }

  return (
    <StackView
      offline={offline}
      stack={stack}
      sessions={sessions}
      nowMs={nowMs}
      onNavigate={(path) => {
        navigate(path)
      }}
      onOpenChat={(chatId) => {
        navigate(chatPath(chatId))
      }}
    />
  )
}
