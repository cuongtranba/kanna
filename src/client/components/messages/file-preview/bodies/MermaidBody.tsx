import { MermaidDiagram } from "#client/components/messages/MermaidDiagram.tsx"
import { useTextBodyContent } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import { TextBodyFrame } from "#client/components/messages/file-preview/bodies/TextBodyFrame.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

export function MermaidBody({ source }: { source: PreviewSource }) {
  const state = useTextBodyContent(source)
  return (
    <TextBodyFrame state={state} shell={<div className="hidden" />} readyClassName="p-4">
      {(content) => <MermaidDiagram source={content} />}
    </TextBodyFrame>
  )
}
