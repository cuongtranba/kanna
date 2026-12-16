import { useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { CalendarClock, ChevronRight, Webhook, Workflow, type LucideIcon } from "lucide-react"
import { useNow } from "../hooks/useNow"
import { formatSidebarAgeLabel } from "../lib/formatters"
import { sessionIndexOf, type SessionEntry } from "../lib/sessionIndex"
import { useKannaStateStore } from "../stores/kannaStateStore"

const WORKFLOW_PICKER_LIMIT = 8

export interface AutomationsViewProps {
  sessions: readonly SessionEntry[]
  nowMs: number
  onNavigate: (path: string) => void
}

function DestinationRow({ icon: Icon, title, detail, onClick }: { icon: LucideIcon; title: string; detail: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full min-w-0 items-center gap-3 px-1 py-3 text-left hover:bg-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
    >
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-15 font-medium text-foreground">{title}</span>
        <span className="truncate text-sm text-muted-foreground">{detail}</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </button>
  )
}

export function AutomationsView({ sessions, nowMs, onNavigate }: AutomationsViewProps) {
  const recent = sessions.slice(0, WORKFLOW_PICKER_LIMIT)
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
      <div className="mx-auto w-full max-w-[880px] px-4 pb-16 pt-12 md:px-8 md:pt-16">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Automations</h1>
        <p className="mt-2 text-15 text-muted-foreground">Work that runs without you typing: schedules, inbound hooks and multi-agent workflows.</p>
        <ul className="mt-8 divide-y divide-border border-y border-border">
          <li><DestinationRow icon={CalendarClock} title="Cron jobs" detail="Schedules and loops, each owned by a session" onClick={() => onNavigate("/cron")} /></li>
          <li><DestinationRow icon={Webhook} title="Webhooks" detail="Inbound endpoints that start or wake a session" onClick={() => onNavigate("/webhooks")} /></li>
        </ul>
        <section aria-labelledby="automations-workflows-heading" className="mt-10">
          <h2 id="automations-workflows-heading" className="text-lg font-medium text-foreground">Workflows</h2>
          <p className="mt-1 text-sm text-muted-foreground">Workflow runs belong to a session. Pick the session whose runs you want to see.</p>
          {recent.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No sessions yet, so there are no workflow runs to show.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {recent.map((entry) => (
                <li key={entry.chatId}>
                  <DestinationRow
                    icon={Workflow}
                    title={entry.title}
                    detail={[entry.owner.label, formatSidebarAgeLabel(entry.activityAt, nowMs)].filter(Boolean).join(" · ")}
                    onClick={() => onNavigate(`/workflows/${encodeURIComponent(entry.chatId)}`)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

export function AutomationsPage() {
  const navigate = useNavigate()
  const sessions = useKannaStateStore((store) => sessionIndexOf(store.sidebarData).sessions)
  const nowMs = useNow(30_000)
  const onNavigate = useMemo(() => (path: string) => {
    navigate(path)
  }, [navigate])
  return <AutomationsView sessions={sessions} nowMs={nowMs} onNavigate={onNavigate} />
}
