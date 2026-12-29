import { Info, Minimize, TriangleAlert } from "lucide-react"
import type { TranscriptMessageOf } from "#shared/types.ts"
import { MetaRow, MetaLabel } from "#client/components/messages/shared.tsx"
import { AnimatedShinyText } from "#client/components/ui/animated-shiny-text.tsx"

interface Props {
  message: TranscriptMessageOf<"status">
}

const STATUS_LABELS: Record<string, string> = {
  compacting: "Compacting...",
}

export function StatusMessage({ message }: Props) {
  if (message.persistent === true) return message.tone === "info" ? <InfoStatusMessage status={message.status} /> : <PersistentStatusMessage status={message.status} />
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

function InfoStatusMessage({ status }: { status: string }) {
  return (
    <MetaRow className="grid grid-cols-[auto_1fr] items-start gap-1.5 text-sm">
      <div className="relative flex size-5 items-center justify-center">
        <Info aria-hidden strokeWidth={1.7} className="size-4 text-muted-foreground" />
      </div>
      <MetaLabel className="text-left min-w-0 break-words">{status}</MetaLabel>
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
