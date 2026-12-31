import { useEffect, useMemo } from "react"
import { ChevronLeft } from "lucide-react"
import { probeFileUrl } from "#client/api/files.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import type { HttpPort } from "#client/ports/httpPort.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useTranscriptJumpStore, type TranscriptViewer } from "#client/stores/transcriptJumpStore.ts"
import { Button } from "#client/components/ui/button.tsx"
import { downloadFile } from "#client/components/messages/file-preview/actions.ts"
import { describePreviewMeta, PreviewBody } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import { INSPECTOR_EMPTY, INSPECTOR_ICON_STROKE, INSPECTOR_META } from "#client/components/inspector/inspectorStyle.ts"
import { ReviewPanelStore } from "#client/components/inspector/ReviewPanel.store.ts"
import type { InspectorReview } from "#client/components/inspector/reviewTarget.tsx"

export interface ReviewPanelProps {
  review: InspectorReview
  viewer: TranscriptViewer | null
  backLabel: string
  onBack: () => void
  onOpenInEditor: (path: string) => Promise<void>
  onCopyPath: (path: string) => Promise<void>
  http?: HttpPort
}

function ReviewPanelInner({ review, viewer, backLabel, onBack, onOpenInEditor, onCopyPath, http }: ReviewPanelProps) {
  const { source, path, messageId } = review
  const contentUrl = source.contentUrl
  const probe = ReviewPanelStore.useScopedStore((s) => s.probe)
  const patch = ReviewPanelStore.useScopedStore((s) => s.patch)

  useEffect(() => {
    const controller = new AbortController()
    runDetached("probe reviewed file", probeFileUrl(contentUrl, { signal: controller.signal, http }).then((result) => {
      if (controller.signal.aborted) return
      patch({ probe: result })
    }))
    return () => controller.abort()
  }, [contentUrl, http, patch])

  const probed = useMemo(
    () => (probe.kind === "ready" ? { ...source, mimeType: probe.mimeType, size: probe.size } : source),
    [probe, source],
  )

  const openKey = pendingActionKey("system.openExternal", path ?? "")
  const opening = usePendingAction(openKey)
  const copyKey = pendingActionKey("inspector.copyPath", path ?? "")
  const copying = usePendingAction(copyKey)
  const jumpKey = `${viewer?.chatId ?? ""}\nreview\n${source.id}`
  const jumpOutcome = useTranscriptJumpStore((store) => store.outcomes[jumpKey] ?? null)
  const requestJump = useTranscriptJumpStore((store) => store.requestJump)

  return (
    <div data-inspector-review className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-[11px] px-[13px] pb-[13px]">
        <Button type="button" variant="ghost" size="sm" className="-ml-0.5 text-muted-foreground" onClick={onBack}>
          <ChevronLeft aria-hidden strokeWidth={INSPECTOR_ICON_STROKE} className="mr-1 size-4" />
          {backLabel}
        </Button>
        <div className="min-w-0 px-2.5">
          <h3 className="truncate text-21 font-semibold leading-[1.45] text-foreground">{source.displayName}</h3>
          <p className={INSPECTOR_META}>{describePreviewMeta(probed)}</p>
          {path === null ? null : <p className="mt-1 wrap-anywhere font-mono text-xs text-muted-foreground">{path}</p>}
        </div>
        <div className="flex flex-wrap gap-2 px-2.5">
          {path === null ? null : (
            <Button type="button" size="sm" pending={opening} onClick={() => runPendingAction(openKey, () => onOpenInEditor(path))}>Open in editor</Button>
          )}
          {messageId === null || viewer === null ? null : (
            <Button type="button" size="sm" variant="outline" pending={jumpOutcome === "looking"} onClick={() => requestJump(viewer, messageId, jumpKey)}>Jump to source</Button>
          )}
          {path === null ? null : (
            <Button type="button" size="sm" variant="outline" pending={copying} onClick={() => runPendingAction(copyKey, () => onCopyPath(path))}>Copy path</Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => downloadFile(source)}>Download</Button>
        </div>
        {jumpOutcome === "not-loaded" ? (
          <p role="status" className={`px-2.5 ${INSPECTOR_META}`}>Not in the loaded transcript. Load older messages in the session to reach it.</p>
        ) : null}
      </div>
      <div role="region" aria-label="File preview" className="min-h-0 flex-1 overflow-y-auto border-t border-border">
        {probe.kind === "loading" ? <p role="status" aria-busy className={`pt-[14px] ${INSPECTOR_EMPTY}`}>Loading…</p> : null}
        {probe.kind === "missing" ? <p role="status" className={`pt-[14px] ${INSPECTOR_EMPTY}`}>This file is no longer on disk.</p> : null}
        {probe.kind === "error" ? <p role="status" className={`pt-[14px] ${INSPECTOR_EMPTY}`}>Kanna could not read this file.</p> : null}
        {probe.kind === "ready" ? <PreviewBody source={probed} /> : null}
      </div>
    </div>
  )
}

export const ReviewPanel = withScopedStore(ReviewPanelStore, ReviewPanelInner)
