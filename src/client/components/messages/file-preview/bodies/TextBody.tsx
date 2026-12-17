import { useTextBodyContent } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import { PREVIEW_PRE_CLASS, TextBodyFrame } from "#client/components/messages/file-preview/bodies/TextBodyFrame.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

export function TextBody({ source }: { source: PreviewSource }) {
  const state = useTextBodyContent(source)
  return (
    <TextBodyFrame state={state} shell={<pre className="sr-only" />}>
      {(content) => <pre className={PREVIEW_PRE_CLASS}>{content}</pre>}
    </TextBodyFrame>
  )
}
