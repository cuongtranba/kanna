import { Code2, Eye } from "lucide-react"
import { classifyAttachmentIcon, type AttachmentIconKind } from "#client/components/messages/attachmentPreview.ts"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"

export type PreviewView = "rendered" | "source"

export const DEFAULT_PREVIEW_VIEW: PreviewView = "rendered"

const HTML_FILE_NAME = /\.html?$/i
const SVG_FILE_NAME = /\.svg$/i

const KINDS_RENDERED_FROM_TEXT: ReadonlySet<AttachmentIconKind> = new Set(["markdown", "mermaid", "table"])

export function isHtmlPreview(source: PreviewSource): boolean {
  return source.mimeType.toLowerCase().startsWith("text/html") || HTML_FILE_NAME.test(source.fileName)
}

function isSvgPreview(source: PreviewSource): boolean {
  return source.mimeType.toLowerCase().startsWith("image/svg+xml") || SVG_FILE_NAME.test(source.fileName)
}

export function hasSourceView(source: PreviewSource): boolean {
  return isHtmlPreview(source) || isSvgPreview(source) || KINDS_RENDERED_FROM_TEXT.has(classifyAttachmentIcon(source))
}

const VIEW_OPTIONS: SegmentedOption<PreviewView>[] = [
  { value: "rendered", label: "Preview", icon: Eye },
  { value: "source", label: "Source", icon: Code2 },
]

interface Props {
  source: PreviewSource
  view: PreviewView
  onViewChange: (view: PreviewView) => void
  className?: string
}

export function PreviewViewToggle({ source, view, onViewChange, className }: Props) {
  if (!hasSourceView(source)) return null
  return (
    <div role="group" aria-label="File view" className={className}>
      <SegmentedControl size="sm" value={view} onValueChange={onViewChange} options={VIEW_OPTIONS} />
    </div>
  )
}
