import type { QueuedChatMessage } from "#shared/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { renderMarkdownToReact } from "#client/components/lexical/markdown/lexicalToReact.tsx"
import { ArrowUp, X } from "lucide-react"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { cn } from "#client/lib/utils.ts"
import { OriginChip } from "#client/components/messages/OriginChip.tsx"

interface QueuedUserMessageProps {
  message: QueuedChatMessage
  onRemove: () => Promise<void>
  onSendNow: () => Promise<void>
}

export function QueuedUserMessage({ message, onRemove, onSendNow }: QueuedUserMessageProps) {
  const removeKey = pendingActionKey("message.dequeue", message.id)
  const sendNowKey = pendingActionKey("message.steer", message.id)
  const removePending = usePendingAction(removeKey)
  const sendNowPending = usePendingAction(sendNowKey)
  return (
    <div className="flex justify-end py-2">
      <div className="flex max-w-[85%] sm:max-w-[80%] flex-col items-end gap-1.5">
        {message.attachments.length > 0 ? (
          <div className="flex flex-wrap justify-end gap-2">
            {message.attachments.map((attachment) => (
              <div
                key={attachment.id}
                className="max-w-[220px] rounded-xl border border-dashed border-border bg-transparent px-3 py-2 text-left"
              >
                <div className="truncate text-13 font-medium text-foreground">{attachment.displayName}</div>
                <div className="truncate text-xs text-muted-foreground">{attachment.mimeType}</div>
              </div>
            ))}
          </div>
        ) : null}
        {message.content ? (
          <div className="relative group min-w-0 max-w-full">

              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2.5 rounded-[20px] border border-dashed border-border bg-transparent pl-3.5 pr-1.5 py-1.5 prose prose-sm prose-invert text-left text-primary [&_p]:whitespace-pre-line">
                <div className="min-w-0">
                {renderMarkdownToReact(message.content)}
                </div>
                  <Button
                  type="button"
                  variant="default"
                  size="none"
                  className="rounded-full size-[24px] bg-muted text-muted-foreground border border-primary/10 group-hover:!text-primary hover:bg-muted/60"
                  aria-label="Send now"
                  pending={sendNowPending}
                  onClick={() => runPendingAction(sendNowKey, onSendNow)}
                >
                  {sendNowPending ? null : <ArrowUp className="size-3.5"/>}
                </Button>

              
            </div>
            <Button
              type="button"
              variant="none"
              size="none"
              className={cn(
                "pointer-events-none opacity-0 scale-[0.1] group-hover:pointer-events-auto group-hover:scale-[1.0] group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:scale-[1.0] focus-visible:opacity-100 !p-0.5 border rounded-full text-xs font-medium text-muted-foreground hover:text-foreground gap-0.5 absolute top-0 left-0 bg-background -translate-x-[28%] -translate-y-[28%]",
                removePending && "scale-[1.0] opacity-100",
              )}
              aria-label="Remove queued message"
              pending={removePending}
              onClick={() => runPendingAction(removeKey, onRemove)}
            >
              {removePending ? null : <X className="size-3"/>}
            </Button>

          </div>
          
        ) : null}
        {message.origin ? <OriginChip origin={message.origin} linked /> : null}
      </div>
    </div>
  )
}
