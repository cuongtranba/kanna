import { useId, type ReactNode } from "react"
import { ChevronRight, Circle, CircleHelp, ListChecks, Lock, TriangleAlert, type LucideIcon } from "lucide-react"
import type { LoopRowStatus } from "#shared/types.ts"
import { useTaskListCardStore } from "#client/components/messages/TaskListCard.store.ts"
import { WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"
import { statusMotionClass } from "#client/lib/statusLabel.ts"
import { cn } from "#client/lib/utils.ts"

export interface TaskListRow {
  readonly id: string
  readonly label: string
  readonly status: LoopRowStatus
}

const STATUS_CONFIG: Record<LoopRowStatus, {
  readonly icon: LucideIcon | WorkspaceIconName
  readonly word: string
  readonly iconClass: string
  readonly textClass: string
  readonly liveMotionClass: string
}> = {
  done: { icon: "done", word: "Done", iconClass: "text-status-done", textClass: "text-muted-foreground", liveMotionClass: "" },
  running: { icon: "run", word: "In progress", iconClass: "text-status-running", textClass: "font-[550] text-foreground", liveMotionClass: statusMotionClass("running") },
  pending: { icon: Circle, word: "Pending", iconClass: "text-muted-foreground", textClass: "text-foreground", liveMotionClass: "" },
  blocked: { icon: Lock, word: "Blocked", iconClass: "text-muted-foreground", textClass: "text-muted-foreground", liveMotionClass: "" },
  failed: { icon: TriangleAlert, word: "Failed", iconClass: "text-destructive-text", textClass: "text-muted-foreground line-through", liveMotionClass: "" },
  missing: { icon: CircleHelp, word: "Missing", iconClass: "text-muted-foreground", textClass: "text-muted-foreground italic", liveMotionClass: "" },
}

const CURRENT_STEP_ORDER: readonly LoopRowStatus[] = ["running", "pending", "blocked", "missing"]

function currentStep(rows: readonly TaskListRow[]): TaskListRow | null {
  for (const status of CURRENT_STEP_ORDER) {
    const row = rows.find((candidate) => candidate.status === status)
    if (row) return row
  }
  return null
}

function StatusIcon({ status, live }: { readonly status: LoopRowStatus; readonly live: boolean }) {
  const { icon: Icon, iconClass, liveMotionClass } = STATUS_CONFIG[status]
  const className = cn("size-4 shrink-0", iconClass, live && liveMotionClass)
  return typeof Icon === "string"
    ? <WorkspaceIcon name={Icon} className={className} />
    : <Icon aria-hidden strokeWidth={1.7} className={className} />
}

function centerInList(row: HTMLLIElement | null) {
  const list = row?.parentElement
  if (!row || !list) return
  const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top
  list.scrollTop += offset - (list.clientHeight - row.clientHeight) / 2
}

interface Props {
  readonly chatId: string
  readonly title: string
  readonly rows: readonly TaskListRow[]
  readonly completed: number
  readonly total: number
  readonly live: boolean
  readonly emptyLabel?: string
  readonly activity?: ReactNode
  readonly notice?: ReactNode
}

export function TaskListCard({ chatId, title, rows, completed, total, live, emptyLabel, activity, notice }: Props) {
  const listId = useId()
  const open = useTaskListCardStore((state) => state.expandedByChat[chatId] === true)
  const toggleTaskList = useTaskListCardStore((state) => state.toggleTaskList)

  const expandable = rows.length > 0
  const expanded = expandable && open
  const current = currentStep(rows)
  const failed = rows.filter((row) => row.status === "failed").length
  const settledLabel = failed > 0 ? "No steps left" : "All tasks completed"
  const summary = current?.label ?? (expandable ? settledLabel : emptyLabel)

  const header = (
    <>
      {current && !expanded
        ? <StatusIcon status={current.status} live={live} />
        : <ListChecks aria-hidden strokeWidth={1.7} className="size-4 shrink-0 text-muted-foreground" />}
      <span className="shrink-0 font-[550] text-foreground">{title}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{expanded ? null : summary}</span>
      {activity ? <span className={cn("flex shrink-0 text-xs text-muted-foreground", !expanded && "max-sm:hidden")}>{activity}</span> : null}
      {failed > 0 ? <span className="shrink-0 text-xs text-destructive-text tabular-nums">{failed} failed</span> : null}
      {total > 0 ? (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {completed}/{total}<span className="sr-only"> completed</span>
        </span>
      ) : null}
    </>
  )

  return (
    <div className="w-full overflow-hidden rounded-[14px] border border-box-line">
      <h3 className="text-sm font-normal">
        {expandable ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={expanded ? listId : undefined}
            onClick={() => toggleTaskList(chatId)}
            className="flex min-h-11 w-full items-center gap-2 px-[17px] py-2.5 text-left hover:bg-row-hover focus-visible:-outline-offset-2"
          >
            {header}
            <ChevronRight
              aria-hidden
              strokeWidth={1.7}
              className={cn("size-4 shrink-0 text-chevron transition-transform duration-200 motion-reduce:transition-none", expanded && "rotate-90")}
            />
          </button>
        ) : (
          <div className="flex min-h-11 items-center gap-2 px-[17px] py-2.5">{header}</div>
        )}
      </h3>
      {notice}
      {expanded ? (
        <ul id={listId} tabIndex={0} aria-label={title} className="relative max-h-64 overflow-y-auto overscroll-contain border-t border-border py-1.5 focus-visible:-outline-offset-2">
          {rows.map((row) => (
            <li key={row.id} ref={row === current ? centerInList : undefined} className="flex items-start gap-2 px-[17px] py-1.5 text-sm">
              <span className="flex h-[1.45em] items-center"><StatusIcon status={row.status} live={live} /></span>
              <span className={cn("min-w-0 break-words", STATUS_CONFIG[row.status].textClass)}>
                <span className="sr-only">{STATUS_CONFIG[row.status].word}: </span>
                {row.label}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
