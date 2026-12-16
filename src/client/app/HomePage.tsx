import { useMemo } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { Download, FolderOpen, Plus } from "lucide-react"
import { Button } from "../components/ui/button"
import { useNow } from "../hooks/useNow"
import { chatPath, PROJECTS_PATH } from "../lib/paneTree"
import { countSessionsByFilter, projectOptions, sessionIndexOf, type ProjectOption, type SessionEntry } from "../lib/sessionIndex"
import { cn } from "../lib/utils"
import { useKannaSidebarStore } from "../stores/kannaSidebarStore"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { HOME_SCOPE, useSessionScopeStore } from "../stores/sessionScopeStore"
import { LocalProjectsPage } from "./LocalProjectsPage"
import { SessionList } from "./SessionList"
import { SessionStartComposer } from "./SessionStartComposer"
import type { KannaState } from "./useKannaState"
import { WorkspacePageFrame } from "./WorkspacePageFrame"
import { useSessionStarter } from "./useSessionStarter"

export interface HomeViewProps {
  sessions: readonly SessionEntry[]
  projects: readonly ProjectOption[]
  nowMs: number
  mutedChatIds?: ReadonlySet<string>
  focusStart?: boolean
  onOpenChat: (chatId: string) => void
  onStart: (projectId: string, content: string) => Promise<string>
  onOpenStarted: (projectId: string, chatId: string) => void
  onOpenProjects: () => void
  onCreateProject: () => void
  onImportSessions: () => void
  offline?: boolean
}

const EMPTY_MUTED_IDS: string[] = []

function greeting(nowMs: number): string {
  const hour = new Date(nowMs).getHours()
  if (hour < 5) return "Working late"
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
}

const LINK_CLASS = "rounded-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

export function HomeView({
  sessions,
  projects,
  nowMs,
  mutedChatIds,
  focusStart = false,
  onOpenChat,
  onStart,
  onOpenStarted,
  onOpenProjects,
  onCreateProject,
  onImportSessions,
  offline = false,
}: HomeViewProps) {
  const setFilter = useSessionScopeStore((state) => state.setFilter)
  const counts = useMemo(() => countSessionsByFilter(sessions), [sessions])

  return (
    <WorkspacePageFrame offline={offline}>
        <header className="mb-8">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{greeting(nowMs)}</h1>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-15 text-muted-foreground">
            {counts.needs_you > 0 ? (
              <button type="button" className={LINK_CLASS} onClick={() => setFilter(HOME_SCOPE, "needs_you")}>
                <span className="tabular-nums">{counts.needs_you}</span> waiting for you
              </button>
            ) : (
              <span>Nothing is waiting for you</span>
            )}
            <span aria-hidden>·</span>
            <button type="button" className={LINK_CLASS} onClick={() => setFilter(HOME_SCOPE, "running")}>
              <span className="tabular-nums">{counts.running}</span> running
            </button>
          </p>
        </header>

        {projects.length === 0 ? (
          <section aria-labelledby="home-empty-heading" className="rounded-2xl border border-border bg-card p-5">
            <h2 id="home-empty-heading" className="text-base font-medium text-foreground">Start with a project</h2>
            <p className="mt-1 text-sm text-muted-foreground">Kanna works inside a folder on this machine. Open one you already have, create a new one, or bring in your Claude Code history.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={onOpenProjects} className="gap-1.5"><FolderOpen aria-hidden className="size-4" />Open project</Button>
              <Button variant="outline" onClick={onCreateProject} className="gap-1.5"><Plus aria-hidden className="size-4" />Create project</Button>
              <Button variant="ghost" onClick={onImportSessions} className="gap-1.5"><Download aria-hidden className="size-4" />Import Claude sessions</Button>
            </div>
          </section>
        ) : (
          <SessionStartComposer scope={HOME_SCOPE} projects={projects} autoFocus={focusStart} onStart={onStart} onOpen={onOpenStarted} offline={offline} />
        )}

        <section aria-labelledby="home-sessions-heading" className="mt-10">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="home-sessions-heading" className="text-lg font-medium text-foreground">Sessions</h2>
            <button type="button" className={cn(LINK_CLASS, "shrink-0 text-sm text-muted-foreground")} onClick={onOpenProjects}>
              Projects
            </button>
          </div>
          <SessionList scope={HOME_SCOPE} sessions={sessions} nowMs={nowMs} mutedChatIds={mutedChatIds} onOpenChat={onOpenChat} />
        </section>
    </WorkspacePageFrame>
  )
}

export function HomePage() {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()
  const sidebarData = useKannaStateStore((store) => store.sidebarData)
  const sessions = useKannaStateStore((store) => sessionIndexOf(store.sidebarData).sessions)
  const mutedIds = useKannaStateStore((store) => store.pushConfig?.preferences.mutedChatIds ?? EMPTY_MUTED_IDS)
  const mutedChatIds = useMemo(() => new Set(mutedIds), [mutedIds])
  const localProjects = useKannaStateStore((store) => store.localProjects)
  const projects = useMemo(() => projectOptions(sidebarData, localProjects), [sidebarData, localProjects])
  const nowMs = useNow(30_000)
  const startRequested = useSessionScopeStore((store) => store.startRequested)
  const starter = useSessionStarter()

  const offline = state.connectionStatus !== "connected"
  if (offline && projects.length === 0) return <LocalProjectsPage />

  return (
    <HomeView
      offline={offline}
      sessions={sessions}
      projects={projects}
      nowMs={nowMs}
      mutedChatIds={mutedChatIds}
      focusStart={startRequested}
      onOpenChat={(chatId) => {
        navigate(chatPath(chatId))
      }}
      onStart={starter.start}
      onOpenStarted={starter.open}
      onOpenProjects={() => {
        navigate(PROJECTS_PATH)
      }}
      onCreateProject={() => {
        navigate(PROJECTS_PATH)
        state.openAddProjectModal()
      }}
      onImportSessions={() => useKannaSidebarStore.getState().setImportDialogOpen(true)}
    />
  )
}
