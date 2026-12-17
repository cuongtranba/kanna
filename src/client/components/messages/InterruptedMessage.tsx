import { CircleSlash } from "lucide-react"
import type { TranscriptMessageOf } from "../../../shared/types"

interface Props {
  message: TranscriptMessageOf<"interrupted">
}

export function InterruptedMessage({ message: _message }: Props) {
  return (
    <div className="flex items-center justify-end gap-1.5 text-13 text-muted-foreground">
      <CircleSlash aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />
      <span>Interrupted</span>
    </div>
  )
}
