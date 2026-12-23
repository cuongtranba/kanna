import { Loader2, X } from "lucide-react"
import { AnimatedShinyText } from "#client/components/ui/animated-shiny-text.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { CARD_BOX, CARD_GHOST_ACTION, TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { cn } from "#client/lib/utils.ts"

const STATUS_LABELS: Record<string, string> = {
  connecting: "Connecting...",
  acquiring_sandbox: "Booting...",
  initializing: "Initializing...",
  starting: "Starting...",
  running: "Running...",
  waiting_for_user: "Waiting...",
  failed: "Failed",
}

interface ProcessingMessageProps {
  status?: string
  changedFiles?: boolean
  onViewChanges?: () => void
}

export function ProcessingMessage({ status, changedFiles = false, onViewChanges }: ProcessingMessageProps) {
  const label = (status ? STATUS_LABELS[status] : undefined) || "Processing..."
  const isFailed = status === "failed"

  return (
    <div data-turn-outcome="running" className={cn(CARD_BOX, "mt-0.5 flex flex-wrap items-center gap-x-[9px] gap-y-1")}>
      <span role="status" className="flex min-w-0 items-center gap-[9px] px-2.5 py-2 text-sm leading-[1.45] text-foreground">
        {isFailed ? (
          <X aria-hidden strokeWidth={1.7} className="size-4 shrink-0 text-destructive-text" />
        ) : (
          <Loader2 aria-hidden strokeWidth={1.7} className="size-4 shrink-0 animate-spin text-muted-foreground" />
        )}
        <AnimatedShinyText className="ml-0 min-w-0 truncate text-sm">{label}</AnimatedShinyText>
      </span>
      {changedFiles && onViewChanges ? (
        <Button variant="none" size="none" onClick={onViewChanges} className={cn(TOUCH_HIT_AREA, "ml-auto shrink-0", CARD_GHOST_ACTION)}>
          <WorkspaceIcon name="code" />
          View changes
        </Button>
      ) : null}
    </div>
  )
}
