import { useMemo } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { BellOff, Download, Folder, FolderOpen, Layers, Pin, Plus, ShieldAlert, TriangleAlert } from "lucide-react"
import { Button } from "../components/ui/button"
import { StateMark } from "../components/ui/state-mark"
import { createChatKey } from "../components/chat-ui/sidebar/sidebarPendingActions"
import { useNow } from "../hooks/useNow"
import { formatSidebarAgeLabel } from "../lib/formatters"
import { chatPath, PROJECTS_PATH } from "../lib/paneTree"
import {
  countSessionsByFilter,
  projectOptions,
  sessionFilterLabel,
  sessionIndexOf,
  sessionsInFilter,
  SESSION_FILTERS,
  type SessionEntry,
  type SessionFilter,
} from "../lib/sessionIndex"
import { statusLabel, statusTone, statusToneClass } from "../lib/statusLabel"
import { cn } from "../lib/utils"
import { getProviderCatalog } from "../../shared/provider-model-types"
import { useHomeStore } from "../stores/homeStore"
import { useKannaSidebarStore } from "../stores/kannaSidebarStore"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { runPendingAction, usePendingAction } from "../stores/pendingActionsStore"
import { LocalProjectsPage } from "./LocalProjectsPage"
import type { KannaState } from "./useKannaState"

export interface HomeProject {
  projectId: string
  label: string
  localPath: string
}

export interface HomeViewProps {
  sessions: readonly SessionEntry[]
  projects: readonly HomeProject[]
  nowMs: number
  mutedChatIds?: ReadonlySet<string>
  focusStart?: boolean
  onOpenChat: (chatId: string) => void
  onCreateChat: (projectId: string) => Promise<void>
  onOpenProjects: () => void
  onCreateProject: () => void
  onImportSessions: () => void
}

const NO_MUTED: ReadonlySet<string> = new Set()
const EMPTY_MUTED_IDS: string[] = []

function greeting(nowMs: number): string {
  const hour = new Date(nowMs).getHours()
  if (hour < 5) return "Working late"
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
}

function emptyFilterCopy(filter: SessionFilter): string {
  switch (filter) {
    case "all": return "No sessions yet. Choose a project above to start one."
    case "needs_you": return "Nothing needs you right now."
    case "running": return "Nothing is running."
    case "failed": return "No failed sessions."
    case "idle": return "No idle sessions."
  }
}

const LINK_CLASS = "rounded-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

export function HomeView({
  sessions,
  projects,
  nowMs,
  mutedChatIds = NO_MUTED,
  focusStart = false,
  onOpenChat,
  onCreateChat,
  onOpenProjects,
  onCreateProject,
  onImportSessions,
}: HomeViewProps) {
  const filter = useHomeStore((state) => state.filter)
  const chosenProjectId = useHomeStore((state) => state.projectId)
  const visibleLimit = useHomeStore((state) => state.visibleLimit)
  const setFilter = useHomeStore((state) => state.setFilter)
  const chooseProject = useHomeStore((state) => state.chooseProject)
  const showMore = useHomeStore((state) => state.showMore)

  const counts = useMemo(() => countSessionsByFilter(sessions), [sessions])
  const filtered = useMemo(() => sessionsInFilter(sessions, filter), [filter, sessions])
  const visible = filtered.slice(0, visibleLimit)
  const chosen = projects.find((project) => project.projectId === chosenProjectId) ?? null
  const creating = usePendingAction(createChatKey(chosen?.projectId ?? ""))

  function startSession() {
    if (!chosen) return
    const projectId = chosen.projectId
    runPendingAction(createChatKey(projectId), () => onCreateChat(projectId))
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
      <div className="mx-auto w-full max-w-[880px] px-4 pb-16 pt-12 md:px-8 md:pt-16">
        <header className="mb-8">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{greeting(nowMs)}</h1>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-15 text-muted-foreground">
            {counts.needs_you > 0 ? (
              <button type="button" className={LINK_CLASS} onClick={() => setFilter("needs_you")}>
                <span className="tabular-nums">{counts.needs_you}</span> waiting for you
              </button>
            ) : (
              <span>Nothing is waiting for you</span>
            )}
            <span aria-hidden>·</span>
            <button type="button" className={LINK_CLASS} onClick={() => setFilter("running")}>
              <span className="tabular-nums">{counts.running}</span> running
            </button>
          </p>
        </header>

        {projects.length === 0 ? (
          <section aria-labelledby="home-empty-heading" className="rounded-2xl border border-border bg-card p-5">
            <h2 id="home-empty-heading" className="text-base font-medium text-foreground">Start with a project</h2>
            <p className="mt-1 text-sm text-muted-foreground">Kanna works inside a folder on this machine. Open one you already have, create a new one, or bring in your Claude Code history.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={onOpenProjects}><FolderOpen aria-hidden className="size-4" />Open project</Button>
              <Button variant="outline" onClick={onCreateProject}><Plus aria-hidden className="size-4" />Create project</Button>
              <Button variant="ghost" onClick={onImportSessions}><Download aria-hidden className="size-4" />Import Claude sessions</Button>
            </div>
          </section>
        ) : (
          <section aria-label="Start a session" className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-background px-3">
                <Folder aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <select
                  aria-label="Project for the new session"
                  autoFocus={focusStart}
                  value={chosen?.projectId ?? ""}
                  onChange={(event) => chooseProject(event.target.value === "" ? null : event.target.value)}
                  className="min-h-10 min-w-0 flex-1 truncate bg-transparent text-sm text-foreground outline-none"
                >
                  <option value="">Choose a project</option>
                  {projects.map((project) => (
                    <option key={project.projectId} value={project.projectId}>{project.label}</option>
                  ))}
                </select>
              </label>
              <Button className="shrink-0" disabled={!chosen} pending={creating} onClick={startSession}>
                <Plus aria-hidden className="size-4" />New session
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {chosen
                ? `Opens an empty session in ${chosen.label}. Nothing runs until you send your first message.`
                : "Choose the project the session works in. Kanna never picks one for you."}
            </p>
          </section>
        )}

        <section aria-labelledby="home-sessions-heading" className="mt-10">
          <div className="flex items-center justify-between gap-3">
            <h2 id="home-sessions-heading" className="text-lg font-medium text-foreground">Sessions</h2>
            <button type="button" className={cn(LINK_CLASS, "shrink-0 text-sm text-muted-foreground")} onClick={onOpenProjects}>
              Projects
            </button>
          </div>
          <div role="group" aria-label="Filter sessions" data-session-filters className="mt-3 flex flex-wrap gap-1 border-b border-border pb-3">
            {SESSION_FILTERS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={filter === option}
                onClick={() => setFilter(option)}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted/50 hover:text-foreground aria-pressed:bg-muted aria-pressed:font-medium aria-pressed:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {sessionFilterLabel(option)}
                <span className="text-xs tabular-nums">{counts[option]}</span>
              </button>
            ))}
          </div>
          {visible.length === 0 ? (
            <p className="py-8 text-sm text-muted-foreground">{emptyFilterCopy(filter)}</p>
          ) : (
            <ul className="divide-y divide-border">
              {visible.map((entry) => (
                <li key={entry.chatId}>
                  <SessionListRow entry={entry} nowMs={nowMs} muted={mutedChatIds.has(entry.chatId)} onOpen={onOpenChat} />
                </li>
              ))}
            </ul>
          )}
          {filtered.length > visible.length ? (
            <div className="pt-3">
              <Button variant="ghost" onClick={showMore}>
                Show more <span className="tabular-nums">({filtered.length - visible.length})</span>
              </Button>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  )
}

