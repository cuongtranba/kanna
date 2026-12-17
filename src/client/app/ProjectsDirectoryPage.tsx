import { useMemo, useRef, type KeyboardEvent } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { Download, Folder, FolderSearch, Layers, Plus, Search, Star, X } from "lucide-react"
import { Button } from "../components/ui/button"
import { Input } from "../components/ui/input"
import { useProjectsDirectoryStore } from "../stores/projectsDirectoryStore"
import { NewProjectModal } from "../components/NewProjectModal"
import { CREATE_PROJECT_KEY, openProjectKey } from "../components/chat-ui/sidebar/sidebarPendingActions"
import { projectPath, stackPath } from "../lib/paneTree"
import { surfaceCommandError } from "../lib/commandFeedback"
import { shortenHomePath } from "../lib/pathUtils"
import { NO_PROJECT_ACTIVITY, projectActivityById, projectOptions, sessionIndexOf, type ProjectActivity } from "../lib/sessionIndex"
import { formatSidebarAgeLabel } from "../lib/formatters"
import { statusToneClass } from "../lib/statusLabel"
import { useNow } from "../hooks/useNow"
import { cn } from "../lib/utils"
import { useKannaSidebarStore } from "../stores/kannaSidebarStore"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { runPendingAction, usePendingAction } from "../stores/pendingActionsStore"
import { useKannaSocketInstance } from "./KannaSocketProvider"
import { LocalProjectsPage } from "./LocalProjectsPage"
import type { KannaState } from "./useKannaState"
import { WorkspacePageFrame } from "./WorkspacePageFrame"
import { StateMarkLabel } from "../components/ui/state-mark"

export interface DirectoryProject {
  projectId: string
  label: string
  localPath: string
  starred: boolean
  activity: ProjectActivity
  folderMissing?: boolean
}

export interface ProjectsDirectoryViewProps {
  projects: readonly DirectoryProject[]
  discovered: ReadonlyArray<{ localPath: string; title: string }>
  stacks: ReadonlyArray<{ stackId: string; title: string; memberLabels: readonly string[] }>
  onNavigate: (path: string) => void
  onOpenDiscovered: (localPath: string) => Promise<string | null>
  onAddProject: () => void
  onImportSessions: () => void
  onCreateStack: () => void
  nowMs: number
  homeDir?: string
  offline?: boolean
}

const PROJECT_ROW = "grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-2 py-2.5 text-left hover:bg-muted/40 sm:grid-cols-[auto_minmax(0,1fr)_auto] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"

const ROW = "flex w-full min-w-0 items-center gap-3 px-2 py-2.5 text-left hover:bg-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"

const RESULT_SELECTOR = "[data-directory-result]"

function lastActivityLabel(at: number, nowMs: number): string {
  const age = formatSidebarAgeLabel(at, nowMs)
  return age === "now" ? "Active now" : `Active ${age} ago`
}

function ProjectActivitySummary({ activity, nowMs }: { activity: ProjectActivity; nowMs: number }) {
  if (activity.lastActivityAt === null) {
    return <span className="text-xs text-muted-foreground">No sessions yet</span>
  }
  const { counts } = activity
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
      {counts.needs_you > 0 ? <span className={cn("shrink-0 font-medium", statusToneClass("attention"))}>{counts.needs_you} waiting</span> : null}
      {counts.running > 0 ? <span className={cn("shrink-0 font-medium", statusToneClass("active"))}>{counts.running} running</span> : null}
      <span className="shrink-0">{counts.all} {counts.all === 1 ? "session" : "sessions"}</span>
      <span className="shrink-0">{lastActivityLabel(activity.lastActivityAt, nowMs)}</span>
    </span>
  )
}

function discoveredActionLabel(opening: boolean, offline: boolean): string {
  if (opening) return "Opening…"
  if (offline) return "Unavailable while reconnecting"
  return "Open"
}

function matchesQuery(query: string, fields: readonly string[]): boolean {
  return query === "" || fields.some((field) => field.toLowerCase().includes(query))
}

function DiscoveredRow({ localPath, title, homeDir, offline, onOpen, onKeyDown }: { localPath: string; title: string; homeDir: string; offline: boolean; onOpen: (localPath: string) => void; onKeyDown: (event: KeyboardEvent<HTMLElement>) => void }) {
  const opening = usePendingAction(openProjectKey(localPath))
  return (
    <button type="button" data-directory-result={`folder:${localPath}`} className={ROW} aria-busy={opening || undefined} disabled={opening || offline} onKeyDown={onKeyDown} onClick={() => onOpen(localPath)}>
      <FolderSearch aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm font-medium text-foreground">{title}</span>
        <span className="truncate font-mono text-xs text-muted-foreground">{shortenHomePath(localPath, homeDir)}</span>
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">{discoveredActionLabel(opening, offline)}</span>
    </button>
  )
}

