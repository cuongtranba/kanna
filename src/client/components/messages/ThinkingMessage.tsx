import { memo } from "react"
import type { TranscriptMessageOf } from "#shared/types.ts"
import { ThinkingBlock } from "#client/components/messages/ThinkingBlock.tsx"

interface Props {
  message: TranscriptMessageOf<"assistant_thinking">
}

export const ThinkingMessage = memo(({ message }: Props) => {
  return (
    <div className="px-0.5 w-full max-w-[70ch]">
      <ThinkingBlock content={message.text} />
    </div>
  )
})
