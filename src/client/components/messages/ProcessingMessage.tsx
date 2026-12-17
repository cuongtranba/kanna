import { Loader2, X } from "lucide-react"
import { MetaRow, MetaContent } from "./shared"
import { AnimatedShinyText } from "../ui/animated-shiny-text"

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
}

export function ProcessingMessage({ status }: ProcessingMessageProps) {
  const label = (status ? STATUS_LABELS[status] : undefined) || "Processing..."
  const isFailed = status === "failed"

  return (
    <MetaRow className="ml-[1px]">
      <MetaContent>
        {isFailed ? (
          <X aria-hidden strokeWidth={1.7} className="size-4 text-destructive-text" />
        ) : (
          <Loader2 aria-hidden strokeWidth={1.7} className="size-4 animate-spin text-muted-foreground" />
        )}
        <AnimatedShinyText className="ml-[1px] text-sm">
          {label}
        </AnimatedShinyText>
      </MetaContent>
    </MetaRow>
  )
}
