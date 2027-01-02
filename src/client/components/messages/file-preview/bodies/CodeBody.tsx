import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { useTextBodyContent } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import { PREVIEW_PRE_CLASS, TextBodyFrame } from "#client/components/messages/file-preview/bodies/TextBodyFrame.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"
import { ShikiHtmlStore } from "#client/components/messages/useShikiHtml.store.ts"
import { shikiLangOfFileName, useShikiHtml } from "#client/components/messages/useShikiHtml.ts"

function CodeBodyInner({ source }: { source: PreviewSource }) {
  const state = useTextBodyContent(source)
  const ready = state.status === "ready"
  const highlighted = useShikiHtml(ready ? state.content : "", ready ? shikiLangOfFileName(source.fileName) : null)

  if (ready && highlighted?.plainTail === "") {
    return <div className="p-3 text-xs [&_pre]:whitespace-pre-wrap [&_pre]:wrap-anywhere" dangerouslySetInnerHTML={{ __html: highlighted.html }} />
  }
  return (
    <TextBodyFrame state={state} shell={<pre className="sr-only" />}>
      {(content) => <pre className={PREVIEW_PRE_CLASS}>{content}</pre>}
    </TextBodyFrame>
  )
}

export const CodeBody = withScopedStore(ShikiHtmlStore, CodeBodyInner)
