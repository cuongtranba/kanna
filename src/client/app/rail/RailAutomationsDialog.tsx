import { useId, useRef } from "react"
import { Link, matchPath, useLocation } from "react-router-dom"
import { humanizeSchedule } from "../../../shared/cron/humanize"
import type { CronJobsGlobalRow } from "../../../shared/cron/types"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "../../components/ui/dialog"
import { Spinner } from "../../components/ui/spinner"
import { WorkspaceIcon } from "../../components/workspace/WorkspaceIcon"
import { sendCommandWithFeedback } from "../../lib/commandFeedback"
import { AUTOMATIONS_PATH, CHAT_ROUTE_PATTERN } from "../../lib/paneTree"
import { fileNameOfPath } from "../../lib/pathUtils"
import { sessionIndexOf, type SessionIndex } from "../../lib/sessionIndex"
import { cn } from "../../lib/utils"
import { isDrawerViewport } from "../../lib/viewport"
import type { DomPort } from "../../ports/domPort"
import { useKannaStateStore } from "../../stores/kannaStateStore"
import { useViewportStore } from "../../stores/viewportStore"
import { useAutomationsDialogStore } from "../../stores/automationsDialogStore"
import { useCronJobsStore } from "../../stores/cronJobsStore"
import { pendingActionKey, runPendingAction, usePendingAction } from "../../stores/pendingActionsStore"
import { useOptionalKannaSocket } from "../KannaSocketProvider"
import { RAIL_BUTTON_CLASS, railButtonTone } from "./railButton"

const SCHEDULE_ROW_CLASS =
  "flex w-full min-w-0 items-center gap-[9px] rounded-[9px] px-2.5 py-2 text-left text-sm leading-[1.45]"

const SCHEDULE_ACTION_CLASS =
  "flex min-h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-border px-2.5 text-13 font-semibold text-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent motion-reduce:transition-none max-md:min-h-11 max-md:min-w-11"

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

function ownerLabelOf(row: CronJobsGlobalRow, index: SessionIndex): string {
  return index.byId.get(row.chatId)?.owner.label ?? fileNameOfPath(row.projectPath)
}

function ScheduleRow({ row, ownerLabel, offline, offlineNoteId }: { row: CronJobsGlobalRow; ownerLabel: string; offline: boolean; offlineNoteId: string }) {
  const socket = useOptionalKannaSocket()
  const { chatId, chatTitle, job } = row
  const type = job.paused ? "cron.resume" : "cron.pause"
  const key = pendingActionKey(type, chatId, job.jobId)
  const pending = usePendingAction(key)
  const label = scheduleToggleLabel(job.paused, pending)
  const toggle = () => {
    runPendingAction(key, () => sendCommandWithFeedback(socket, { type, chatId, jobId: job.jobId }))
  }
  return (
    <li data-chat-id={chatId} data-cron-job={job.jobId} className={SCHEDULE_ROW_CLASS}>
      <WorkspaceIcon name="bolt" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-foreground">
          {job.instruction} · {humanizeSchedule(job.schedule, job.scheduleText)}
        </p>
        <p className="truncate text-13 leading-[1.45] text-muted-foreground">
          {ownerLabel} · {chatTitle}
        </p>
      </div>
      <button
        type="button"
        disabled={pending || offline}
        aria-busy={pending || undefined}
        aria-describedby={offline ? offlineNoteId : undefined}
        aria-label={`${label} “${job.instruction}” in ${chatTitle}, ${ownerLabel}`}
        onClick={toggle}
        className={SCHEDULE_ACTION_CLASS}
      >
        {pending ? <Spinner /> : null}
        {label}
      </button>
    </li>
  )
}

function PageLink({ to, label }: { to: string; label: string }) {
  return (
    <DialogClose asChild>
      <Link to={to} className={PAGE_LINK_CLASS}>
        {label}
      </Link>
    </DialogClose>
  )
}

export interface RailAutomationsButtonProps {
  readonly active: boolean
  readonly onCloseDrawer: () => void
}

export function RailAutomationsButton({ active, onCloseDrawer }: RailAutomationsButtonProps) {
  const open = useAutomationsDialogStore((state) => state.open)
  const openDialog = useAutomationsDialogStore((state) => state.openDialog)
  const handleClick = () => {
    const fromDrawer = isDrawerViewport(useViewportStore.getState().width)
    onCloseDrawer()
    openDialog(fromDrawer ? "drawer-opener" : "opener")
  }
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={handleClick}
      className={cn(RAIL_BUTTON_CLASS, railButtonTone(active))}
    >
      <WorkspaceIcon name="bolt" />
      <span className="min-w-0 flex-1 truncate">Automations</span>
    </button>
  )
}

export function AutomationsDialog({ dom }: { dom: DomPort }) {
  const open = useAutomationsDialogStore((state) => state.open)
  const closeDialog = useAutomationsDialogStore((state) => state.closeDialog)
  const rows = useCronJobsStore((state) => state.rows)
  const sessionIndex = useKannaStateStore((state) => sessionIndexOf(state.sidebarData))
  const offline = useKannaStateStore((state) => state.connectionStatus !== "connected")
  const { pathname } = useLocation()
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const offlineNoteId = useId()
  const handleOpenChange = (next: boolean) => {
    if (!next) closeDialog()
  }
  const handleOpenAutoFocus = () => {
    const active = dom.getActiveElement()
    returnFocusRef.current = active instanceof HTMLElement ? active : null
  }
  const handleCloseAutoFocus = (event: Event) => {
    event.preventDefault()
    const opener = returnFocusRef.current
    returnFocusRef.current = null
    if (useAutomationsDialogStore.getState().focusReturn === "drawer-opener") dom.focusVisibleDrawerOpener()
    else if (opener?.isConnected) opener.focus()
  }
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="gap-0"
        onEscapeKeyDown={stopEscapeAtDialog}
        onOpenAutoFocus={handleOpenAutoFocus}
        onCloseAutoFocus={handleCloseAutoFocus}
      >
        <DialogTitle>Automations</DialogTitle>
        <DialogDescription className="my-3.5 leading-[1.65]">
          {rows.length === 0
            ? "No cron jobs armed. Arm one from any session with /cron."
            : "Cron jobs armed across your sessions."}
        </DialogDescription>
        {offline && rows.length > 0 ? (
          <p id={offlineNoteId} role="status" className="mb-2 text-13 leading-[1.45] text-muted-foreground">
            Offline. Pause and resume come back once Kanna reconnects.
          </p>
        ) : null}
        {rows.length === 0 ? null : (
          <ul aria-label="Cron jobs" className="-mx-[2px] min-h-0 overflow-y-auto px-[2px] py-[2px]">
            {rows.map((row) => (
              <ScheduleRow
                key={`${row.chatId} ${row.job.jobId}`}
                row={row}
                ownerLabel={ownerLabelOf(row, sessionIndex)}
                offline={offline}
                offlineNoteId={offlineNoteId}
              />
            ))}
          </ul>
        )}
        <nav aria-label="Automation pages" className="mt-3 flex shrink-0 flex-wrap gap-1 border-t border-border pt-3">
          <PageLink to={AUTOMATIONS_PATH} label="Automations" />
          <PageLink to="/cron" label="Cron jobs" />
          <PageLink to="/webhooks" label="Webhooks" />
          <PageLink to={workflowsPathFor(pathname)} label="Workflows" />
        </nav>
      </DialogContent>
    </Dialog>
  )
}
