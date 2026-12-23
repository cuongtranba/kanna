import { memo, useMemo } from "react"
import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { messageAuthorLabel, type CommandOrigin } from "#shared/command-origin.ts"
import { unwrapSteeredMessage } from "#shared/steered-message.ts"
import type { ChatAttachment, SlashCommandKind } from "#shared/types.ts"
import { renderMarkdownParagraphContent, renderMarkdownToReact } from "#client/components/lexical/markdown/lexicalToReact.tsx"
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

const BUBBLE_CLASS = "ml-auto w-fit max-w-[92%] min-w-0 rounded-[17px] bg-bubble px-[18px] py-3 text-16 leading-[1.65] text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]"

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

function UserBubble({ body, origin }: { body: string; origin?: CommandOrigin }) {
  const paragraphContent = useMemo(() => renderMarkdownParagraphContent(body), [body])
  const author = <span className="sr-only">{messageAuthorLabel(origin)}</span>
  if (paragraphContent !== null) {
    return (
      <>
        {author}
        <p className={`${BUBBLE_CLASS} prose my-0 dark:prose-invert`}>{paragraphContent}</p>
      </>
    )
  }
  return (
    <div className={BUBBLE_CLASS}>
      {author}
      <div className="prose max-w-none text-16 leading-[1.65] text-foreground dark:prose-invert [&>:first-child]:mt-0 [&>:last-child]:mb-0 [&_p]:my-3 [&_p]:whitespace-pre-wrap">
        {renderMarkdownToReact(body)}
      </div>
    </div>
  )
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
      <div className="flex flex-col items-end gap-2" data-user-prompt="true">
        {imageAttachments.length > 0 ? (
          <div className="flex max-w-[92%] flex-wrap justify-end gap-3">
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
          <div className="flex max-w-[92%] flex-wrap justify-end gap-2">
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
          <UserBubble body={parsedContent.body} origin={origin} />
        ) : null}
        {steered ? <Zap aria-label="Sent mid-turn" className="size-3.5 shrink-0 text-muted-foreground" /> : null}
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
