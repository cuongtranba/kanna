import { useTextBodyContent } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import { TextBodyFrame } from "#client/components/messages/file-preview/bodies/TextBodyFrame.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

const SCRIPTS_WITHOUT_KANNA_ORIGIN = "allow-scripts"

export function HtmlBody({ source }: { source: PreviewSource }) {
  const state = useTextBodyContent(source)
  if (state.status !== "ready") {
    return <TextBodyFrame state={state} shell={<div className="hidden" />}>{() => null}</TextBodyFrame>
  }
  return (
    <iframe
      srcDoc={state.content}
      title={source.displayName}
      sandbox={SCRIPTS_WITHOUT_KANNA_ORIGIN}
      className="block h-full min-h-[320px] w-full border-0"
    />
  )
}