export function ProjectsDirectoryView({ projects, discovered, stacks, onNavigate, onOpenDiscovered, onAddProject, onImportSessions, onCreateStack, nowMs, homeDir = "", offline = false }: ProjectsDirectoryViewProps) {
  const rawQuery = useProjectsDirectoryStore((store) => store.query)
  const setQuery = useProjectsDirectoryStore((store) => store.setQuery)
  const resultsRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const query = rawQuery.trim().toLowerCase()
  const filtering = query !== ""

  const openDiscovered = (localPath: string) => {
    if (offline) return
    runPendingAction(openProjectKey(localPath), async () => {
      const projectId = await onOpenDiscovered(localPath)
      if (projectId) onNavigate(projectPath(projectId))
    })
  }

  const shownProjects = projects.filter((project) => matchesQuery(query, [project.label, project.localPath, shortenHomePath(project.localPath, homeDir)]))
  const shownStacks = stacks.filter((stack) => matchesQuery(query, [stack.title, ...stack.memberLabels]))
  const shownDiscovered = discovered.filter((entry) => matchesQuery(query, [entry.title, entry.localPath, shortenHomePath(entry.localPath, homeDir)]))
  const openFirstMatch = () => {
    const project = shownProjects[0]
    if (project) return onNavigate(projectPath(project.projectId))
    const stack = shownStacks[0]
    if (stack) return onNavigate(stackPath(stack.stackId))
    const folder = shownDiscovered[0]
    if (folder) openDiscovered(folder.localPath)
  }
  const nothingMatches = filtering && shownProjects.length === 0 && shownStacks.length === 0 && shownDiscovered.length === 0

  const walkResults = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
    const rows = [...(resultsRef.current?.querySelectorAll<HTMLElement>(RESULT_SELECTOR) ?? [])].filter((row) => !row.hasAttribute("disabled"))
    if (rows.length === 0) return
    event.preventDefault()
    const current = rows.findIndex((row) => row === event.currentTarget)
    const next = event.key === "ArrowDown" ? Math.min(current + 1, rows.length - 1) : current - 1
    if (next >= 0) rows[next]?.focus()
  }

  const clearSearch = () => {
    setQuery("")
    searchRef.current?.focus()
  }

  const handleSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault()
      openFirstMatch()
      return
    }
    if (event.key === "Escape" && rawQuery !== "") {
      event.preventDefault()
      setQuery("")
      return
    }
    walkResults(event)
  }

  return (
    <WorkspacePageFrame offline={offline}>
        <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Projects</h1>
            <p className="mt-1 text-sm text-muted-foreground">Folders Kanna works in, and stacks that group them.</p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Button size="sm" disabled={offline} onClick={onAddProject} className="gap-1.5"><Plus aria-hidden className="size-4" />Add project</Button>
            <Button size="sm" variant="outline" disabled={offline} onClick={onCreateStack} className="gap-1.5"><Layers aria-hidden className="size-4" />New stack</Button>
            <Button size="sm" variant="ghost" disabled={offline} onClick={onImportSessions} className="gap-1.5"><Download aria-hidden className="size-4" />Import Claude sessions</Button>
          </div>
        </header>

        <div className="relative mb-8">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={rawQuery}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleSearchKey}
            aria-label="Search projects, stacks and folders"
            aria-describedby="directory-search-hint"
            placeholder="Search by name or path"
            ref={searchRef}
            className="h-11 pl-9 pr-11 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {rawQuery === "" ? null : (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              onClick={clearSearch}
            >
              <X aria-hidden className="size-4" />
            </Button>
          )}
          <p id="directory-search-hint" className="sr-only">Arrow keys move through the matches. Enter opens the first one. Escape clears the search.</p>
        </div>

        {nothingMatches ? (
          <p className="py-4 text-sm text-muted-foreground">Nothing matches “{rawQuery.trim()}”. Search covers project names, folder paths and stacks.</p>
        ) : null}

        <div ref={resultsRef}>

        {filtering && shownProjects.length === 0 ? null : (
        <section aria-labelledby="directory-saved-heading">
          <h2 id="directory-saved-heading" className="mb-2 text-base font-medium text-foreground">Saved</h2>
          {shownProjects.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No saved projects yet. Add one, or open a folder discovered below.</p>
          ) : (
            <ul className="divide-y divide-border">
              {shownProjects.map((project) => (
                <li key={project.projectId}>
                  <button type="button" data-directory-result={`project:${project.projectId}`} className={PROJECT_ROW} onKeyDown={walkResults} onClick={() => onNavigate(projectPath(project.projectId))}>
                    <Folder aria-hidden className="size-4 shrink-0 self-center text-muted-foreground" />
                    <span className="grid min-w-0 gap-0.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">{project.label}</span>
                        {project.starred ? <Star aria-label="Starred" className="size-3 shrink-0 fill-current text-muted-foreground" /> : null}
                        {project.folderMissing ? <StateMarkLabel tone="attention" label="Folder missing" className="shrink-0" /> : null}
                      </span>
                      <span className="truncate font-mono text-xs text-muted-foreground">{shortenHomePath(project.localPath, homeDir)}</span>
                    </span>
                    <span data-project-activity className="col-start-2 min-w-0 sm:col-start-3 sm:row-start-1 sm:justify-self-end sm:self-center">
                      <ProjectActivitySummary activity={project.activity} nowMs={nowMs} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        )}

        {filtering && shownStacks.length === 0 ? null : (
        <section aria-labelledby="directory-stacks-heading" className="mt-10">
          <h2 id="directory-stacks-heading" className="mb-2 text-base font-medium text-foreground">Stacks</h2>
          {shownStacks.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No stacks yet. A stack runs one session across several projects.</p>
          ) : (
            <ul className="divide-y divide-border">
              {shownStacks.map((stack) => (
                <li key={stack.stackId}>
                  <button type="button" data-directory-result={`stack:${stack.stackId}`} className={ROW} onKeyDown={walkResults} onClick={() => onNavigate(stackPath(stack.stackId))}>
                    <Layers aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="truncate text-sm font-medium text-foreground">{stack.title}</span>
                      <span className="truncate text-xs text-muted-foreground">{stack.memberLabels.join(", ")}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        )}

        {shownDiscovered.length > 0 ? (
          <section aria-labelledby="directory-discovered-heading" className="mt-10">
            <h2 id="directory-discovered-heading" className="text-base font-medium text-foreground">Discovered on this machine</h2>
            <p className="mb-2 mt-1 text-xs text-muted-foreground">Folders with agent history that Kanna has not saved yet. Opening one saves it.</p>
            <ul className="divide-y divide-border">
              {shownDiscovered.map((entry) => (
                <li key={entry.localPath}><DiscoveredRow localPath={entry.localPath} title={entry.title} homeDir={homeDir} offline={offline} onOpen={openDiscovered} onKeyDown={walkResults} /></li>
              ))}
            </ul>
          </section>
        ) : null}
        </div>
    </WorkspacePageFrame>
  )
}

export function ProjectsDirectoryPage() {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()
  const socket = useKannaSocketInstance()
  const data = useKannaStateStore((store) => store.sidebarData)
  const sessions = sessionIndexOf(data).sessions
  const localProjects = state.localProjects
  const nowMs = useNow(30_000)
  const projects = useMemo(() => {
    const activity = projectActivityById(sessions)
    return projectOptions(data, localProjects).map((option) => ({ ...option, activity: activity.get(option.projectId) ?? NO_PROJECT_ACTIVITY }))
  }, [data, localProjects, sessions])
  const labels = useMemo(() => new Map(projects.map((project) => [project.projectId, project.label])), [projects])
  const stacks = useMemo(
    () => data.stacks.map((stack) => ({ stackId: stack.id, title: stack.title, memberLabels: stack.projectIds.map((id) => labels.get(id) ?? id) })),
    [data.stacks, labels],
  )
  const discovered = useMemo(() => {
    const saved = new Set(projects.map((project) => project.localPath))
    return (localProjects?.projects ?? []).filter((entry) => entry.source === "discovered" && !saved.has(entry.localPath))
  }, [projects, localProjects])

  const offline = state.connectionStatus !== "connected"
  if (offline && projects.length === 0 && stacks.length === 0) return <LocalProjectsPage />

  return (
    <>
      <ProjectsDirectoryView
        offline={offline}
        nowMs={nowMs}
        projects={projects}
        discovered={discovered}
        stacks={stacks}
        homeDir={state.localProjects?.machine.homeDir ?? ""}
        onNavigate={(path) => {
          navigate(path)
        }}
        onOpenDiscovered={async (localPath) => {
          const result = await surfaceCommandError(() => socket.command({ type: "project.open", localPath }))
          return result?.projectId ?? null
        }}
        onAddProject={state.openAddProjectModal}
        onImportSessions={() => useKannaSidebarStore.getState().setImportDialogOpen(true)}
        onCreateStack={() => {
          const sidebar = useKannaSidebarStore.getState()
          sidebar.setRailView("projects")
          sidebar.openStackCreatePanel()
          useKannaStateStore.getState().setSidebarOpen(true)
        }}
      />
      <NewProjectModal
        open={state.addProjectModalOpen}
        onOpenChange={(open) => {
          if (open) state.openAddProjectModal()
          else state.closeAddProjectModal()
        }}
        onConfirm={(project) => {
          runPendingAction(CREATE_PROJECT_KEY, () => state.handleCreateProject(project))
        }}
      />
    </>
  )
}
