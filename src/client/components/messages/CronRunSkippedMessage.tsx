import { SkipForward } from "lucide-react"
import type { TranscriptMessageOf } from "#shared/types.ts"

interface Props {
  message: TranscriptMessageOf<"cron_run_skipped">
}

export function CronRunSkippedMessage({ message }: Props) {
  const count = message.missedCount ?? 1
  return (
    <div className="flex items-center gap-2 text-muted-foreground">
      <SkipForward className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words text-13 tabular-nums">
        {count === 1 ? "Cron run skipped" : `Cron runs skipped ${count}×`}
        <span className="font-mono"> {message.jobId}</span>
        {" — "}
        {describeSkip(message.reason)}
      </span>
    </div>
  )
}

function describeSkip(reason: TranscriptMessageOf<"cron_run_skipped">["reason"]): string {
  switch (reason) {
    case "chat_busy":
      return "session was busy"
    case "previous_run_active":
      return "previous run still running"
    case "background_work_pending":
      return "session was waiting on background work"
    case "server_offline":
      return "missed while the server was offline"
  }
}
