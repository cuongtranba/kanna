import { FileText } from "lucide-react"
import type { TranscriptMessageOf } from "../../../shared/types"
import { fileNameOfPath } from "../../lib/pathUtils"

interface Props {
  message: TranscriptMessageOf<"memory_loaded">
}

export function MemoryLoadedMessage({ message }: Props) {
  const base = fileNameOfPath(message.path)
  const dir = message.path.slice(0, message.path.lastIndexOf(base))

  return (
    <div className="flex items-center gap-2 text-13 text-muted-foreground">
      <FileText className="size-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
      <span className="shrink-0">Loaded</span>
      <span className="min-w-0 truncate font-mono text-xs">
        {dir ? <span>{dir}</span> : null}
        <span className="text-footer-text">{base}</span>
      </span>
    </div>
  )
}
