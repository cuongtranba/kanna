import { useCallback } from "react"
import { CalendarX2, Check, Copy } from "lucide-react"
import { useCopyFeedback } from "#client/stores/copyFeedbackStore.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import type { TranscriptMessageOf } from "#shared/types.ts"

interface Props {
  message: TranscriptMessageOf<"cron_command_error">
}

export function CronCommandErrorMessage({ message }: Props) {
  const { copied, copy } = useCopyFeedback()
  const suggestion = message.suggestion

  const handleCopy = useCallback(() => {
    if (suggestion === undefined) return
    runDetached("copy cron fix", copy(suggestion))
  }, [copy, suggestion])

  return (
    <div className="rounded-[14px] border border-destructive/20 bg-destructive/5 px-[17px] py-3">
      <div className="flex items-center gap-2">
        <CalendarX2 className="h-4 w-4 shrink-0 text-destructive-text" aria-hidden="true" />
        <span className="text-sm font-medium text-foreground">Invalid /cron command</span>
      </div>
      {message.input !== undefined ? (
        <code className="mt-1.5 block truncate rounded-[9px] bg-code-bg px-2.5 py-1.5 font-mono text-13 text-muted-foreground">
          {message.input}
        </code>
      ) : null}
      <p className="mt-1.5 text-sm text-foreground">{message.message}</p>
      {suggestion !== undefined ? (
        <div className="mt-2 flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-[9px] bg-code-bg px-2.5 py-1.5 font-mono text-xs text-foreground">
            {suggestion}
          </code>
          <button
            type="button"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-[9px] border border-border px-2.5 py-1.5 text-13 text-foreground transition-colors duration-150 hover:bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
            onClick={handleCopy}
          >
            {copied
              ? <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
              : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            {copied ? "Copied" : "Copy fix"}
          </button>
        </div>
      ) : null}
    </div>
  )
}
