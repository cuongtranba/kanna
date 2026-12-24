import { useMemo } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { SquareKanban, Star } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { ProjectBadge } from "#client/components/workspace/ProjectBadge.tsx"
import type { WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { useNow } from "#client/hooks/useNow.ts"
import { chatPath, PROJECT_SECTIONS, PROJECTS_PATH, projectPath, stackPath, type ProjectSection } from "#client/lib/paneTree/index.ts"
import { countSessionsByFilter, projectOptions, projectOverviewLists, sessionFilterLabel, sessionIndexOf, sessionsInProject, type ProjectOption, type SessionEntry, type SessionFilter } from "#client/lib/sessionIndex.ts"
import { cn } from "#client/lib/utils.ts"
import type { KannaStatus } from "#shared/types.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useRightSidebarStore } from "#client/stores/rightSidebarStore.ts"
import { projectScope, useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { LocalProjectsPage } from "#client/app/LocalProjectsPage.tsx"
import { PAGE_ENTITY_TITLE_CLASS, PAGE_NOTE_CLASS, PAGE_QUIET_CONTROL_CLASS, PAGE_TITLE_CLASS } from "#client/app/PageHeader.tsx"
import { ProjectChanges } from "#client/app/project/ProjectChanges.tsx"
import { NO_FILE_CHANGES, type ProjectFileChanges } from "#client/app/project/projectFileChanges.ts"
import { useProjectFileChanges } from "#client/app/project/useProjectFileChanges.ts"
import { PROJECT_LINK_ROW, PROJECT_PLAIN_BUTTON, ProjectHeading, ProjectSessionLinks } from "#client/app/project/ProjectSessionLinks.tsx"
import { SessionStatus } from "#client/app/project/SessionStatus.tsx"
import { EMPTY_NOTE } from "#client/app/projects/directoryRows.tsx"
import { SessionList } from "#client/app/SessionList.tsx"
import { SessionStartComposer } from "#client/app/SessionStartComposer.tsx"
import { toggleProjectStar } from "#client/app/useSidebarActions.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import { WorkspacePageFrame } from "#client/app/WorkspacePageFrame.tsx"
import { useSessionStarter, type SessionStarter } from "#client/app/useSessionStarter.ts"

export type { ProjectSection } from "#client/lib/paneTree/index.ts"

const SECTION_LABELS: Readonly<Record<ProjectSection, string>> = { overview: "Overview", sessions: "Sessions", changes: "Changes" }
const OVERVIEW_RECENT_LIMIT = 5
const SUMMARY_FILTERS: ReadonlyArray<{ filter: Exclude<SessionFilter, "all">; status: KannaStatus }> = [
  { filter: "needs_you", status: "waiting_for_user" },
  { filter: "running", status: "running" },
  { filter: "failed", status: "failed" },
  { filter: "idle", status: "idle" },
]
const NO_SESSIONS: readonly SessionEntry[] = []
const MISSING_PROJECT_CRUMBS: readonly WorkspaceCrumb[] = [{ label: "Project" }]

export interface ProjectViewProps {
  project: ProjectOption
  section: ProjectSection
  sessions: readonly SessionEntry[]
  stacks: ReadonlyArray<{ stackId: string; title: string }>
  nowMs: number
  onNavigate: (path: string) => void
  onOpenChat: (chatId: string) => void
  onStart: SessionStarter["start"]
  onOpenStarted: (projectId: string, chatId: string) => void
  onReviewChanges: (chatId: string) => void
  onToggleStar: () => Promise<void>
  homeDir?: string
  offline?: boolean
  fileChanges?: ProjectFileChanges
}

function starKey(projectId: string): string {
  return `project-star:${projectId}`
}

export function ProjectView({ project, section, sessions, stacks, nowMs, onNavigate, onOpenChat, onStart, onOpenStarted, onReviewChanges, onToggleStar, homeDir = "", offline = false, fileChanges = NO_FILE_CHANGES }: ProjectViewProps) {
  const counts = useMemo(() => countSessionsByFilter(sessions), [sessions])
  const overview = useMemo(() => projectOverviewLists(sessions, OVERVIEW_RECENT_LIMIT), [sessions])
  const setFilter = useSessionScopeStore((state) => state.setFilter)
  const requestComposerFocus = useSessionScopeStore((state) => state.requestComposerFocus)
  const starring = usePendingAction(starKey(project.projectId))
  const scope = projectScope(project.projectId)
  const projectOption = useMemo(() => [{ ...project }], [project])
  const crumbs = useMemo<readonly WorkspaceCrumb[]>(
    () => [{ label: "Projects", icon: "folder", onSelect: () => onNavigate(PROJECTS_PATH) }, { label: project.label }],
    [onNavigate, project.label],
  )
  const showSessions = (filter: SessionFilter) => {
    setFilter(scope, filter)
    onNavigate(projectPath(project.projectId, "sessions"))
  }
  const startHere = () => {
    requestComposerFocus(project.projectId)
    if (section !== "overview") onNavigate(projectPath(project.projectId, "overview"))
  }

  return (
    <WorkspacePageFrame offline={offline} crumbs={crumbs}>
        <div className="mb-[21px] mt-9 flex flex-wrap items-center gap-[9px] max-gallery:mt-5">
          <ProjectBadge projectId={project.projectId} className="size-[49px] rounded-[15px]" iconClassName="size-[30px]" />
          <div className="min-w-0 max-w-[82%]">
            <h1 className={PAGE_ENTITY_TITLE_CLASS}>{project.label}</h1>
            <div className="text-sm leading-[1.45] [overflow-wrap:anywhere]"><span className="text-13 text-row-meta">{project.displayPath}</span></div>
          </div>
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-[9px]">
            <Button
              variant="none"
              size="none"
              className={PAGE_QUIET_CONTROL_CLASS}
              aria-pressed={project.starred}
              pending={starring}
              disabled={offline}
              onClick={() => runPendingAction(starKey(project.projectId), onToggleStar)}
            >
              <Star aria-hidden className={cn("size-4", project.starred ? "fill-current" : "")} />
              {project.starred ? "Starred" : "Star"}
            </Button>
            <Button variant="none" size="none" className={PAGE_QUIET_CONTROL_CLASS} onClick={() => onNavigate(`/boards/${encodeURIComponent(project.projectId)}`)}>
              <SquareKanban aria-hidden className="size-4" />Boards
            </Button>
            <button
              type="button"
              data-project-new-session
              onClick={startHere}
              className="flex shrink-0 items-center gap-[9px] rounded-[9px] bg-primary px-[15px] py-[10px] text-sm leading-[1.45] text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none max-gallery:p-[9px]"
            >
              <WorkspaceIcon name="plus" />New session
            </button>
          </div>
        </div>

        <nav aria-label="Project sections" className="mb-6 flex flex-wrap gap-[5px] border-b border-border">
          {PROJECT_SECTIONS.map((option) => (
            <button
              key={option}
              type="button"
              aria-current={option === section ? "page" : undefined}
              onClick={() => onNavigate(projectPath(project.projectId, option))}
              className="flex items-center gap-[9px] rounded-none border-b-2 border-transparent px-[14px] py-[11px] text-sm leading-[1.45] text-row-meta transition-colors hover:bg-hover hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand motion-reduce:transition-none aria-[current=page]:border-brand-strong aria-[current=page]:bg-transparent aria-[current=page]:text-scope-text-active aria-[current=page]:hover:bg-transparent max-gallery:px-[7px] max-gallery:py-[10px]"
            >
              {SECTION_LABELS[option]}
            </button>
          ))}
        </nav>

        {section === "overview" ? (
          <div>
            <div className="mb-[22px]">
              <SessionStartComposer scope={scope} projects={projectOption} fixedProjectId={project.projectId} onStart={onStart} onOpen={onOpenStarted} offline={offline} />
            </div>
            <nav aria-label="Sessions by status" className="my-[19px] flex flex-wrap gap-2.5 max-gallery:gap-[5px]">
              {SUMMARY_FILTERS.filter(({ filter }) => filter !== "failed" || counts.failed > 0).map(({ filter, status }) => (
                <button
                  key={filter}
                  type="button"
                  data-status-count={filter}
                  onClick={() => showSessions(filter)}
                  className="flex flex-1 items-center justify-between gap-[9px] rounded-[9px] border border-border p-[14px] text-left text-sm leading-[1.45] text-foreground transition-colors hover:bg-hover hover:status-on-hover focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none max-gallery:gap-1.5 max-gallery:p-[9px]"
                >
                  <SessionStatus status={status} label={sessionFilterLabel(filter)} iconClassName="max-gallery:hidden" live={counts[filter] > 0} />
                  <strong className="shrink-0 text-20 font-semibold leading-[1.45] tabular-nums">{counts[filter]}</strong>
                </button>
              ))}
            </nav>
            {overview.waiting.length > 0 ? (
              <section aria-labelledby="project-waiting-heading">
                <ProjectHeading id="project-waiting-heading" title="Waiting for you" />
                <ProjectSessionLinks entries={overview.waiting} onOpen={onOpenChat} />
              </section>
            ) : null}
            <section aria-labelledby="project-recent-heading">
              <ProjectHeading
                id="project-recent-heading"
                title="Recent sessions"
                action={sessions.length > 0 ? (
                  <button type="button" className={cn(PROJECT_PLAIN_BUTTON, "tabular-nums")} onClick={() => showSessions("all")}>View all {counts.all}</button>
                ) : null}
              />
              {sessions.length === 0 ? <p className={EMPTY_NOTE}>No sessions in this project yet.</p> : null}
              {sessions.length > 0 && overview.recent.length === 0 ? <p className={EMPTY_NOTE}>Every session in this project is waiting for you.</p> : null}
              {overview.recent.length > 0 ? <ProjectSessionLinks entries={overview.recent} onOpen={onOpenChat} /> : null}
            </section>
            {stacks.length > 0 ? (
              <section aria-labelledby="project-stacks-heading">
                <ProjectHeading id="project-stacks-heading" title="Stacks" />
                <ul className="flex flex-col">
                  {stacks.map((stack) => (
                    <li key={stack.stackId} className="flex min-w-0">
                      <button type="button" className={PROJECT_LINK_ROW} onClick={() => onNavigate(stackPath(stack.stackId))}>
                        <WorkspaceIcon name="layers" className="size-4 text-muted-foreground" />
                        <span className="min-w-0 truncate">{stack.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        ) : null}

        {section === "sessions" ? (
          <SessionList scope={scope} sessions={sessions} nowMs={nowMs} onOpenChat={onOpenChat} />
        ) : null}

        {section === "changes" ? (
          <ProjectChanges mainPath={project.localPath} sessions={sessions} homeDir={homeDir} fileChanges={fileChanges} onOpenSession={onOpenChat} onReviewChanges={onReviewChanges} />
        ) : null}
    </WorkspacePageFrame>
  )
}

export function ProjectPage({ projectId, section }: { projectId: string; section: ProjectSection }) {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()
  const data = useKannaStateStore((store) => store.sidebarData)
  const nowMs = useNow(30_000)
  const starter = useSessionStarter()
  const localProjects = state.localProjects
  const project = useMemo(
    () => projectOptions(data, localProjects).find((candidate) => candidate.projectId === projectId) ?? null,
    [data, localProjects, projectId],
  )
  const allSessions = sessionIndexOf(data).sessions
  const sessions = useMemo(() => (project ? sessionsInProject(allSessions, projectId) : NO_SESSIONS), [allSessions, project, projectId])
  const stacks = useMemo(
    () => data.stacks.filter((stack) => stack.projectIds.includes(projectId)).map((stack) => ({ stackId: stack.id, title: stack.title })),
    [data.stacks, projectId],
  )
  const fileChanges = useProjectFileChanges(state.socket, projectId, project?.localPath ?? "", sessions, section === "changes" && project !== null)

  const offline = state.connectionStatus !== "connected"
  if (offline && !project) return <LocalProjectsPage />
  if (!project) {
    return (
      <WorkspacePageFrame crumbs={MISSING_PROJECT_CRUMBS}>
        <div className="mt-9 flex flex-col items-start gap-3 max-gallery:mt-5">
          <h1 className={PAGE_TITLE_CLASS}>This project is not saved in Kanna</h1>
          <p className={PAGE_NOTE_CLASS}>It may have been hidden or removed, or the link points at another machine. Its sessions and files were not changed.</p>
          <Button variant="outline" onClick={() => {
            navigate(PROJECTS_PATH)
          }}>Back to Projects</Button>
        </div>
      </WorkspacePageFrame>
    )
  }

  return (
    <ProjectView
      project={project}
      section={section}
      sessions={sessions}
      stacks={stacks}
      nowMs={nowMs}
      onNavigate={(path) => {
        navigate(path)
      }}
      onOpenChat={(chatId) => {
        navigate(chatPath(chatId))
      }}
      onStart={starter.start}
      onOpenStarted={starter.open}
      onReviewChanges={(chatId) => {
        useRightSidebarStore.getState().show(projectId)
        navigate(chatPath(chatId))
      }}
      onToggleStar={() => toggleProjectStar(state.socket, projectId, !project.starred)}
      homeDir={state.localProjects?.machine.homeDir ?? ""}
      offline={offline}
      fileChanges={fileChanges}
    />
  )
}
