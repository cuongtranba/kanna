import { useCallback, useEffect, useMemo } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { probeFileUrl } from "#client/api/files.ts"
import { countEditLines, diffLines } from "#client/lib/editDiff.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import type { HttpPort } from "#client/ports/httpPort.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useTranscriptJumpStore, type TranscriptViewer } from "#client/stores/transcriptJumpStore.ts"
import { Button } from "#client/components/ui/button.tsx"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import { downloadFile } from "#client/components/messages/file-preview/actions.ts"
import { describePreviewMeta, PreviewBody } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import { PreviewViewToggle, type PreviewView } from "#client/components/messages/file-preview/PreviewViewToggle.tsx"
import { INSPECTOR_EMPTY, INSPECTOR_ICON_STROKE, INSPECTOR_META } from "#client/components/inspector/inspectorStyle.ts"
import { EditAlone, EditInFile } from "#client/components/inspector/EditReview.tsx"
import { ReviewPanelStore, type EditView } from "#client/components/inspector/ReviewPanel.store.ts"
import type { InspectorReview } from "#client/components/inspector/reviewTarget.tsx"

export interface ReviewPanelProps {
  review: InspectorReview
  edits: readonly InspectorReview[]
  onReview: (review: InspectorReview) => void
  viewer: TranscriptViewer | null
  inCloud: boolean
  backLabel: string
  onBack: () => void
  onOpenInEditor: (path: string) => Promise<void>
  onCopyPath: (path: string) => Promise<void>
  http?: HttpPort
}

function missingFileText(inCloud: boolean): string {
  return inCloud ? "This file is in the Claude cloud session, not on this machine." : "This file is no longer on disk."
}

function editViewOptions(fileUnavailable: boolean): SegmentedOption<EditView>[] {
  return [
    { value: "file", label: "Full file", disabled: fileUnavailable },
    { value: "edit", label: "This edit" },
  ]
}

