import { useCallback, useMemo } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { SquareKanban } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import type { WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { useNow } from "#client/hooks/useNow.ts"
import { cn } from "#client/lib/utils.ts"
import { chatPath, PROJECTS_PATH, projectPath } from "#client/lib/paneTree/index.ts"
import { projectOwnerLabels, sessionIndexOf, sessionsInStack, type SessionEntry } from "#client/lib/sessionIndex.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { stackScope } from "#client/stores/sessionScopeStore.ts"
import { LocalProjectsPage } from "#client/app/LocalProjectsPage.tsx"
import { PAGE_ENTITY_TITLE_CLASS, PAGE_NOTE_CLASS, PAGE_QUIET_CONTROL_CLASS, PAGE_TITLE_CLASS, projectsCrumb } from "#client/app/PageHeader.tsx"
import { PROJECT_LINK_ROW } from "#client/app/project/ProjectSessionLinks.tsx"
import { DirectorySectionHeading } from "#client/app/projects/directoryRows.tsx"
import { SessionList } from "#client/app/SessionList.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { WorkspacePageFrame } from "#client/app/WorkspacePageFrame.tsx"

export interface StackViewProps {
  stack: { stackId: string; title: string; members: ReadonlyArray<{ projectId: string; label: string }> }
  sessions: readonly SessionEntry[]
  nowMs: number
  onNavigate: (path: string) => void
  onOpenChat: (chatId: string) => void
  offline?: boolean
}

export function StackView({ stack, sessions, nowMs, onNavigate, onOpenChat, offline = false }: StackViewProps) {
  const crumbs = useMemo<readonly WorkspaceCrumb[]>(() => [projectsCrumb(onNavigate), { label: stack.title }], [onNavigate, stack.title])
  return (
    <WorkspacePageFrame offline={offline} crumbs={crumbs}>
        <div className="mb-[21px] mt-9 flex flex-wrap items-center gap-[9px] max-gallery:mt-5">
          <span aria-hidden className="grid size-[49px] shrink-0 place-items-center rounded-[15px] bg-chip text-muted-foreground">
            <WorkspaceIcon name="layers" className="size-[30px]" />
          </span>
          <div className="min-w-0 max-w-[82%]">
            <h1 className={PAGE_ENTITY_TITLE_CLASS}>{stack.title}</h1>
            <p className="text-13 text-muted-foreground">Stack</p>
          </div>
          <Button variant="none" size="none" className={cn("ml-auto shrink-0", PAGE_QUIET_CONTROL_CLASS)} onClick={() => onNavigate(`/boards/stack/${encodeURIComponent(stack.stackId)}`)}>
            <SquareKanban aria-hidden strokeWidth={1.7} className="size-4" />Boards
          </Button>
        </div>
        <section aria-labelledby="stack-members-heading">
          <DirectorySectionHeading id="stack-members-heading" title="Projects in this stack" />
          <ul className="flex flex-col gap-0.5">
            {stack.members.map((member) => (
              <li key={member.projectId} className="flex min-w-0">
                <button type="button" onClick={() => onNavigate(projectPath(member.projectId))} className={PROJECT_LINK_ROW}>
                  <WorkspaceIcon name="folder" className="text-muted-foreground" />
                  <span className="min-w-0 truncate">{member.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="stack-sessions-heading">
          <DirectorySectionHeading id="stack-sessions-heading" title="Stack sessions" />
          <SessionList scope={stackScope(stack.stackId)} sessions={sessions} nowMs={nowMs} onOpenChat={onOpenChat} />
        </section>
    </WorkspacePageFrame>
  )
}

const MISSING_STACK_CRUMBS: readonly WorkspaceCrumb[] = [{ label: "Stack" }]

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

  const onNavigate = useCallback((path: string) => {
    navigate(path)
  }, [navigate])
  const onOpenChat = useCallback((chatId: string) => {
    navigate(chatPath(chatId))
  }, [navigate])

  const offline = state.connectionStatus !== "connected"
  if (offline && !stack) return <LocalProjectsPage />
  if (!stack) {
    return (
      <WorkspacePageFrame crumbs={MISSING_STACK_CRUMBS}>
        <div className="mt-9 flex flex-col items-start gap-3 max-gallery:mt-5">
          <h1 className={PAGE_TITLE_CLASS}>This stack no longer exists</h1>
          <p className={PAGE_NOTE_CLASS}>It may have been deleted. Its member projects and their sessions are unchanged.</p>
          <Button variant="outline" onClick={() => onNavigate(PROJECTS_PATH)}>Back to Projects</Button>
        </div>
      </WorkspacePageFrame>
    )
  }

  return (
    <StackView
      offline={offline}
      stack={stack}
      sessions={sessions}
      nowMs={nowMs}
      onNavigate={onNavigate}
      onOpenChat={onOpenChat}
    />
  )
}
