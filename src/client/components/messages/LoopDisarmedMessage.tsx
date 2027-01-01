import { CircleCheck, CircleSlash, Clock, Hand, TriangleAlert } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "#client/lib/utils.ts"
import { TruncatedText } from "#client/components/ui/truncated-text.tsx"
import type { TranscriptMessageOf } from "#shared/types.ts"

interface Props {
  message: TranscriptMessageOf<"loop_disarmed">
}

interface DisarmCopy {
  Icon: LucideIcon
  iconClass: string
  title: string
  detail: string | null
}

const DISARM_COPY: Record<TranscriptMessageOf<"loop_disarmed">["reason"], DisarmCopy> = {
  user_send: {
    Icon: Hand,
    iconClass: "text-muted-foreground",
    title: "Loop stopped by your message",
    detail:
      "Your message took over the armed loop and disarmed it — sending a message never resumes a loop, it stops one. It will not pick itself back up.",
  },
  repeated_failures: {
    Icon: TriangleAlert,
    iconClass: "text-destructive-text",
    title: "Loop stopped after repeated failures",
    detail:
      "Kanna disarmed the loop because its iterations kept failing. Read the failed approaches in the tracking file before re-arming it.",
  },
  time_budget: {
    Icon: Clock,
    iconClass: "text-muted-foreground",
    title: "Loop stopped at its time budget",
    detail:
      "The loop used up the time budget it was armed with, so Kanna disarmed it. The task list shows what was finished; resume the loop to continue with a fresh budget.",
  },
  goal_met: {
    Icon: CircleCheck,
    iconClass: "text-muted-foreground",
    title: "Loop finished",
    detail: "The goal was met, so the loop disarmed itself.",
  },
  chat_deleted: {
    Icon: CircleSlash,
    iconClass: "text-muted-foreground",
    title: "Loop disarmed",
    detail: "The session was deleted.",
  },
}

export function LoopDisarmedMessage({ message }: Props) {
  const { Icon, iconClass, title, detail } = DISARM_COPY[message.reason]
  const hasLocation = message.trackingFileRel !== undefined || message.workdirAbs !== undefined

  return (
    <div className="px-0.5">
      <div className="flex items-start gap-2">
        <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconClass)} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-foreground">{title}</div>

          {detail ? <p className="mt-1 text-sm text-foreground">{detail}</p> : null}

          {hasLocation ? (
            <div className="mt-2 flex flex-col gap-0.5 text-13 text-muted-foreground">
              {message.trackingFileRel !== undefined ? (
                <TruncatedText tooltip={message.trackingFileRel} inline>
                  <span>
                    Plan <span className="font-mono">{message.trackingFileRel}</span>
                  </span>
                </TruncatedText>
              ) : null}
              {message.workdirAbs !== undefined ? (
                <TruncatedText tooltip={message.workdirAbs} inline>
                  <span>
                    Worktree <span className="font-mono">{message.workdirAbs}</span>
                  </span>
                </TruncatedText>
              ) : null}
            </div>
          ) : null}

          {message.resumable ? (
            <p className="mt-2 text-13 text-muted-foreground">
              This loop can be re-armed with the <span className="font-mono">resume_loop</span> tool.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}
