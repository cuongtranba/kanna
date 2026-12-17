import { Minimize, TriangleAlert } from "lucide-react"
import type { TranscriptMessageOf } from "../../../shared/types"
import { MetaRow, MetaLabel } from "./shared"
import { AnimatedShinyText } from "../ui/animated-shiny-text"

interface Props {
  message: TranscriptMessageOf<"status">
}

const STATUS_LABELS: Record<string, string> = {
  compacting: "Compacting...",
}

export function StatusMessage({ message }: Props) {
  if (message.persistent === true) return <PersistentStatusMessage status={message.status} />
  const label = STATUS_LABELS[message.status] || message.status

  return (
    <MetaRow className="grid grid-cols-[auto_1fr] items-center gap-1.5 text-sm">
      <div className="relative flex size-5 items-center justify-center">
        <Minimize aria-hidden strokeWidth={1.7} className="size-4 text-muted-foreground" />
      </div>
      <MetaLabel className="truncate text-left">
        <AnimatedShinyText animate>{label}</AnimatedShinyText>
      </MetaLabel>
    </MetaRow>
  )
}

function PersistentStatusMessage({ status }: { status: string }) {
  return (
    <MetaRow className="grid grid-cols-[auto_1fr] items-start gap-1.5 text-sm">
      <div className="relative flex size-5 items-center justify-center">
        <TriangleAlert aria-hidden strokeWidth={1.7} className="size-4 text-warning-text" />
      </div>
      <MetaLabel className="text-left min-w-0 break-words text-warning-text">{status}</MetaLabel>
    </MetaRow>
  )
}
