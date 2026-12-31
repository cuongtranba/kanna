import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { createElement, useCallback, useRef } from "react"
import { Share2, Download } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#client/components/ui/dialog.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { classifyAttachmentPreview, classifyAttachmentIcon, describeFile } from "#client/components/messages/attachmentPreview.ts"
import { ImageBody } from "#client/components/messages/file-preview/bodies/ImageBody.tsx"
import { PdfBody, UnknownFileBody } from "#client/components/messages/file-preview/bodies/PdfBody.tsx"
import { MarkdownBody } from "#client/components/messages/file-preview/bodies/MarkdownBody.tsx"
import { TableBody } from "#client/components/messages/file-preview/bodies/TableBody.tsx"
import { TextBody } from "#client/components/messages/file-preview/bodies/TextBody.tsx"
import { JsonBody } from "#client/components/messages/file-preview/bodies/JsonBody.tsx"
import { AudioBody } from "#client/components/messages/file-preview/bodies/AudioBody.tsx"
import { VideoBody } from "#client/components/messages/file-preview/bodies/VideoBody.tsx"
import { CodeBody } from "#client/components/messages/file-preview/bodies/CodeBody.tsx"
import { MermaidBody } from "#client/components/messages/file-preview/bodies/MermaidBody.tsx"
import { HtmlBody } from "#client/components/messages/file-preview/bodies/HtmlBody.tsx"
import { DEFAULT_PREVIEW_VIEW, PreviewViewToggle, hasSourceView, isHtmlPreview, type PreviewView } from "#client/components/messages/file-preview/PreviewViewToggle.tsx"
import { downloadFile, hasShareableLink, shareViaWebShare } from "#client/components/messages/file-preview/actions.ts"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"
import { SheetBodyStore } from "#client/components/messages/file-preview/SheetBody.store.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { formatByteSize } from "#client/lib/formatByteSize.ts"

interface Props {
  source: PreviewSource | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function FilePreviewSheet({ source, open, onOpenChange }: Props) {
  const onClose = useCallback(() => onOpenChange(false), [onOpenChange])
  return (
    <Dialog open={open && source !== null} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        className="h-[100dvh] max-h-none w-full max-w-none rounded-none md:h-[min(92dvh,calc(100dvh-34px))] md:w-[calc(100%-34px)] md:max-w-[1100px] md:rounded-[18px]"
      >
        {source ? <SheetBody source={source} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  )
}

const DRAG_CLOSE_DISTANCE_PX = 120
const DRAG_CLOSE_VELOCITY = 0.5

interface DragEnd {
  startY: number
  lastY: number
  lastT: number
  endY: number
  now: number
}

export function shouldCloseFromDragEnd({ startY, lastY, lastT, endY, now }: DragEnd): boolean {
  const dyFinal = endY - startY
  const dt = Math.max(1, now - lastT)
  const velocity = (endY - lastY) / dt
  return dyFinal > DRAG_CLOSE_DISTANCE_PX || velocity > DRAG_CLOSE_VELOCITY
}

function SheetBodyInner({ source, onClose }: { source: PreviewSource; onClose: () => void }) {
  const meta = describePreviewMeta(source)
  const dy = SheetBodyStore.useScopedStore((s) => s.dy)
  const patch = SheetBodyStore.useScopedStore((s) => s.patch)
  const startRef = useRef<{ y: number; lastY: number; lastT: number } | null>(null)

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    startRef.current = { y: event.clientY, lastY: event.clientY, lastT: Date.now() }
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch {}
  }, [])

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current) return
    const delta = event.clientY - startRef.current.y
    if (delta < 0) return
    startRef.current.lastY = event.clientY
    startRef.current.lastT = Date.now()
    patch({ dy: delta })
  }, [patch])

  const onPointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const start = startRef.current
    startRef.current = null
    try { event.currentTarget.releasePointerCapture(event.pointerId) } catch {}
    if (!start) return
    if (shouldCloseFromDragEnd({ startY: start.y, lastY: start.lastY, lastT: start.lastT, endY: event.clientY, now: Date.now() })) {
      onClose()
    } else {
      patch({ dy: 0 })
    }
  }, [onClose, patch])

  const shareKey = pendingActionKey("file.share", source.id)
  const sharing = usePendingAction(shareKey)
  const shareOutcome = SheetBodyStore.useScopedStore((s) => s.shareOutcome)
  const view = SheetBodyStore.useScopedStore((s) => s.view)
  const handleViewChange = useCallback((next: PreviewView) => patch({ view: next }), [patch])
  const handleShare = useCallback(() => {
    runPendingAction(shareKey, async () => {
      patch({ shareOutcome: await shareViaWebShare(source) })
    })
  }, [patch, shareKey, source])
  const handleDownload = useCallback(() => downloadFile(source), [source])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" style={dy > 0 ? { transform: `translateY(${dy}px)`, transition: "none" } : undefined}>
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="touch-none"
      >
        <div className="mx-auto mb-2 h-1 w-12 rounded-full bg-chip md:hidden" role="button" aria-label="Drag down to close" />
        <DialogTitle className="truncate">{source.displayName}</DialogTitle>
        <DialogDescription className="truncate text-13">{meta}</DialogDescription>
      </div>
      <div key={source.id} className="-mx-[18px] min-h-0 flex-1 overflow-y-auto overscroll-contain border-y border-border touch-pan-y [-webkit-overflow-scrolling:touch]" role="region" aria-label="File preview">
        <PreviewBody source={source} view={view} />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <PreviewViewToggle source={source} view={view} onViewChange={handleViewChange} className="mr-auto" />
        {shareOutcome === "copied" || shareOutcome === "failed" ? (
          <span role="status" className="mr-auto text-13 text-muted-foreground">
            {shareOutcome === "copied" ? "Link copied" : "Couldn't share this file"}
          </span>
        ) : null}
        {hasShareableLink(source) ? (
          <Button type="button" variant="outline" className="max-md:flex-1" pending={sharing} onClick={handleShare}>
            {sharing ? null : <Share2 className="mr-2 h-4 w-4" />}
            Share
          </Button>
        ) : null}
        <Button type="button" className="max-md:flex-1" onClick={handleDownload}>
          <Download className="mr-2 h-4 w-4" />
          Download
        </Button>
      </div>
    </div>
  )
}

export const SheetBody = withScopedStore(SheetBodyStore, SheetBodyInner)

function pickBody(source: PreviewSource, view: PreviewView): React.ComponentType<{ source: PreviewSource }> {
  if (view === "source" && hasSourceView(source)) return CodeBody
  if (isHtmlPreview(source)) return HtmlBody
  const iconKind = classifyAttachmentIcon(source)
  if (iconKind === "image") return ImageBody
  if (iconKind === "pdf") return PdfBody
  if (iconKind === "audio") return AudioBody
  if (iconKind === "video") return VideoBody
  if (iconKind === "table") return TableBody
  if (iconKind === "markdown") return MarkdownBody
  if (iconKind === "json") return JsonBody
  if (iconKind === "mermaid") return MermaidBody
  if (iconKind === "code") return CodeBody
  const target = classifyAttachmentPreview(source)
  if (target.kind === "external") return UnknownFileBody
  return TextBody
}

export function PreviewBody({ source, view = DEFAULT_PREVIEW_VIEW }: { source: PreviewSource; view?: PreviewView }) {
  return createElement(pickBody(source, view), { source })
}

export function describePreviewMeta(source: PreviewSource): string {
  const { friendlyType } = describeFile(source)
  const size = source.size ? ` · ${formatByteSize(source.size)}` : ""
  return `${friendlyType}${size}`
}
