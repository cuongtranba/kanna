import { cn } from "#client/lib/utils.ts"
import { TRANSCRIPT_CODE_CLASS } from "#client/components/messages/shared.tsx"

interface Props {
  json: string
}

export function RawJsonMessage({ json }: Props) {
  return (
    <div className="flex justify-start gap-3">
      <div className="max-w-[90%] flex-1">
        <pre className={cn(TRANSCRIPT_CODE_CLASS, "max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs")}>
          {json}
        </pre>
      </div>
    </div>
  )
}
