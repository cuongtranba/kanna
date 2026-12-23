import { Minimize } from "lucide-react"
import type { TranscriptMessageOf } from "#shared/types.ts"
import { MetaRow, MetaLabel, ExpandableRow, VerticalLineContainer } from "#client/components/messages/shared.tsx"
import { renderMarkdownToReact } from "#client/components/lexical/markdown/lexicalToReact.tsx"

interface Props {
  message: TranscriptMessageOf<"compact_summary">
}

export function CompactSummaryMessage({ message }: Props) {
  return (
    <MetaRow>
      <ExpandableRow
        expandedContent={
          <VerticalLineContainer className="my-3 text-sm">
            <div className="prose prose-sm dark:prose-invert max-w-none">
              {renderMarkdownToReact(message.summary)}
            </div>
          </VerticalLineContainer>
        }
      >
        <div className="relative flex size-5 items-center justify-center">
          <Minimize aria-hidden strokeWidth={1.7} className="size-4 text-muted-foreground" />
        </div>
        <MetaLabel>Summarized</MetaLabel>
      </ExpandableRow>
    </MetaRow>
  )
}
