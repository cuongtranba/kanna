import type { ComposerAttachment } from "#client/stores/chatTabScopedStore.ts"
import { cn } from "#client/lib/utils.ts"
import { AttachmentFileCard, AttachmentImageCard } from "#client/components/messages/AttachmentCard.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { ScrollArea } from "#client/components/ui/scroll-area.tsx"

interface Props {
  attachments: readonly ComposerAttachment[]
  onPreview: (attachment: ComposerAttachment) => void
  onRemove: (attachment: ComposerAttachment) => void
}

function imagesFirst(left: ComposerAttachment, right: ComposerAttachment): number {
  if (left.kind === right.kind) return 0
  return left.kind === "image" ? -1 : 1
}

export function ComposerAttachmentStrip({ attachments, onPreview, onRemove }: Props) {
  if (attachments.length === 0) return null
  return (
    <ScrollArea className="overflow-x-auto overflow-y-hidden whitespace-nowrap px-2 pb-2">
      <div className="flex items-end gap-2 pt-2">
        {[...attachments].sort(imagesFirst).map((attachment) => (
          <ComposerAttachmentChip key={attachment.id} attachment={attachment} onPreview={onPreview} onRemove={onRemove} />
        ))}
      </div>
    </ScrollArea>
  )
}

function ComposerAttachmentChip({ attachment, onPreview, onRemove }: {
  attachment: ComposerAttachment
  onPreview: (attachment: ComposerAttachment) => void
  onRemove: (attachment: ComposerAttachment) => void
}) {
  const uploading = attachment.status === "uploading"
  const uploadProgress = uploading ? (attachment.uploadProgress ?? null) : undefined
  const cancelUpload = uploading ? () => onRemove(attachment) : undefined
  const remove = () => onRemove(attachment)
  const readable = attachment.status === "uploaded" || attachment.status === "held"
  const previewImage = readable ? () => onPreview(attachment) : undefined
  const previewFile = readable && attachment.contentUrl ? () => onPreview(attachment) : undefined

  return (
    <div className={cn("flex shrink-0 flex-col justify-end", attachment.status === "failed" && "text-destructive")}>
      {attachment.kind === "image" ? (
        <AttachmentImageCard
          attachment={attachment}
          previewUrl={attachment.previewUrl}
          size="composer"
          onClick={previewImage}
          onRemove={remove}
          uploadProgress={uploadProgress}
          onCancelUpload={cancelUpload}
        />
      ) : (
        <AttachmentFileCard
          attachment={attachment}
          onClick={previewFile}
          onRemove={remove}
          uploadProgress={uploadProgress}
          onCancelUpload={cancelUpload}
        />
      )}
      {attachment.status === "failed" && attachment.retryUpload ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-1 h-6 shrink-0 self-center px-2 text-xs"
          aria-label={`Retry uploading ${attachment.displayName}`}
          onClick={attachment.retryUpload}
        >
          Retry
        </Button>
      ) : null}
    </div>
  )
}
