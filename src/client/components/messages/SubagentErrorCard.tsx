import { AlertTriangle, KeyRound, RotateCw } from "lucide-react"
import type { SubagentErrorCode } from "../../../shared/types"

const ERROR_ACTION_CLASS =
  "inline-flex items-center gap-1.5 rounded-[7px] px-1.5 py-1 text-13 text-footer-text transition-colors duration-150 hover:bg-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"

interface SubagentErrorCardProps {
  error: { code: SubagentErrorCode; message: string }
  runId: string
  subagentId: string | null
  onRetry?: () => void
  onOpenSettings?: () => void
}

function badgeText(code: SubagentErrorCode) {
  switch (code) {
    case "AUTH_REQUIRED": return "Auth required"
    case "UNKNOWN_SUBAGENT": return "Unknown subagent"
    case "MANUAL_ONLY": return "Manual only"
    case "LOOP_DETECTED": return "Loop detected"
    case "DEPTH_EXCEEDED": return "Depth exceeded"
    case "TIMEOUT": return "Timeout"
    case "PROVIDER_ERROR": return "Provider error"
    case "INTERRUPTED": return "Interrupted"
    case "USER_CANCELLED": return "Cancelled by you"
    default: return "Error"
  }
}

export function SubagentErrorCard({ error, runId, onRetry, onOpenSettings }: SubagentErrorCardProps) {
  const canRetry = error.code === "TIMEOUT" || error.code === "PROVIDER_ERROR"
  const canOpenSettings = error.code === "AUTH_REQUIRED"
  return (
    <div
      data-testid={`subagent-error:${runId}`}
      className="rounded-[14px] border border-destructive/20 bg-destructive/5 px-[17px] py-3 text-sm"
    >
      <div className="flex items-center gap-2 font-[550] text-destructive-text">
        <AlertTriangle aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />
        <span className="min-w-0 break-words">{badgeText(error.code)}</span>
      </div>
      <p className="mt-1 break-words text-foreground">{error.message}</p>
      <div className="mt-2 flex gap-2">
        {canOpenSettings && onOpenSettings && (
          <button type="button" onClick={onOpenSettings} className={ERROR_ACTION_CLASS}>
            <KeyRound aria-hidden strokeWidth={1.7} className="size-3.5" /> Open settings
          </button>
        )}
        {canRetry && onRetry && (
          <button type="button" onClick={onRetry} className={ERROR_ACTION_CLASS}>
            <RotateCw aria-hidden strokeWidth={1.7} className="size-3.5" /> Retry
          </button>
        )}
      </div>
    </div>
  )
}
