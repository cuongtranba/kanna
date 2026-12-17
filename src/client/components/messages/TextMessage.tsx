import { memo } from "react"
import type { TranscriptMessageOf } from "#shared/types.ts"
import { renderMessageMarkdown } from "#client/components/lexical/markdown/renderMessage.tsx"

interface Props {
  message: TranscriptMessageOf<"assistant_text">
}

export const TextMessage = memo(({ message }: Props) => {
  return (
    <div className="text-pretty prose prose-sm dark:prose-invert px-0.5 w-full max-w-[70ch] space-y-4">
      {renderMessageMarkdown(message.text)}
    </div>
  )
})
