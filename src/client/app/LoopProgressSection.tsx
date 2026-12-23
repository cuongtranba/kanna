import { StateMark } from "#client/components/ui/state-mark.tsx"
import { Archive, Check, CircleDashed, CircleHelp, Clock, ListChecks, Loader2, Lock, TriangleAlert } from "lucide-react"
import type { LoopProgressSnapshot, LoopRowStatus } from "#shared/types.ts"
import { formatLocal } from "#client/lib/autoContinueTime.ts"
import { Button } from "#client/components/ui/button.tsx"
import { cn } from "#client/lib/utils.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"

const ROW_STATUS_CONFIG: Record<
  LoopRowStatus,
  { Icon: typeof Check; iconClass: string; textClass: string }
> = {
  done: { Icon: Check, iconClass: "text-success-text", textClass: "text-muted-foreground" },
  running: { Icon: Loader2, iconClass: "text-foreground animate-spin", textClass: "text-foreground font-medium" },
  pending: { Icon: CircleDashed, iconClass: "text-muted-foreground", textClass: "text-muted-foreground" },
  blocked: { Icon: Lock, iconClass: "text-muted-foreground/60", textClass: "text-muted-foreground/60" },
  failed: { Icon: TriangleAlert, iconClass: "text-destructive", textClass: "text-muted-foreground line-through decoration-destructive/40" },
  missing: { Icon: CircleHelp, iconClass: "text-muted-foreground", textClass: "text-muted-foreground italic" },
}

function liveWorkerLabel(rows: LoopProgressSnapshot["rows"]): string {
  const live = rows.filter((row) => row.status === "running").length
  return live > 1 ? `${live} workers running` : "Loop running"
}

function HeaderAccessory({
  armed,
  rows,
  completed,
  total,
}: {
  armed: boolean
  rows: LoopProgressSnapshot["rows"]
  completed: number
  total: number
}) {
  if (armed) {
    return (
      <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
        <StateMark tone="active" className="text-foreground" />
        {liveWorkerLabel(rows)}
      </span>
    )
  }
  if (total === 0) return null
  return (
    <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">
      {completed}/{total} completed
    </span>
  )
}

interface Props {
  loopProgress: LoopProgressSnapshot
  onResume?: (scheduleId: string) => Promise<void>
  onRecreateLegacyTasks?: () => Promise<void>
  onDismissLegacyTasks?: () => Promise<void>
}

function legacyTasksLabel(count: number): string {
  return count === 1
    ? "1 unfinished task in Kanna's retired task list"
    : `${String(count)} unfinished tasks in Kanna's retired task list`
}

function LegacyTasksAction({
  command,
  chatId,
  label,
  variant,
  run,
}: {
  command: "chat.recreateLegacyTasks" | "chat.dismissLegacyTasks"
  chatId: string
  label: string
  variant: "secondary" | "ghost"
  run: () => Promise<void>
}) {
  const pendingKey = pendingActionKey(command, chatId)
  const pending = usePendingAction(pendingKey)
  return (
    <Button
      variant={variant}
      size="sm"
      className="shrink-0"
      pending={pending}
      onClick={() => runPendingAction(pendingKey, run)}
    >
      {label}
    </Button>
  )
}

function ResumeNowButton({
  scheduleId,
  onResume,
}: {
  scheduleId: string
  onResume: (scheduleId: string) => Promise<void>
}) {
  const pendingKey = pendingActionKey("autoContinue.resumeNow", scheduleId)
  const pending = usePendingAction(pendingKey)
  return (
    <Button
      variant="secondary"
      size="sm"
      className="ml-auto"
      pending={pending}
      onClick={() => runPendingAction(pendingKey, () => onResume(scheduleId))}
    >
      Resume now
    </Button>
  )
}

export function hasLoopProgressContent(loopProgress: LoopProgressSnapshot): boolean {
  return loopProgress.armed || loopProgress.rows.length > 0 || loopProgress.rateLimit !== null || loopProgress.legacyUnfinished > 0
}

export function LoopProgressSection({ loopProgress, onResume, onRecreateLegacyTasks, onDismissLegacyTasks }: Props) {
  const { armed, rows, rateLimit, completed, total, legacyUnfinished } = loopProgress
  if (!hasLoopProgressContent(loopProgress)) return null

  return (
    <div className="w-full">
      <div className="rounded-2xl border border-border overflow-hidden">
        <h3 className="font-medium text-foreground text-sm p-3 px-4 bg-card border-b border-border flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-muted-foreground" />
          {armed ? "Progress" : "Tasks"}
          <HeaderAccessory armed={armed} rows={rows} completed={completed} total={total} />
        </h3>

        {rateLimit ? (
          <div className="flex items-center gap-3 px-4 py-2.5 bg-amber-500/[0.06] border-b border-border">
            <Clock className="h-4 w-4 flex-shrink-0 text-amber-500 dark:text-amber-400" />
            <span className="text-sm text-foreground">
              {rateLimit.scheduled ? "Resumes" : "Usage limit — resets"} {formatLocal(rateLimit.resetAt, rateLimit.tz)}
            </span>
            {onResume ? (
              <ResumeNowButton scheduleId={rateLimit.scheduleId} onResume={onResume} />
            ) : null}
          </div>
        ) : null}

        {legacyUnfinished > 0 ? (
          <div className="flex items-center gap-3 px-4 py-2.5 bg-background border-b border-border">
            <Archive className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
            <span className="min-w-0 text-sm text-muted-foreground truncate">{legacyTasksLabel(legacyUnfinished)}</span>
            <span className="ml-auto flex shrink-0 items-center gap-2">
              {onDismissLegacyTasks ? (
                <LegacyTasksAction
                  command="chat.dismissLegacyTasks"
                  chatId={loopProgress.chatId}
                  label="Dismiss"
                  variant="ghost"
                  run={onDismissLegacyTasks}
                />
              ) : null}
              {onRecreateLegacyTasks ? (
                <LegacyTasksAction
                  command="chat.recreateLegacyTasks"
                  chatId={loopProgress.chatId}
                  label="Recreate as native tasks"
                  variant="secondary"
                  run={onRecreateLegacyTasks}
                />
              ) : null}
            </span>
          </div>
        ) : null}

        {rows.length === 0 && armed ? (
          <div className="px-4 py-3 text-sm text-muted-foreground bg-background">
            Waiting for the first chunk…
          </div>
        ) : null}

        {rows.length === 0 ? null : (
          <div>
            {rows.map((row, index) => {
              const isLast = index === rows.length - 1
              const { Icon, iconClass, textClass } = ROW_STATUS_CONFIG[row.status]
              return (
                <div
                  key={row.runId}
                  className={cn(
                    "flex items-center gap-3 px-4 py-2.5 bg-background",
                    !isLast && "border-b border-border",
                  )}
                >
                  <Icon className={cn("h-4 w-4 flex-shrink-0", iconClass)} />
                  <span className={cn("text-sm truncate", textClass)}>{row.label}</span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
