import { useMemo } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { Download, Folder, FolderSearch, Layers, Plus, Star } from "lucide-react"
import { Button } from "../components/ui/button"
import { NewProjectModal } from "../components/NewProjectModal"
import { CREATE_PROJECT_KEY, openProjectKey } from "../components/chat-ui/sidebar/sidebarPendingActions"
import { projectPath, stackPath } from "../lib/paneTree"
import { surfaceCommandError } from "../lib/commandFeedback"
import { shortenHomePath } from "../lib/pathUtils"
import { projectOptions, sessionIndexOf } from "../lib/sessionIndex"
import { useKannaSidebarStore } from "../stores/kannaSidebarStore"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { runPendingAction, usePendingAction } from "../stores/pendingActionsStore"
import { useKannaSocketInstance } from "./KannaSocketProvider"
import { LocalProjectsPage } from "./LocalProjectsPage"
import type { KannaState } from "./useKannaState"

export interface DirectoryProject {
  projectId: string
  label: string
  localPath: string
  starred: boolean
  sessionCount: number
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
  homeDir?: string
}

const ROW = "flex w-full min-w-0 items-center gap-3 px-2 py-2.5 text-left hover:bg-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"

function DiscoveredRow({ localPath, title, homeDir, onOpen }: { localPath: string; title: string; homeDir: string; onOpen: (localPath: string) => void }) {
  const opening = usePendingAction(openProjectKey(localPath))
  return (
    <button type="button" className={ROW} aria-busy={opening || undefined} disabled={opening} onClick={() => onOpen(localPath)}>
      <FolderSearch aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm font-medium text-foreground">{title}</span>
        <span className="truncate font-mono text-xs text-muted-foreground">{shortenHomePath(localPath, homeDir)}</span>
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">{opening ? "Opening…" : "Open"}</span>
    </button>
  )
}

export function ProjectsDirectoryView({ projects, discovered, stacks, onNavigate, onOpenDiscovered, onAddProject, onImportSessions, onCreateStack, homeDir = "" }: ProjectsDirectoryViewProps) {
  const openDiscovered = (localPath: string) => {
    runPendingAction(openProjectKey(localPath), async () => {
      const projectId = await onOpenDiscovered(localPath)
      if (projectId) onNavigate(projectPath(projectId))
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
      <div className="mx-auto w-full max-w-[880px] px-4 pb-16 pt-10 md:px-8 md:pt-14">
        <header className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Projects</h1>
            <p className="mt-1 text-sm text-muted-foreground">Folders Kanna works in, and stacks that group them.</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button size="sm" onClick={onAddProject} className="gap-1.5"><Plus aria-hidden className="size-4" />Add project</Button>
            <Button size="sm" variant="outline" onClick={onCreateStack} className="gap-1.5"><Layers aria-hidden className="size-4" />New stack</Button>
            <Button size="sm" variant="ghost" onClick={onImportSessions} className="gap-1.5"><Download aria-hidden className="size-4" />Import Claude sessions</Button>
          </div>
        </header>

        <section aria-labelledby="directory-saved-heading">
          <h2 id="directory-saved-heading" className="mb-2 text-base font-medium text-foreground">Saved</h2>
          {projects.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No saved projects yet. Add one, or open a folder discovered below.</p>
          ) : (
            <ul className="divide-y divide-border">
              {projects.map((project) => (
                <li key={project.projectId}>
                  <button type="button" className={ROW} onClick={() => onNavigate(projectPath(project.projectId))}>
                    <Folder aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">{project.label}</span>
                        {project.starred ? <Star aria-label="Starred" className="size-3 shrink-0 fill-current text-muted-foreground" /> : null}
                      </span>
                      <span className="truncate font-mono text-xs text-muted-foreground">{shortenHomePath(project.localPath, homeDir)}</span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{project.sessionCount} {project.sessionCount === 1 ? "session" : "sessions"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="directory-stacks-heading" className="mt-10">
          <h2 id="directory-stacks-heading" className="mb-2 text-base font-medium text-foreground">Stacks</h2>
          {stacks.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No stacks yet. A stack runs one session across several projects.</p>
          ) : (
            <ul className="divide-y divide-border">
              {stacks.map((stack) => (
                <li key={stack.stackId}>
                  <button type="button" className={ROW} onClick={() => onNavigate(stackPath(stack.stackId))}>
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

        {discovered.length > 0 ? (
          <section aria-labelledby="directory-discovered-heading" className="mt-10">
            <h2 id="directory-discovered-heading" className="text-base font-medium text-foreground">Discovered on this machine</h2>
            <p className="mb-2 mt-1 text-xs text-muted-foreground">Folders with agent history that Kanna has not saved yet. Opening one saves it.</p>
            <ul className="divide-y divide-border">
              {discovered.map((entry) => (
                <li key={entry.localPath}><DiscoveredRow localPath={entry.localPath} title={entry.title} homeDir={homeDir} onOpen={openDiscovered} /></li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  )
}

export function ProjectsDirectoryPage() {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()
  const socket = useKannaSocketInstance()
  const data = useKannaStateStore((store) => store.sidebarData)
  const sessions = sessionIndexOf(data).sessions
  const projects = useMemo(() => {
    const counts = new Map<string, number>()
    for (const entry of sessions) counts.set(entry.owner.projectId, (counts.get(entry.owner.projectId) ?? 0) + 1)
    return projectOptions(data).map((option) => ({ ...option, sessionCount: counts.get(option.projectId) ?? 0 }))
  }, [data, sessions])
  const labels = useMemo(() => new Map(projects.map((project) => [project.projectId, project.label])), [projects])
  const stacks = useMemo(
    () => data.stacks.map((stack) => ({ stackId: stack.id, title: stack.title, memberLabels: stack.projectIds.map((id) => labels.get(id) ?? id) })),
    [data.stacks, labels],
  )
  const discovered = useMemo(() => {
    const saved = new Set(projects.map((project) => project.localPath))
    return (state.localProjects?.projects ?? []).filter((entry) => entry.source === "discovered" && !saved.has(entry.localPath))
  }, [projects, state.localProjects])

  if (state.connectionStatus !== "connected") return <LocalProjectsPage />

  return (
    <>
      <ProjectsDirectoryView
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
