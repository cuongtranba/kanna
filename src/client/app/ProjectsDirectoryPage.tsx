import { useEffect, useMemo, useRef, type KeyboardEvent } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { Button } from "#client/components/ui/button.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import type { WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { useProjectsDirectoryStore } from "#client/stores/projectsDirectoryStore.ts"
import { NEW_PROJECT_FOCUS_IDENTITY, NewProjectModal } from "#client/components/NewProjectModal.tsx"
import { FOCUS_IDENTITY_ATTRIBUTE } from "#client/lib/focusOverlay.ts"
import { CREATE_PROJECT_KEY, openProjectKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import { projectPath, stackPath } from "#client/lib/paneTree/index.ts"
import { surfaceCommandError } from "#client/lib/commandFeedback.ts"
import { shortenHomePath } from "#client/lib/pathUtils.ts"
import { NO_PROJECT_ACTIVITY, projectActivityById, projectOptions, sessionIndexOf } from "#client/lib/sessionIndex.ts"
import { useNow } from "#client/hooks/useNow.ts"
import { useKannaSidebarStore } from "#client/stores/kannaSidebarStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { runPendingAction } from "#client/stores/pendingActionsStore.ts"
import { useKannaSocketInstance } from "#client/app/KannaSocketProvider.tsx"
import { LocalProjectsPage } from "#client/app/LocalProjectsPage.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { WorkspacePageFrame } from "#client/app/WorkspacePageFrame.tsx"
import { PAGE_PRIMARY_ACTION_CLASS, PAGE_TITLE_CLASS } from "#client/app/PageHeader.tsx"
import { ProjectCard } from "#client/app/projects/ProjectCard.tsx"
import { DirectorySectionHeading, DiscoveredRow, EMPTY_NOTE, ProjectListRow, QUIET_BUTTON, StackRow } from "#client/app/projects/directoryRows.tsx"
import type { DirectoryProject } from "#client/app/projects/directoryProject.ts"
import { useProjectsLayoutStore } from "#client/app/projects/projectsLayoutStore.ts"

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

const RESULT_SELECTOR = "[data-directory-result]"

const PROJECTS_CRUMBS: readonly WorkspaceCrumb[] = [{ label: "Projects", icon: "folder" }]

function matchesQuery(query: string, fields: readonly string[]): boolean {
  return query === "" || fields.some((field) => field.toLowerCase().includes(query))
}

function emptyProjectsNote(filtering: boolean): string {
  return filtering ? "No matching projects." : "No projects yet. Add one with New project, or open a folder discovered below."
}

export function ProjectsDirectoryView({ projects, discovered, stacks, onNavigate, onOpenDiscovered, onAddProject, onImportSessions, onCreateStack, nowMs, homeDir = "", offline = false }: ProjectsDirectoryViewProps) {
  const rawQuery = useProjectsDirectoryStore((store) => store.query)
  const setQuery = useProjectsDirectoryStore((store) => store.setQuery)
  const layout = useProjectsLayoutStore((store) => store.layout)
  const toggleLayout = useProjectsLayoutStore((store) => store.toggleLayout)
  const stacksFocusPending = useProjectsDirectoryStore((store) => store.stacksFocusPending)
  const stacksFocused = useProjectsDirectoryStore((store) => store.stacksFocused)
  const resultsRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const stacksHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const query = rawQuery.trim().toLowerCase()
  const filtering = query !== ""

  const openDiscovered = (localPath: string) => {
    if (offline) return
    runPendingAction(openProjectKey(localPath), async () => {
      const projectId = await onOpenDiscovered(localPath)
      if (projectId) onNavigate(projectPath(projectId))
    })
  }
  const openProject = (projectId: string) => onNavigate(projectPath(projectId))
  const openStack = (stackId: string) => onNavigate(stackPath(stackId))
  const describe = (localPath: string) => shortenHomePath(localPath, homeDir)

  const shownProjects = projects.filter((project) => matchesQuery(query, [project.label, project.localPath, describe(project.localPath)]))
  const shownStacks = stacks.filter((stack) => matchesQuery(query, [stack.title, ...stack.memberLabels]))
  const shownDiscovered = discovered.filter((entry) => matchesQuery(query, [entry.title, entry.localPath, describe(entry.localPath)]))
  const openFirstMatch = () => {
    const project = shownProjects[0]
    if (project) return openProject(project.projectId)
    const stack = shownStacks[0]
    if (stack) return openStack(stack.stackId)
    const folder = shownDiscovered[0]
    if (folder) openDiscovered(folder.localPath)
  }

  const walkResults = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
    const rows = [...(resultsRef.current?.querySelectorAll<HTMLElement>(RESULT_SELECTOR) ?? [])].filter((row) => !row.hasAttribute("disabled"))
    if (rows.length === 0) return
    event.preventDefault()
    const current = rows.findIndex((row) => row === event.currentTarget)
    const next = event.key === "ArrowDown" ? Math.min(current + 1, rows.length - 1) : current - 1
    if (next >= 0) rows[next]?.focus()
  }

  useEffect(() => {
    if (!stacksFocusPending || !stacksHeadingRef.current) return
    stacksHeadingRef.current.focus()
    stacksFocused()
  }, [stacksFocusPending, stacksFocused])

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
    <WorkspacePageFrame offline={offline} crumbs={PROJECTS_CRUMBS} endPadding={false}>
      <div className="mt-9 mb-[21px] flex flex-wrap items-center gap-[9px] max-gallery:mt-5">
        <h1 className={PAGE_TITLE_CLASS}>Projects</h1>
        <Button variant="ghost" size="none" aria-pressed={layout === "list"} onClick={toggleLayout} className={`ml-auto ${QUIET_BUTTON}`}>List</Button>
        <Button size="none" disabled={offline} onClick={onAddProject} className={PAGE_PRIMARY_ACTION_CLASS} {...{ [FOCUS_IDENTITY_ATTRIBUTE]: NEW_PROJECT_FOCUS_IDENTITY }}>
          <WorkspaceIcon name="plus" />
          New project
        </Button>
      </div>

      <label className="mb-3 flex items-center gap-[9px] rounded-[10px] bg-field px-3 text-foreground focus-within:outline-1 focus-within:outline-palette-focus">
        <WorkspaceIcon name="search" />
        <input
          type="search"
          value={rawQuery}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleSearchKey}
          aria-label="Search projects, stacks and folders"
          aria-describedby="directory-search-hint"
          placeholder="Find a project…"
          ref={searchRef}
          className="m-0 min-w-0 flex-1 border-0 bg-transparent py-3 text-sm leading-[20.3px] text-foreground outline-none placeholder:text-placeholder [&::-webkit-search-cancel-button]:appearance-none"
        />
        {rawQuery === "" ? null : (
          <button
            type="button"
            aria-label="Clear search"
            className="-mr-1 grid size-7 shrink-0 place-items-center rounded-[7px] text-muted-foreground hover:bg-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"
            onClick={clearSearch}
          >
            <WorkspaceIcon name="close" className="size-4" />
          </button>
        )}
        <span id="directory-search-hint" className="sr-only">Arrow keys move through the matches. Enter opens the first one. Escape clears the search.</span>
      </label>

      <div ref={resultsRef}>
        <section aria-labelledby="directory-saved-heading">
        <h2 id="directory-saved-heading" className="sr-only">Saved</h2>
        {layout === "gallery" ? (
          <div className="mt-[13px] mb-10 grid grid-cols-2 gap-[19px] max-gallery:grid-cols-1">
            {shownProjects.length === 0 ? <p className={EMPTY_NOTE}>{emptyProjectsNote(filtering)}</p> : null}
            {shownProjects.map((project) => (
              <ProjectCard key={project.projectId} project={project} description={describe(project.localPath)} nowMs={nowMs} onOpen={openProject} onKeyDown={walkResults} />
            ))}
          </div>
        ) : (
          <div className="mt-[13px] mb-10">
            {shownProjects.length === 0 ? <p className={EMPTY_NOTE}>{emptyProjectsNote(filtering)}</p> : null}
            {shownProjects.map((project) => (
              <ProjectListRow key={project.projectId} project={project} description={describe(project.localPath)} nowMs={nowMs} onOpen={openProject} onKeyDown={walkResults} />
            ))}
          </div>
        )}
        </section>

        {filtering && shownStacks.length === 0 ? null : (
          <section aria-labelledby="directory-stacks-heading">
            <DirectorySectionHeading id="directory-stacks-heading" title="Stacks" headingRef={stacksHeadingRef}>
              <Button variant="ghost" size="none" disabled={offline} onClick={onCreateStack} className={QUIET_BUTTON}>New stack</Button>
            </DirectorySectionHeading>
            {shownStacks.length === 0 ? <p className={EMPTY_NOTE}>No stacks yet. A stack runs one session across several projects.</p> : null}
            {shownStacks.map((stack) => (
              <StackRow key={stack.stackId} stackId={stack.stackId} title={stack.title} memberLabels={stack.memberLabels} onOpen={openStack} onKeyDown={walkResults} />
            ))}
          </section>
        )}

        {filtering && shownDiscovered.length === 0 ? null : (
          <section aria-labelledby="directory-discovered-heading">
            <DirectorySectionHeading id="directory-discovered-heading" title="Discovered on this machine">
              <Button variant="ghost" size="none" disabled={offline} onClick={onImportSessions} className={QUIET_BUTTON}>Import Claude sessions</Button>
            </DirectorySectionHeading>
            <p className="m-0 mb-1.5 text-sm leading-[1.65] text-muted-foreground">
              {shownDiscovered.length === 0 ? "No other folders with agent history. Import Claude sessions to bring in past work." : "Folders with agent history that Kanna has not saved yet. Opening one saves it."}
            </p>
            {shownDiscovered.map((entry) => (
              <DiscoveredRow key={entry.localPath} localPath={entry.localPath} title={entry.title} description={describe(entry.localPath)} offline={offline} onOpen={openDiscovered} onKeyDown={walkResults} />
            ))}
          </section>
        )}
      </div>
    </WorkspacePageFrame>
  )
}

export function ProjectsDirectoryPage() {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()
  const socket = useKannaSocketInstance()
  const data = useKannaStateStore((store) => store.sidebarData)
  const addProjectModalOpen = useKannaStateStore((store) => store.addProjectModalOpen)
  const setAddProjectModalOpen = useKannaStateStore((store) => store.setAddProjectModalOpen)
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
        onAddProject={() => setAddProjectModalOpen(true)}
        onImportSessions={() => useKannaSidebarStore.getState().setImportDialogOpen(true)}
        onCreateStack={() => {
          const sidebar = useKannaSidebarStore.getState()
          sidebar.setRailView("projects")
          sidebar.openStackCreatePanel()
          useKannaStateStore.getState().setSidebarOpen(true)
        }}
      />
      <NewProjectModal
        open={addProjectModalOpen}
        onOpenChange={setAddProjectModalOpen}
        onConfirm={(project) => {
          runPendingAction(CREATE_PROJECT_KEY, () => state.handleCreateProject(project))
        }}
      />
    </>
  )
}