function providerLabel(entry: SessionEntry): string | null {
  return entry.provider ? getProviderCatalog(entry.provider).label : null
}

export function SessionListRow({ entry, nowMs, muted, onOpen }: { entry: SessionEntry; nowMs: number; muted: boolean; onOpen: (chatId: string) => void }) {
  const tone = statusTone(entry.status)
  const age = formatSidebarAgeLabel(entry.activityAt, nowMs)
  const provider = providerLabel(entry)
  const OwnerIcon = entry.owner.kind === "stack" ? Layers : Folder
  return (
    <button
      type="button"
      data-session-row={entry.chatId}
      onClick={() => onOpen(entry.chatId)}
      className="flex w-full min-w-0 items-center gap-3 px-1 py-3 text-left transition-colors duration-[var(--motion-quick)] hover:bg-muted/40 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
    >
      <StateMark tone={tone} className={cn("shrink-0", statusToneClass(tone))} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          {entry.pinnedAt !== null ? <Pin aria-label="Pinned" className="size-3 shrink-0 text-muted-foreground" /> : null}
          {entry.row.hasPolicyOverride ? <ShieldAlert aria-label="Permission override active" className="size-3 shrink-0 text-warning-text" /> : null}
          <span className={cn("truncate text-15", entry.unread ? "font-semibold text-foreground" : "font-medium text-foreground")}>{entry.title}</span>
          {entry.unread ? <span className="sr-only">Unread</span> : null}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <OwnerIcon aria-hidden className="size-3 shrink-0" />
          <span className="truncate">{entry.owner.label}</span>
          {provider ? <><span aria-hidden className="shrink-0">·</span><span className="shrink-0">{provider}</span></> : null}
          {age ? <><span aria-hidden className="shrink-0">·</span><span className="shrink-0 tabular-nums">{age}</span></> : null}
        </span>
      </span>
      {muted ? <BellOff aria-label="Silenced" className="size-3.5 shrink-0 text-muted-foreground" /> : null}
      {entry.row.hasProblem ? <TriangleAlert aria-label="Has a problem" className="size-3.5 shrink-0 text-warning-text" /> : null}
      <span className={cn("shrink-0 text-xs font-medium", statusToneClass(tone))}>{statusLabel(entry.status)}</span>
    </button>
  )
}

export function HomePage() {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()
  const sidebarData = useKannaStateStore((store) => store.sidebarData)
  const sessions = useKannaStateStore((store) => sessionIndexOf(store.sidebarData).sessions)
  const mutedIds = useKannaStateStore((store) => store.pushConfig?.preferences.mutedChatIds ?? EMPTY_MUTED_IDS)
  const mutedChatIds = useMemo(() => new Set(mutedIds), [mutedIds])
  const projects = useMemo(() => projectOptions(sidebarData), [sidebarData])
  const nowMs = useNow(30_000)
  const startRequested = useHomeStore((store) => store.startRequested)

  if (state.connectionStatus !== "connected") return <LocalProjectsPage />

  return (
    <HomeView
      sessions={sessions}
      projects={projects}
      nowMs={nowMs}
      mutedChatIds={mutedChatIds}
      focusStart={startRequested}
      onOpenChat={(chatId) => {
        navigate(chatPath(chatId))
      }}
      onCreateChat={state.handleCreateChat}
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
