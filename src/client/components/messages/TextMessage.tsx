import { memo } from "react"
import type { TranscriptMessageOf } from "#shared/types.ts"
import { renderMessageMarkdown } from "#client/components/lexical/markdown/renderMessage.tsx"

export const TRANSCRIPT_PROSE_CLASS =
  "text-pretty prose dark:prose-invert w-full max-w-none text-16 leading-[1.65] text-foreground [&>:first-child]:mt-0 [&>:last-child]:mb-0 [&_p]:my-4 space-y-4"

interface Props {
  message: TranscriptMessageOf<"assistant_text">
}

export const TextMessage = memo(({ message }: Props) => {
  return (
    <div className={TRANSCRIPT_PROSE_CLASS}>
      {renderMessageMarkdown(message.text)}
    </div>
  )
})
