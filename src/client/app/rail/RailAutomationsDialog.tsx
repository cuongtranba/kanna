import { useId, useMemo, useRef } from "react"
import { ChevronDown } from "lucide-react"
import { Link, matchPath, useLocation } from "react-router-dom"
import { humanizeSchedule } from "../../../shared/cron/humanize"
import type { CronJobsGlobalRow } from "../../../shared/cron/types"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTitleRow } from "../../components/ui/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover"
import { Spinner } from "../../components/ui/spinner"
import { WorkspaceIcon } from "../../components/workspace/WorkspaceIcon"
import { sendCommandWithFeedback } from "../../lib/commandFeedback"
import { AUTOMATIONS_PATH, CHAT_ROUTE_PATTERN } from "../../lib/paneTree"
import { projectOwnerLabels, sessionIndexOf, type SessionIndex } from "../../lib/sessionIndex"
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
import { TOUCH_HIT_AREA } from "../ChatPage/detail/cardActions"

const SCHEDULE_ROW_CLASS =
  "flex w-full min-w-0 items-center gap-[9px] rounded-[9px] px-2.5 py-2 text-left text-sm leading-[1.45]"

const SCHEDULE_ACTION_CLASS = cn(
  TOUCH_HIT_AREA,
  "-my-1 -mr-2 flex min-h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] px-2 text-sm font-semibold text-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent motion-reduce:transition-none",
)

const PAGE_LINK_CLASS =
  "flex min-h-9 items-center rounded-[9px] px-2.5 text-sm leading-[1.45] text-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none max-md:min-h-11"

const MANAGE_TRIGGER_CLASS =
  "flex min-h-7 shrink-0 items-center gap-1 rounded-[9px] px-2 text-13 text-muted-foreground max-md:after:absolute max-md:after:inset-x-0 max-md:after:top-1/2 max-md:after:h-11 max-md:after:-translate-y-1/2 relative transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand data-[state=open]:bg-hover data-[state=open]:text-foreground motion-reduce:transition-none"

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

function jobOwnerLabels(rows: readonly CronJobsGlobalRow[], index: SessionIndex): Map<string, string> {
  const paths = new Set(rows.map((row) => row.projectPath))
  for (const entry of index.byId.values()) if (entry.owner.kind === "project") paths.add(entry.owner.localPath)
  const byPath = projectOwnerLabels([...paths].map((localPath) => ({ groupKey: localPath, localPath })))
  return new Map(rows.map((row) => {
    const owner = index.byId.get(row.chatId)?.owner
    return [row.chatId, owner?.kind === "stack" ? owner.label : byPath.get(row.projectPath) ?? row.projectPath]
  }))
}

function blockedNote(offline: boolean, confirmed: boolean): string | null {
  if (offline) return "Offline. Pause and resume come back once Kanna reconnects."
  if (!confirmed) return "Checking these schedules with Kanna. Pause and resume come back once it answers."
  return null
}

function ScheduleRow({ row, ownerLabel, blocked, noteId }: { row: CronJobsGlobalRow; ownerLabel: string; blocked: boolean; noteId: string }) {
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
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <p className="max-w-[62%] shrink-0 truncate text-foreground">
          {job.instruction} · {humanizeSchedule(job.schedule, job.scheduleText)}
        </p>
        <p className="flex min-w-0 text-13 leading-[1.45] text-muted-foreground">
          <span className="max-w-full shrink-0 truncate">{ownerLabel}</span>
          <span className="shrink-0 whitespace-pre"> · </span>
          <span className="min-w-0 truncate">{chatTitle}</span>
        </p>
      </div>
      <button
        type="button"
        disabled={pending || blocked}
        aria-busy={pending || undefined}
        aria-describedby={blocked ? noteId : undefined}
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

function ManagePages({ pathname }: { pathname: string }) {
  return (
    <Popover>
      <PopoverTrigger aria-label="Manage automation pages" className={MANAGE_TRIGGER_CLASS}>
        Manage
        <ChevronDown aria-hidden className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-52 p-1.5">
        <nav aria-label="Automation pages" className="flex flex-col">
          <PageLink to={AUTOMATIONS_PATH} label="Automations" />
          <PageLink to="/cron" label="Cron jobs" />
          <PageLink to="/webhooks" label="Webhooks" />
          <PageLink to={workflowsPathFor(pathname)} label="Workflows" />
        </nav>
      </PopoverContent>
    </Popover>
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
  const confirmed = useCronJobsStore((state) => state.confirmed)
  const offline = useKannaStateStore((state) => state.connectionStatus !== "connected")
  const { pathname } = useLocation()
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const noteId = useId()
  const ownerLabels = useMemo(() => jobOwnerLabels(rows, sessionIndex), [rows, sessionIndex])
  const note = blockedNote(offline, confirmed)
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
        backdropBlur="dim-layer"
        className="gap-0"
        focusCloseOnOpen
        onEscapeKeyDown={stopEscapeAtDialog}
        onOpenAutoFocus={handleOpenAutoFocus}
        onCloseAutoFocus={handleCloseAutoFocus}
      >
        <DialogTitleRow className="pr-[47px]">
          <DialogTitle className="mr-auto max-w-full">Automations</DialogTitle>
          <ManagePages pathname={pathname} />
        </DialogTitleRow>
        <DialogDescription className="my-3.5 leading-[1.65]">
          {rows.length === 0
            ? "No cron jobs armed. Arm one from any session with /cron."
            : "Cron jobs armed across your sessions."}
        </DialogDescription>
        {note !== null && rows.length > 0 ? (
          <p id={noteId} role="status" className="mb-2 text-13 leading-[1.45] text-muted-foreground">
            {note}
          </p>
        ) : null}
        {rows.length === 0 ? null : (
          <ul aria-label="Cron jobs" className="min-h-0 overflow-y-auto">
            {rows.map((row) => (
              <ScheduleRow
                key={`${row.chatId} ${row.job.jobId}`}
                row={row}
                ownerLabel={ownerLabels.get(row.chatId) ?? row.projectPath}
                blocked={note !== null}
                noteId={noteId}
              />
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
