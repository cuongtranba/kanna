import { useMemo } from "react"
import type { ProjectRoute } from "#shared/commands/results/project.ts"
import { useNavigate, useOutletContext } from "react-router-dom"
import { Download } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { LandscapeCanvas } from "#client/components/workspace/LandscapeCanvas.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import type { WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { HOME_LANDSCAPE_SEED } from "#client/lib/landscape.ts"
import { useNow } from "#client/hooks/useNow.ts"
import { chatPath, PROJECTS_PATH } from "#client/lib/paneTree/index.ts"
import { countSessionsByFilter, projectOptions, sessionIndexOf, type ProjectOption, type SessionEntry } from "#client/lib/sessionIndex.ts"
import { useKannaSidebarStore } from "#client/stores/kannaSidebarStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { HOME_SCOPE, useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { LocalProjectsPage } from "#client/app/LocalProjectsPage.tsx"
import { SessionFilters, SessionRows } from "#client/app/SessionList.tsx"
import { SessionStartComposer } from "#client/app/SessionStartComposer.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { WorkspacePageFrame } from "#client/app/WorkspacePageFrame.tsx"
import { useSessionStarter, type SessionStarter } from "#client/app/useSessionStarter.ts"

export interface HomeViewProps {
  sessions: readonly SessionEntry[]
  projects: readonly ProjectOption[]
  nowMs: number
  mutedChatIds?: ReadonlySet<string>
  onOpenChat: (chatId: string) => void
  onRoute?: (message: string) => Promise<ProjectRoute>
  onStart: SessionStarter["start"]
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

const HOME_SESSIONS_HEADING_ID = "home-sessions-heading"

const HOME_CRUMBS: readonly WorkspaceCrumb[] = [{ label: "Home", icon: "home" }]

const HOME_ART = (
  <div className="@container relative h-full">
    <LandscapeCanvas seed={HOME_LANDSCAPE_SEED} scale={1} className="h-full w-full object-cover object-[73%_50%] @min-[1056px]:object-fill" />
    <div className="absolute inset-0 bg-(image:--home-art-scrim) @min-[1056px]:hidden" />
  </div>
)

const HELLO_LINK = "inline gap-[9px] rounded-[9px] p-0 text-15 leading-[1.45] text-hello-link hover:underline focus-visible:outline-2 focus-visible:outline-brand max-roomy:text-sm max-roomy:leading-[1.45]"

function attentionLine(needsYou: number): string {
  if (needsYou === 0) return "You’re all caught up"
  return `${needsYou} session${needsYou === 1 ? " needs" : "s need"} your attention`
}

export function HomeView({
  sessions,
  projects,
  nowMs,
  mutedChatIds,
  onOpenChat,
  onRoute,
  onStart,
  onOpenStarted,
  onOpenProjects,
  onCreateProject,
  onImportSessions,
  offline = false,
}: HomeViewProps) {
  const setFilter = useSessionScopeStore((state) => state.setFilter)
  const startRequested = useSessionScopeStore((state) => state.startRequested)
  const counts = useMemo(() => countSessionsByFilter(sessions), [sessions])

  const hero = (
    <>
      <div className="pb-[33px] pt-[61px] max-wide:pt-12 max-roomy:pb-[23px] max-roomy:pt-[59px]">
        <h1 className="mb-[9px] break-words font-display text-hello font-normal leading-[1.17] tracking-[-1.7px] text-foreground max-roomy:text-31">{greeting(nowMs)}</h1>
        <p className="text-sm">
          <button type="button" className={HELLO_LINK} onClick={() => setFilter(HOME_SCOPE, "needs_you")}>{attentionLine(counts.needs_you)}</button>
          {" \u00a0·\u00a0 "}
          <button type="button" className={HELLO_LINK} onClick={() => setFilter(HOME_SCOPE, "running")}>{`${counts.running} running`}</button>
        </p>
      </div>

      {projects.length === 0 ? (
        <section aria-labelledby="home-empty-heading" className="rounded-[20px] border border-compose-border bg-card p-3.5 shadow-compose max-roomy:p-2.5">
          <h2 id="home-empty-heading" className="px-1.5 text-16 font-semibold text-foreground">Start with a project</h2>
          <p className="mt-1 px-1.5 text-sm text-muted-foreground">Kanna works inside a folder on this machine. Open one you already have, create a new one, or bring in your Claude Code history.</p>
          <div className="mt-4 flex flex-wrap gap-[5px]">
            <Button onClick={onOpenProjects} className="gap-1.5 rounded-[9px] hover:bg-primary-hover"><WorkspaceIcon name="folder" />Open project</Button>
            <Button variant="none" size="sm" onClick={onCreateProject} className="gap-1.5 rounded-[9px] bg-secondary text-footer-text hover:bg-hover"><WorkspaceIcon name="plus" />Create project</Button>
            <Button variant="none" size="sm" onClick={onImportSessions} className="gap-1.5 rounded-[9px] text-footer-text hover:bg-hover"><Download aria-hidden className="size-[18px]" />Import Claude sessions</Button>
          </div>
        </section>
      ) : (
        <SessionStartComposer scope={HOME_SCOPE} projects={projects} autoFocus={startRequested} stayAfterSend onRoute={onRoute} onStart={onStart} onOpen={onOpenStarted} onAddProject={onCreateProject} offline={offline} />
      )}
      <SessionFilters scope={HOME_SCOPE} title="Sessions" headingId={HOME_SESSIONS_HEADING_ID} sessions={sessions} />
    </>
  )

  return (
    <WorkspacePageFrame offline={offline} crumbs={HOME_CRUMBS} art={HOME_ART} pinned={hero}>
      <SessionRows scope={HOME_SCOPE} labelledBy={HOME_SESSIONS_HEADING_ID} sessions={sessions} nowMs={nowMs} mutedChatIds={mutedChatIds} onOpenChat={onOpenChat} />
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
      onOpenChat={(chatId) => {
        navigate(chatPath(chatId))
      }}
      onRoute={starter.route}
      onStart={starter.start}
      onOpenStarted={starter.open}
      onOpenProjects={() => {
        navigate(PROJECTS_PATH)
      }}
      onCreateProject={() => {
        navigate(PROJECTS_PATH)
        useKannaStateStore.getState().setAddProjectModalOpen(true)
      }}
      onImportSessions={() => useKannaSidebarStore.getState().setImportDialogOpen(true)}
    />
  )
}
