import { useMemo } from "react"
import { prettifyJson } from "#client/components/messages/attachmentPreview.ts"
import { useTextBodyContent } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import { PREVIEW_PRE_CLASS, TextBodyFrame } from "#client/components/messages/file-preview/bodies/TextBodyFrame.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

export function JsonBody({ source }: { source: PreviewSource }) {
  const state = useTextBodyContent(source)
  const pretty = useMemo(() => (state.status === "ready" ? prettifyJson(state.content) : ""), [state])
  return (
    <TextBodyFrame state={state} shell={<pre className="sr-only" />}>
      {() => <pre className={PREVIEW_PRE_CLASS}>{pretty}</pre>}
    </TextBodyFrame>
  )
}
