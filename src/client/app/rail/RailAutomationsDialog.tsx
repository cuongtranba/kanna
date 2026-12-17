import { Link, matchPath, useLocation } from "react-router-dom"
import { humanizeSchedule } from "../../../shared/cron/humanize"
import type { CronJobsGlobalRow } from "../../../shared/cron/types"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "../../components/ui/dialog"
import { Spinner } from "../../components/ui/spinner"
import { WorkspaceIcon } from "../../components/workspace/WorkspaceIcon"
import { sendCommandWithFeedback } from "../../lib/commandFeedback"
import { AUTOMATIONS_PATH, CHAT_ROUTE_PATTERN } from "../../lib/paneTree"
import { cn } from "../../lib/utils"
import { useCronJobsStore } from "../../stores/cronJobsStore"
import { pendingActionKey, runPendingAction, usePendingAction } from "../../stores/pendingActionsStore"
import { useOptionalKannaSocket } from "../KannaSocketProvider"
import { RAIL_BUTTON_CLASS, railButtonTone } from "./railButton"

const SCHEDULE_ROW_CLASS =
  "flex w-full min-w-0 items-center gap-[9px] rounded-[9px] px-2.5 py-2 text-left text-sm leading-[1.45] text-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default motion-reduce:transition-none max-md:min-h-11"

const PAGE_LINK_CLASS =
  "inline-flex min-h-7 items-center rounded-[9px] px-2 text-13 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none max-md:min-h-11"

const WORKFLOWS_ROUTE_PATTERN = "/workflows/:chatId"

function workflowsPathFor(pathname: string): string {
  const match = matchPath(CHAT_ROUTE_PATTERN, pathname) ?? matchPath(WORKFLOWS_ROUTE_PATTERN, pathname)
  const chatId = match?.params.chatId
  return chatId ? `/workflows/${encodeURIComponent(chatId)}` : AUTOMATIONS_PATH
}

function stopEscapeAtDialog(event: KeyboardEvent) {
  event.stopPropagation()
}

function scheduleToggleLabel(paused: boolean, pending: boolean): string {
  if (pending) return paused ? "Resuming" : "Pausing"
  return paused ? "Resume" : "Pause"
}

function ScheduleRow({ row }: { row: CronJobsGlobalRow }) {
  const socket = useOptionalKannaSocket()
  const { chatId, job } = row
  const type = job.paused ? "cron.resume" : "cron.pause"
  const key = pendingActionKey(type, chatId, job.jobId)
  const pending = usePendingAction(key)
  const toggle = () => {
    runPendingAction(key, () => sendCommandWithFeedback(socket, { type, chatId, jobId: job.jobId }))
  }
  return (
    <button
      type="button"
      data-cron-job={job.jobId}
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={toggle}
      className={SCHEDULE_ROW_CLASS}
    >
      <WorkspaceIcon name="bolt" />
      <span className="min-w-0 flex-1 truncate">
        {job.instruction} · {humanizeSchedule(job.schedule, job.scheduleText)}
      </span>
      <strong className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold">
        {pending ? <Spinner /> : null}
        {scheduleToggleLabel(job.paused, pending)}
      </strong>
    </button>
  )
}

function PageLink({ to, label, onNavigate }: { to: string; label: string; onNavigate: () => void }) {
  return (
    <DialogClose asChild>
      <Link to={to} onClick={onNavigate} className={PAGE_LINK_CLASS}>
        {label}
      </Link>
    </DialogClose>
  )
}

export interface RailAutomationsDialogProps {
  readonly active: boolean
  readonly onNavigate: () => void
}

export function RailAutomationsDialog({ active, onNavigate }: RailAutomationsDialogProps) {
  const rows = useCronJobsStore((state) => state.rows)
  const { pathname } = useLocation()
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-current={active ? "page" : undefined} className={cn(RAIL_BUTTON_CLASS, railButtonTone(active))}>
          <WorkspaceIcon name="bolt" />
          <span className="min-w-0 flex-1 truncate">Automations</span>
        </button>
      </DialogTrigger>
      <DialogContent className="gap-0" onEscapeKeyDown={stopEscapeAtDialog}>
        <DialogTitle>Automations</DialogTitle>
        <DialogDescription className="my-3.5 leading-[1.65]">
          {rows.length === 0
            ? "No cron jobs armed. Arm one from any session with /cron."
            : "Cron jobs armed across your sessions."}
        </DialogDescription>
        {rows.length === 0 ? null : (
          <ul aria-label="Cron jobs" className="-mx-[2px] min-h-0 overflow-y-auto px-[2px] py-[2px]">
            {rows.map((row) => (
              <li key={`${row.chatId} ${row.job.jobId}`}>
                <ScheduleRow row={row} />
              </li>
            ))}
          </ul>
        )}
        <nav aria-label="Automation pages" className="mt-3 flex shrink-0 flex-wrap gap-1 border-t border-border pt-3">
          <PageLink to={AUTOMATIONS_PATH} label="Automations" onNavigate={onNavigate} />
          <PageLink to="/cron" label="Cron jobs" onNavigate={onNavigate} />
          <PageLink to="/webhooks" label="Webhooks" onNavigate={onNavigate} />
          <PageLink to={workflowsPathFor(pathname)} label="Workflows" onNavigate={onNavigate} />
        </nav>
      </DialogContent>
    </Dialog>
  )
}
