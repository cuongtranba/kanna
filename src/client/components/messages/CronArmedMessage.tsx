import { useCallback } from "react"
import { CalendarClock, Check, Copy, Trash2 } from "lucide-react"
import { useCopyFeedback } from "#client/stores/copyFeedbackStore.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { pendingActionKey, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { TruncatedText } from "#client/components/ui/truncated-text.tsx"
import { formatCronCommand } from "#shared/cron/parse-command.ts"
import type { TranscriptMessageOf } from "#shared/types.ts"

interface Props {
  message: TranscriptMessageOf<"cron_armed">
  chatId?: string
  onRemove?: (jobId: string) => void
}

export function CronArmedMessage({ message, chatId, onRemove }: Props) {
  const { copied, copy } = useCopyFeedback()

  const editCommand = formatCronCommand(message)

  const handleCopyEdit = useCallback(() => { runDetached("copy cron edit command", copy(editCommand)) }, [copy, editCommand])

  const disarming = usePendingAction(pendingActionKey("cron.remove", chatId ?? "", message.jobId))

  const fires = message.upcomingFires ?? (message.nextFireAt !== null ? [message.nextFireAt] : [])

  return (
    <div className="px-0.5">
      <div className="flex items-start gap-2">
        <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-foreground">Cron job armed</span>
            <span className="font-mono text-13 text-muted-foreground">{message.jobId}</span>
            <span className="rounded-full bg-chip px-2 py-0.5 text-xs text-muted-foreground">
              {message.mode === "inline" ? "inline · runs in this session" : "spawn · new session per run"}
            </span>
          </div>
        </div>
      </div>

      <TruncatedText tooltip={message.instruction} className="mt-1.5 text-sm text-foreground">
        {message.instruction}
      </TruncatedText>

      <div className="mt-2 space-y-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-13 text-muted-foreground">
          <span>
            {message.scheduleHuman}
            {message.scheduleHuman !== message.scheduleText ? (
              <span className="ml-1.5 font-mono opacity-70">{message.scheduleText}</span>
            ) : null}
          </span>
          {message.model ? (
            <span className="font-mono">{message.model}</span>
          ) : null}
          {message.mode === "spawn" && message.cwd ? (
            <TruncatedText tooltip={message.cwd} className="max-w-48" inline>
              <span className="font-mono">{message.cwd}</span>
            </TruncatedText>
          ) : null}
        </div>

        {fires.length > 0 ? (
          <div className="flex flex-col gap-0.5 text-13 tabular-nums text-muted-foreground">
            {fires.map((fireAt, i) => (
              <span key={fireAt}>
                {i === 0 ? "next" : `   ${i + 1}.`} {new Date(fireAt).toLocaleString()}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {message.mode === "inline" ? (
        <p className="mt-2 text-13 text-muted-foreground">
          Context is cleared before every run — this session becomes a monitoring view.
        </p>
      ) : null}

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-[9px] border border-border px-2.5 py-1.5 text-13 text-foreground transition-colors duration-150 hover:bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
          onClick={handleCopyEdit}
        >
          {copied
            ? <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
            : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          {copied ? "Copied" : "Edit"}
        </button>
        {onRemove ? (
          <button
            type="button"
            aria-label={`Disarm cron job ${message.jobId}`}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-border px-2.5 py-1.5 text-13 text-muted-foreground transition-colors duration-150 hover:border-destructive/50 hover:text-destructive-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-60"
            disabled={disarming}
            aria-busy={disarming || undefined}
            onClick={() => onRemove(message.jobId)}
          >
            {disarming ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            Disarm
          </button>
        ) : null}
      </div>
    </div>
  )
}
