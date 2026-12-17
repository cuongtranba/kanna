import { memo, useMemo } from "react"
import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { messageAuthorLabel, type CommandOrigin } from "#shared/command-origin.ts"
import { unwrapSteeredMessage } from "#shared/steered-message.ts"
import type { ChatAttachment, SlashCommandKind } from "#shared/types.ts"
import { renderMarkdownToReact } from "#client/components/lexical/markdown/lexicalToReact.tsx"
import { classifyAttachmentPreview } from "#client/components/messages/attachmentPreview.ts"
import { AttachmentFileCard, AttachmentImageCard } from "#client/components/messages/AttachmentCard.tsx"
import { FilePreviewSheet } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import { toPreviewSourceFromAttachment, type PreviewSource } from "#client/components/messages/file-preview/types.ts"
import { Zap } from "lucide-react"
import { OriginChip } from "#client/components/messages/OriginChip.tsx"
import { useTranscriptRenderOptions } from "#client/components/messages/render-context.tsx"
import { UserMessageStore } from "#client/components/messages/UserMessage.store.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

export interface UserMessagePorts {
  dom?: DomPort
}

interface Props {
  content: string
  attachments?: ChatAttachment[]
  steered?: boolean
  autoContinue?: { scheduleId: string }
  expandedCommand?: { name: string; kind: SlashCommandKind }
  origin?: CommandOrigin
  ports?: UserMessagePorts
}

function UserMessageInner({ content, attachments = [], steered = false, autoContinue, expandedCommand, origin, ports }: Props) {
  const dom = ports?.dom ?? domAdapter
  const selectedAttachmentId = UserMessageStore.useScopedStore((s) => s.selectedAttachmentId)
  const setSelectedAttachmentId = UserMessageStore.useScopedStore((s) => s.setSelectedAttachmentId)
  const renderOptions = useTranscriptRenderOptions()
  const parsedContent = useMemo(() => unwrapSteeredMessage(content), [content])
  const canInteractWithAttachments = !renderOptions.readonly
  const imageAttachments = useMemo(
    () => attachments.filter((attachment) => attachment.kind === "image" && attachment.contentUrl),
    [attachments],
  )
  const fileAttachments = useMemo(
    () => attachments.filter((attachment) => attachment.kind !== "image" || !attachment.contentUrl),
    [attachments],
  )
  const selectedAttachment = attachments.find((attachment) => attachment.id === selectedAttachmentId) ?? null
  const selectedSource: PreviewSource | null = selectedAttachment
    ? toPreviewSourceFromAttachment(selectedAttachment, "user_attachment")
    : null

  function handleAttachmentClick(attachment: ChatAttachment) {
    if (!canInteractWithAttachments || !attachment.contentUrl) {
      return
    }

    const target = classifyAttachmentPreview(attachment)
    if (target.openInNewTab) {
      dom.openWindow(dom.resolveUrl(attachment.contentUrl), "_blank", "noopener,noreferrer")
      return
    }

    setSelectedAttachmentId(attachment.id)
  }

  return (
    <>
      <div className="flex flex-col items-start gap-2 border-l-2 border-foreground/25 pl-3" data-user-prompt="true">
        {imageAttachments.length > 0 ? (
          <div className="flex max-w-[85%] flex-wrap gap-3 sm:max-w-[80%]">
            {imageAttachments.map((attachment) => (
              <AttachmentImageCard
                key={attachment.id}
                attachment={attachment}
                onClick={canInteractWithAttachments ? () => handleAttachmentClick(attachment) : undefined}
              />
            ))}
          </div>
        ) : null}
        {fileAttachments.length > 0 ? (
          <div className="flex max-w-[85%] flex-wrap gap-2 sm:max-w-[80%]">
            {fileAttachments.map((attachment) => (
              <AttachmentFileCard
                key={attachment.id}
                attachment={attachment}
                onClick={canInteractWithAttachments ? () => handleAttachmentClick(attachment) : undefined}
              />
            ))}
          </div>
        ) : null}
        {(parsedContent.body || (!parsedContent.body && attachments.length === 0 && content && !parsedContent.systemMessage)) ? (
          <div className="flex w-full flex-col gap-0.5">
            <span className="flex items-center gap-1.5 select-none text-15 font-semibold leading-snug text-foreground">
              <span aria-hidden className="min-w-0 truncate">{messageAuthorLabel(origin)}</span>
              {steered ? <Zap aria-label="Sent mid-turn" className="size-3.5 shrink-0" /> : null}
            </span>
            <div className="min-w-0 text-foreground prose prose-sm dark:prose-invert [&_p]:whitespace-pre-line">
              {renderMarkdownToReact(parsedContent.body)}
            </div>
          </div>
        ) : null}
        {expandedCommand ? (
          <span className="text-xs text-muted-foreground opacity-70">
            ran the <span className="font-mono">{expandedCommand.name}</span> {expandedCommand.kind}
          </span>
        ) : null}
        {origin ? <OriginChip origin={origin} linked={!renderOptions.readonly} /> : null}
        {autoContinue ? (
          <span className="text-xs text-muted-foreground opacity-70">auto-sent</span>
        ) : null}
      </div>
      <FilePreviewSheet
        source={selectedSource}
        open={selectedSource !== null}
        onOpenChange={(open) => !open && setSelectedAttachmentId(null)}
      />
    </>
  )
}

export const UserMessage = memo(withScopedStore(UserMessageStore, UserMessageInner))
