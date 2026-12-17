import { useMemo } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { FolderGit2, GitCompare, Layers, Plus, SquareKanban, Star } from "lucide-react"
import { Button } from "../components/ui/button"
import { useNow } from "../hooks/useNow"
import { chatPath, PROJECT_SECTIONS, PROJECTS_PATH, projectPath, stackPath, type ProjectSection } from "../lib/paneTree"
import { fileNameOfPath, shortenHomePath } from "../lib/pathUtils"
import { countSessionsByFilter, projectOptions, projectOverviewLists, sessionFilterLabel, sessionIndexOf, sessionsInProject, type ProjectOption, type SessionEntry, type SessionFilter } from "../lib/sessionIndex"
import { statusToneClass, type StatusTone } from "../lib/statusLabel"
import { cn } from "../lib/utils"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { runPendingAction, usePendingAction } from "../stores/pendingActionsStore"
import { useRightSidebarStore } from "../stores/rightSidebarStore"
import { projectScope, useSessionScopeStore } from "../stores/sessionScopeStore"
import { LocalProjectsPage } from "./LocalProjectsPage"
import { SessionList, SessionListRow } from "./SessionList"
import { SessionStartComposer } from "./SessionStartComposer"
import type { KannaState } from "./useKannaState"
import { WorkspacePageFrame } from "./WorkspacePageFrame"
import { useSessionStarter } from "./useSessionStarter"

export type { ProjectSection } from "../lib/paneTree"

const SECTION_LABELS: Readonly<Record<ProjectSection, string>> = { overview: "Overview", sessions: "Sessions", changes: "Changes" }
const OVERVIEW_RECENT_LIMIT = 5
const SUMMARY_FILTERS: ReadonlyArray<{ filter: Exclude<SessionFilter, "all">; tone: StatusTone }> = [
  { filter: "needs_you", tone: "attention" },
  { filter: "running", tone: "active" },
  { filter: "failed", tone: "destructive" },
  { filter: "idle", tone: "muted" },
]
const NO_SESSIONS: readonly SessionEntry[] = []

export interface ProjectViewProps {
  project: ProjectOption
  section: ProjectSection
  sessions: readonly SessionEntry[]
  stacks: ReadonlyArray<{ stackId: string; title: string }>
  nowMs: number
  onNavigate: (path: string) => void
  onOpenChat: (chatId: string) => void
  onStart: (projectId: string, content: string) => Promise<string>
  onOpenStarted: (projectId: string, chatId: string) => void
  onReviewChanges: (chatId: string) => void
  onToggleStar: () => Promise<void>
  homeDir?: string
  offline?: boolean
}

interface Checkout {
  path: string
  label: string
  isMain: boolean
  sessions: SessionEntry[]
}

export function checkoutsOf(mainPath: string, sessions: readonly SessionEntry[]): Checkout[] {
  const byPath = new Map<string, SessionEntry[]>([[mainPath, []]])
  for (const entry of sessions) {
    const path = entry.row.checkoutPath ?? mainPath
    byPath.set(path, [...(byPath.get(path) ?? []), entry])
  }
  return [...byPath.entries()]
    .map(([path, entries]) => ({ path, label: path === mainPath ? "Main checkout" : fileNameOfPath(path), isMain: path === mainPath, sessions: entries }))
    .sort((left, right) => Number(right.isMain) - Number(left.isMain) || left.path.localeCompare(right.path))
}

function starKey(projectId: string): string {
  return `project-star:${projectId}`
}

const LINK_ROW = "flex min-h-10 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm text-foreground hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"

