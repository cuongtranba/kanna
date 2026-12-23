import { renderMarkdownBlocks } from "#client/components/lexical/markdown/renderMessage.tsx"
import { useTextBodyContent } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import { TextBodyFrame } from "#client/components/messages/file-preview/bodies/TextBodyFrame.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

export function MarkdownBody({ source }: { source: PreviewSource }) {
  const state = useTextBodyContent(source)
  return (
    <TextBodyFrame state={state} shell={<div className="prose hidden" />}>
      {(content) => (
        <div className="prose prose-sm prose-invert max-w-none rounded-xl border border-border bg-background p-4">
          {renderMarkdownBlocks(content)}
        </div>
      )}
    </TextBodyFrame>
  )
}
