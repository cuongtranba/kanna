import { Minimize, TriangleAlert } from "lucide-react"
import type { TranscriptMessageOf } from "#shared/types.ts"
import { MetaRow, MetaLabel } from "#client/components/messages/shared.tsx"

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
    <MetaRow className={`grid grid-cols-[auto_1fr] items-center gap-1.5 text-sm animate-pulse`}>

      <div className={`w-5 h-5 relative flex items-center justify-center`}>


        <Minimize className={`h-4.5 w-4.5 text-muted-foreground`} />
      </div>
      <MetaLabel className={`text-left transition-opacity duration-200 truncate`}>{label}</MetaLabel>


    </MetaRow>
  )
}

function PersistentStatusMessage({ status }: { status: string }) {
  return (
    <MetaRow className="grid grid-cols-[auto_1fr] items-start gap-1.5 text-sm">
      <div className="w-5 h-5 relative flex items-center justify-center">
        <TriangleAlert className="h-4 w-4 text-warning-text" />
      </div>
      <MetaLabel className="text-left min-w-0 break-words text-warning-text">{status}</MetaLabel>
    </MetaRow>
  )
}