function ReviewPanelInner({ review, edits, onReview, viewer, inCloud, backLabel, onBack, onOpenInEditor, onCopyPath, http }: ReviewPanelProps) {
  const { source, transcriptCopy, path, messageId, edit } = review
  const contentUrl = source.contentUrl
  const probe = ReviewPanelStore.useScopedStore((s) => s.probe)
  const patch = ReviewPanelStore.useScopedStore((s) => s.patch)
  const view = ReviewPanelStore.useScopedStore((s) => s.view)
  const handleViewChange = useCallback((next: PreviewView) => patch({ view: next }), [patch])
  const editView = ReviewPanelStore.useScopedStore((s) => s.editView)
  const handleEditViewChange = useCallback((next: EditView) => patch({ editView: next }), [patch])

  useEffect(() => {
    const controller = new AbortController()
    runDetached("probe reviewed file", probeFileUrl(contentUrl, { signal: controller.signal, http }).then((result) => {
      if (controller.signal.aborted) return
      patch({ probe: result })
    }))
    return () => controller.abort()
  }, [contentUrl, http, patch])

  const missing = probe.kind === "missing"
  const shown = useMemo(() => {
    if (probe.kind === "ready") return { ...source, mimeType: probe.mimeType, size: probe.size }
    return probe.kind === "missing" ? transcriptCopy : null
  }, [probe, source, transcriptCopy])
  const described = shown ?? source
  const fileUnavailable = missing && shown === null
  const shownEditView = fileUnavailable ? "edit" : editView
  const editOptions = useMemo(() => editViewOptions(fileUnavailable), [fileUnavailable])
  const editCounts = useMemo(() => edit === null ? null : countEditLines(diffLines(edit.oldString, edit.newString)), [edit])
  const editIndex = edit === null ? -1 : edits.findIndex((candidate) => candidate.messageId === messageId)
  const earlierEdit = editIndex > 0 ? edits[editIndex - 1] : null
  const laterEdit = editIndex === -1 ? null : edits[editIndex + 1] ?? null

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
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="min-w-0 flex-1 truncate text-21 font-semibold leading-[1.45] text-foreground">{source.displayName}</h3>
            {shown === null ? null : <PreviewViewToggle source={shown} view={view} onViewChange={handleViewChange} className="shrink-0" />}
          </div>
          <p className={INSPECTOR_META}>{describePreviewMeta(described)}</p>
          {path === null ? null : <p className="mt-1 wrap-anywhere font-mono text-xs text-muted-foreground">{path}</p>}
        </div>
        <div className="flex flex-wrap gap-2 px-2.5">
          {path === null || missing ? null : (
            <Button type="button" size="sm" pending={opening} onClick={() => runPendingAction(openKey, () => onOpenInEditor(path))}>Open in editor</Button>
          )}
          {messageId === null || viewer === null ? null : (
            <Button type="button" size="sm" variant="outline" pending={jumpOutcome === "looking"} onClick={() => requestJump(viewer, messageId, jumpKey)}>Jump to source</Button>
          )}
          {path === null ? null : (
            <Button type="button" size="sm" variant="outline" pending={copying} onClick={() => runPendingAction(copyKey, () => onCopyPath(path))}>Copy path</Button>
          )}
          {missing && shown === null ? null : (
            <Button type="button" size="sm" variant="outline" onClick={() => downloadFile(described)}>Download</Button>
          )}
        </div>
        {edit === null || editCounts === null ? null : (
          <div data-edit-bar className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2.5">
            <div role="group" aria-label="Edit view" className="shrink-0">
              <SegmentedControl size="sm" value={shownEditView} onValueChange={handleEditViewChange} options={editOptions} />
            </div>
            {editIndex === -1 || edits.length < 2 ? null : (
              <div className="flex shrink-0 items-center gap-1">
                <Button type="button" size="icon-sm" variant="outline" aria-label="Earlier edit of this file" disabled={earlierEdit === null} onClick={() => earlierEdit !== null && onReview(earlierEdit)}>
                  <ChevronLeft aria-hidden strokeWidth={INSPECTOR_ICON_STROKE} className="size-4" />
                </Button>
                <span data-edit-position className="shrink-0 px-1 text-13 tabular-nums text-foreground">Edit {editIndex + 1} of {edits.length}</span>
                <Button type="button" size="icon-sm" variant="outline" aria-label="Later edit of this file" disabled={laterEdit === null} onClick={() => laterEdit !== null && onReview(laterEdit)}>
                  <ChevronRight aria-hidden strokeWidth={INSPECTOR_ICON_STROKE} className="size-4" />
                </Button>
              </div>
            )}
            <p data-edit-counts className="shrink-0 font-mono text-xs tabular-nums">
              <span className="text-diff-add">+{editCounts.added}</span>{" "}
              <span className="text-diff-del">−{editCounts.removed}</span>
            </p>
          </div>
        )}
        {jumpOutcome === "not-loaded" ? (
          <p role="status" className={`px-2.5 ${INSPECTOR_META}`}>Not in the loaded transcript. Load older messages in the session to reach it.</p>
        ) : null}
      </div>
      <div role="region" aria-label="File preview" className="min-h-0 flex-1 overflow-y-auto border-t border-border">
        {probe.kind === "loading" ? <p role="status" aria-busy className={`pt-[14px] ${INSPECTOR_EMPTY}`}>Loading…</p> : null}
        {missing && shown === null ? <p role="status" className={`pt-[14px] ${INSPECTOR_EMPTY}`}>{missingFileText(inCloud)}</p> : null}
        {missing && shown !== null ? <p role="status" className={`px-2.5 pt-[14px] ${INSPECTOR_META}`}>Showing the copy saved in the transcript. {missingFileText(inCloud)}</p> : null}
        {probe.kind === "error" ? <p role="status" className={`pt-[14px] ${INSPECTOR_EMPTY}`}>Kanna could not read this file.</p> : null}
        {edit === null && shown !== null ? <PreviewBody source={shown} view={view} /> : null}
        {edit !== null && shownEditView === "edit" ? <EditAlone edit={edit} /> : null}
        {edit !== null && shownEditView === "file" && shown !== null ? <EditInFile source={shown} edit={edit} /> : null}
      </div>
    </div>
  )
}

export const ReviewPanel = withScopedStore(ReviewPanelStore, ReviewPanelInner)
