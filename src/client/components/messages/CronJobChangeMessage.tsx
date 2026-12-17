import { CalendarClock } from "lucide-react"
import type { TranscriptMessageOf } from "../../../shared/types"

interface Props {
  message: TranscriptMessageOf<"cron_job_change">
}

export function CronJobChangeMessage({ message }: Props) {
  return (
    <div className="flex items-center gap-2 text-muted-foreground">
      <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words text-13">
        Cron job
        <span className="font-mono"> {message.jobId} </span>
        {message.change}
      </span>
    </div>
  )
}
