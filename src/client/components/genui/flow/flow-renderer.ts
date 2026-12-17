import type { FlowLayout } from "#client/components/genui/flow/flow-layout.ts"

export interface FlowRendererProps {
  layout: FlowLayout
  height: number
  label: string
  selectedId: string | null
  onSelect: (nodeId: string | null) => void
}
