import { MermaidDiagram } from "#client/components/messages/MermaidDiagram.tsx"
import { useTextBodyContent } from "./textLoader"
import { TextBodyFrame } from "./TextBodyFrame"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

export function MermaidBody({ source }: { source: PreviewSource }) {
  const state = useTextBodyContent(source)
  return (
    <TextBodyFrame state={state} shell={<div className="hidden" />} readyClassName="p-4">
      {(content) => <MermaidDiagram source={content} />}
    </TextBodyFrame>
  )
}
