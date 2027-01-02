import { useMemo } from "react"
import { Clock } from "lucide-react"
import { StateMark } from "#client/components/ui/state-mark.tsx"
import { TaskListCard, type TaskListRow } from "#client/components/messages/TaskListCard.tsx"
import type { LoopProgressSnapshot } from "#shared/types.ts"
import { formatLocal } from "#client/lib/autoContinueTime.ts"
import { Button } from "#client/components/ui/button.tsx"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"

function liveWorkerLabel(rows: LoopProgressSnapshot["rows"]): string {
  const live = rows.filter((row) => row.status === "running").length
  return live > 1 ? `${live} workers running` : "Loop running"
}

interface Props {
  loopProgress: LoopProgressSnapshot
  chatWorking: boolean
  onResume?: (scheduleId: string) => Promise<void>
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
  return loopProgress.armed || loopProgress.rows.length > 0 || loopProgress.rateLimit !== null
}

export function LoopProgressSection({ loopProgress, chatWorking, onResume }: Props) {
  const { chatId, armed, rows, rateLimit, completed, total } = loopProgress
  const taskRows = useMemo(
    () => rows.map((row): TaskListRow => ({ id: row.runId, label: row.label, status: row.status })),
    [rows],
  )
  if (!hasLoopProgressContent(loopProgress)) return null

  return (
    <TaskListCard
      chatId={chatId}
      title={armed ? "Progress" : "Tasks"}
      rows={taskRows}
      completed={completed}
      total={total}
      live={armed || chatWorking}
      emptyLabel={armed ? "Waiting for the first chunk…" : undefined}
      activity={armed ? (
        <span className="inline-flex items-center gap-1.5">
          <StateMark tone="active" working={chatWorking} className="text-foreground" />
          {liveWorkerLabel(rows)}
        </span>
      ) : null}
      notice={rateLimit ? (
        <div className="flex items-center gap-3 border-t border-border bg-warning/10 px-[17px] py-2.5">
          <Clock aria-hidden className="size-4 shrink-0 text-warning-text" />
          <span className="min-w-0 break-words text-sm text-foreground">
            {rateLimit.scheduled ? "Resumes" : "Usage limit — resets"} {formatLocal(rateLimit.resetAt, rateLimit.tz)}
          </span>
          {onResume ? (
            <ResumeNowButton scheduleId={rateLimit.scheduleId} onResume={onResume} />
          ) : null}
        </div>
      ) : null}
    />
  )
}
