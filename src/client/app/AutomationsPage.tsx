import { useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { CalendarClock, ChevronRight, Webhook, Workflow, type LucideIcon } from "lucide-react"
import type { WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { useNow } from "#client/hooks/useNow.ts"
import { formatSidebarAgeLabel } from "#client/lib/formatters.ts"
import { sessionIndexOf, type SessionEntry } from "#client/lib/sessionIndex.ts"
import { cn } from "#client/lib/utils.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { PAGE_NOTE_CLASS, PAGE_ROW_META_CLASS, PageTitleRow } from "#client/app/PageHeader.tsx"
import { PROJECT_LINK_ROW } from "#client/app/project/ProjectSessionLinks.tsx"
import { DirectorySectionHeading, EMPTY_NOTE } from "#client/app/projects/directoryRows.tsx"
import { WorkspacePageFrame } from "#client/app/WorkspacePageFrame.tsx"

const WORKFLOW_PICKER_LIMIT = 8
const AUTOMATIONS_CRUMBS: readonly WorkspaceCrumb[] = [{ label: "Automations", icon: "bolt" }]
const DESTINATION_ROW = cn(PROJECT_LINK_ROW, "w-full")

export interface AutomationsViewProps {
  sessions: readonly SessionEntry[]
  nowMs: number
  onNavigate: (path: string) => void
}

function DestinationRow({ icon: Icon, title, detail, onClick }: { icon: LucideIcon; title: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={DESTINATION_ROW}>
      <Icon aria-hidden strokeWidth={1.7} className="size-[18px] shrink-0 text-muted-foreground" />
      <span className="block min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        <span className={PAGE_ROW_META_CLASS}>{detail}</span>
      </span>
      <ChevronRight aria-hidden strokeWidth={1.7} className="size-4 shrink-0 text-chevron" />
    </button>
  )
}

function workflowPickerSessions(sessions: readonly SessionEntry[]): readonly SessionEntry[] {
  const running = sessions.filter((entry) => entry.row.activity.workflow !== null)
  const idle = sessions.filter((entry) => entry.row.activity.workflow === null)
  return [...running, ...idle].slice(0, Math.max(WORKFLOW_PICKER_LIMIT, running.length))
}

function workflowRowDetail(entry: SessionEntry, nowMs: number): string {
  const workflow = entry.row.activity.workflow
  const running = workflow ? `Running ${workflow.name ?? "a workflow"} with ${countLabel(workflow.agentCount, "agent")}` : null
  return [running, entry.owner.label, formatSidebarAgeLabel(entry.activityAt, nowMs)].filter(Boolean).join(" · ")
}

function countLabel(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? "" : "s"}`
}

export function AutomationsView({ sessions, nowMs, onNavigate }: AutomationsViewProps) {
  const recent = workflowPickerSessions(sessions)
  return (
    <WorkspacePageFrame crumbs={AUTOMATIONS_CRUMBS}>
        <PageTitleRow title="Automations" subtitle="Work that runs without you typing: schedules, inbound hooks and multi-agent workflows." />
        <ul className="flex flex-col gap-0.5">
          <li className="flex min-w-0"><DestinationRow icon={CalendarClock} title="Cron jobs" detail="Schedules and loops, each owned by a session" onClick={() => onNavigate("/cron")} /></li>
          <li className="flex min-w-0"><DestinationRow icon={Webhook} title="Webhooks" detail="Inbound endpoints that start or wake a session" onClick={() => onNavigate("/webhooks")} /></li>
        </ul>
        <section aria-labelledby="automations-workflows-heading">
          <DirectorySectionHeading id="automations-workflows-heading" title="Workflows" />
          <p className={cn(PAGE_NOTE_CLASS, "-mt-1.5 mb-2.5")}>Workflow runs belong to a session. Sessions running a workflow now come first; open any other session to see its earlier runs.</p>
          {recent.length === 0 ? (
            <p className={EMPTY_NOTE}>No sessions yet, so there are no workflow runs to show.</p>
          ) : (
            <ul id="automations-workflows-list" className="flex flex-col gap-0.5">
              {recent.map((entry) => (
                <li key={entry.chatId} className="flex min-w-0">
                  <DestinationRow
                    icon={Workflow}
                    title={entry.title}
                    detail={workflowRowDetail(entry, nowMs)}
                    onClick={() => onNavigate(`/workflows/${encodeURIComponent(entry.chatId)}`)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
    </WorkspacePageFrame>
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