export function ProjectView({ project, section, sessions, stacks, nowMs, onNavigate, onOpenChat, onStart, onOpenStarted, onReviewChanges, onToggleStar, homeDir = "", offline = false }: ProjectViewProps) {
  const counts = useMemo(() => countSessionsByFilter(sessions), [sessions])
  const overview = useMemo(() => projectOverviewLists(sessions, OVERVIEW_RECENT_LIMIT), [sessions])
  const setFilter = useSessionScopeStore((state) => state.setFilter)
  const requestComposerFocus = useSessionScopeStore((state) => state.requestComposerFocus)
  const starring = usePendingAction(starKey(project.projectId))
  const scope = projectScope(project.projectId)
  const projectOption = useMemo(() => [{ ...project }], [project])
  const showSessions = (filter: SessionFilter) => {
    setFilter(scope, filter)
    onNavigate(projectPath(project.projectId, "sessions"))
  }
  const startHere = () => {
    requestComposerFocus(project.projectId)
    if (section !== "overview") onNavigate(projectPath(project.projectId, "overview"))
  }
  const sessionRows = (entries: readonly SessionEntry[]) => (
    <ul className="divide-y divide-border">
      {entries.map((entry) => (
        <li key={entry.chatId}><SessionListRow entry={entry} nowMs={nowMs} muted={false} onOpen={onOpenChat} /></li>
      ))}
    </ul>
  )

  return (
    <WorkspacePageFrame offline={offline}>
        <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60">
            <nav aria-label="Breadcrumb">
              <ol className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <li className="shrink-0">
                  <button type="button" className="rounded-sm font-medium hover:text-foreground hover:underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" onClick={() => onNavigate(PROJECTS_PATH)}>Projects</button>
                </li>
                <li aria-hidden className="shrink-0">/</li>
                <li aria-current="page" className="min-w-0 truncate">{project.label}</li>
              </ol>
            </nav>
            <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight text-foreground">{project.label}</h1>
            <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{shortenHomePath(project.localPath, homeDir)}</p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button
              className="gap-1.5"
              variant="outline"
              size="sm"
              aria-pressed={project.starred}
              pending={starring}
              disabled={offline}
              onClick={() => runPendingAction(starKey(project.projectId), onToggleStar)}
            >
              <Star aria-hidden className={cn("size-4", project.starred ? "fill-current" : "")} />
              {project.starred ? "Starred" : "Star"}
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onNavigate(`/boards/${encodeURIComponent(project.projectId)}`)}>
              <SquareKanban aria-hidden className="size-4" />Boards
            </Button>
            <Button size="sm" variant={section === "overview" ? "outline" : "default"} className="gap-1.5" data-project-new-session onClick={startHere}>
              <Plus aria-hidden className="size-4" />New session
            </Button>
          </div>
        </header>

        <nav aria-label="Project sections" className="mb-6 flex gap-1 border-b border-border">
          {PROJECT_SECTIONS.map((option) => (
            <button
              key={option}
              type="button"
              aria-current={option === section ? "page" : undefined}
              onClick={() => onNavigate(projectPath(project.projectId, option))}
              className="-mb-px inline-flex min-h-10 items-center border-b-2 border-transparent px-3 text-sm text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:font-medium aria-[current=page]:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
            >
              {SECTION_LABELS[option]}
            </button>
          ))}
        </nav>

        {section === "overview" ? (
          <div className="flex flex-col gap-8">
            <SessionStartComposer scope={scope} projects={projectOption} fixedProjectId={project.projectId} onStart={onStart} onOpen={onOpenStarted} offline={offline} />
            <nav aria-label="Sessions by status" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SUMMARY_FILTERS.map(({ filter, tone }) => (
                <button
                  key={filter}
                  type="button"
                  data-status-count={filter}
                  onClick={() => showSessions(filter)}
                  className="flex min-h-14 min-w-0 flex-col items-start justify-center gap-0.5 rounded-lg border border-border px-3 py-2 text-left hover:bg-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                >
                  <span className="max-w-full truncate text-xs text-muted-foreground">{sessionFilterLabel(filter)}</span>
                  <span className={cn("text-lg font-semibold tabular-nums", counts[filter] > 0 ? statusToneClass(tone) : "text-muted-foreground")}>{counts[filter]}</span>
                </button>
              ))}
            </nav>
            {overview.waiting.length > 0 ? (
              <section aria-labelledby="project-waiting-heading">
                <h2 id="project-waiting-heading" className="mb-2 text-base font-medium text-foreground">Waiting for you</h2>
                {sessionRows(overview.waiting)}
              </section>
            ) : null}
            <section aria-labelledby="project-recent-heading">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h2 id="project-recent-heading" className="min-w-0 truncate text-base font-medium text-foreground">Recent sessions</h2>
                {sessions.length > 0 ? (
                  <Button variant="ghost" size="sm" className="shrink-0 tabular-nums" onClick={() => showSessions("all")}>View all {counts.all}</Button>
                ) : null}
              </div>
              {sessions.length === 0 ? <p className="py-4 text-sm text-muted-foreground">No sessions in this project yet.</p> : null}
              {sessions.length > 0 && overview.recent.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Every session in this project is waiting for you.</p> : null}
              {overview.recent.length > 0 ? sessionRows(overview.recent) : null}
            </section>
            {stacks.length > 0 ? (
              <section aria-labelledby="project-stacks-heading">
                <h2 id="project-stacks-heading" className="mb-2 text-base font-medium text-foreground">Stacks</h2>
                <ul className="flex flex-col">
                  {stacks.map((stack) => (
                    <li key={stack.stackId}>
                      <button type="button" className={LINK_ROW} onClick={() => onNavigate(stackPath(stack.stackId))}>
                        <Layers aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{stack.title}</span>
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
          <div className="flex flex-col gap-6">
            <p className="text-sm text-muted-foreground">Changes are reviewed inside a session, against the checkout that session works in. Pick the session whose checkout you want to inspect.</p>
            {checkoutsOf(project.localPath, sessions).map((checkout) => (
              <section key={checkout.path} data-checkout={checkout.path} aria-label={checkout.label} className="rounded-xl border border-border bg-card p-3">
                <div className="flex min-w-0 items-center gap-2">
                  <FolderGit2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <h2 className="min-w-0 truncate text-sm font-medium text-foreground">{checkout.label}</h2>
                  <span className="shrink-0 text-xs text-muted-foreground">{checkout.isMain ? "main" : "worktree"}</span>
                </div>
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{shortenHomePath(checkout.path, homeDir)}</p>
                {checkout.sessions.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">No session works in this checkout yet.</p>
                ) : (
                  <ul className="mt-2 flex flex-col">
                    {checkout.sessions.map((entry) => (
                      <li key={entry.chatId} className="flex min-w-0 items-center gap-2 py-1">
                        <span className="min-w-0 flex-1 truncate text-sm text-foreground">{entry.title}</span>
                        <Button variant="ghost" size="sm" className="shrink-0 gap-1.5" aria-label={`Review changes from ${entry.title}`} onClick={() => onReviewChanges(entry.chatId)}>
                          <GitCompare aria-hidden className="size-4" />Review changes
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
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

  const offline = state.connectionStatus !== "connected"
  if (offline && !project) return <LocalProjectsPage />
  if (!project) {
    return (
      <div className="mx-auto flex w-full max-w-[560px] flex-col items-start gap-3 px-6 pt-16">
        <h1 className="text-xl font-semibold text-foreground">This project is not saved in Kanna</h1>
        <p className="text-sm text-muted-foreground">It may have been hidden or removed, or the link points at another machine. Its sessions and files were not changed.</p>
        <Button variant="outline" onClick={() => {
          navigate(PROJECTS_PATH)
        }}>Back to Projects</Button>
      </div>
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
      onToggleStar={() => state.handleToggleProjectStar(projectId, !project.starred)}
      homeDir={state.localProjects?.machine.homeDir ?? ""}
      offline={offline}
    />
  )
}
