import { useMemo } from "react"
import { ChevronRight } from "lucide-react"
import { cn } from "#client/lib/utils.ts"
import { ToolCallMessage } from "#client/components/messages/ToolCallMessage.tsx"
import { JUMP_TARGET_CLASS, MetaRow, MetaLabel, TRANSCRIPT_DISCLOSURE_CLASS } from "#client/components/messages/shared.tsx"
import { AnimatedShinyText } from "#client/components/ui/animated-shiny-text.tsx"
import { toolActionsSummary } from "#client/lib/toolPresentation.ts"
import type { HydratedToolCall, HydratedTranscriptMessage } from "#shared/types.ts"

function isProcessedToolCall(msg: HydratedTranscriptMessage): msg is HydratedToolCall {
  return msg.kind === "tool"
}

export function toolActionsLabel(messages: readonly HydratedTranscriptMessage[]): string {
  return toolActionsSummary(messages.filter(isProcessedToolCall).map((message) => message.toolKind))
}

interface Props {
  messages: HydratedTranscriptMessage[]
  isLoading: boolean
  localPath?: string | null
  expanded: boolean
  onExpandedChange: (next: boolean) => void
  chatId?: string
}

export function CollapsedToolGroup({ messages, isLoading, localPath, expanded, onExpandedChange, chatId }: Props) {
  const label = useMemo(() => toolActionsLabel(messages), [messages])

  const anyInProgress = messages.some(msg => isProcessedToolCall(msg) && msg.result === undefined)

  const showLoadingState = anyInProgress && isLoading

  return (
    <MetaRow className="w-full">
      <div className="flex flex-col w-full">
        <button
          type="button"
          onClick={() => onExpandedChange(!expanded)}
          aria-expanded={expanded}
          className={cn(TRANSCRIPT_DISCLOSURE_CLASS, expanded && "text-foreground")}
        >
          <div className="grid grid-cols-[auto_1fr] items-center gap-1.5">
            <div className="relative flex size-5 items-center justify-center">
              <ChevronRight
                aria-hidden
                strokeWidth={1.7}
                className={cn("size-4 text-chevron transition-transform duration-200 motion-reduce:transition-none", expanded && "rotate-90")}
              />
            </div>
            <MetaLabel className="text-left">
              <AnimatedShinyText animate={showLoadingState}>{label}</AnimatedShinyText>
            </MetaLabel>
          </div>
        </button>
        {expanded && (
          <div className="my-3 flex flex-col gap-3">
            <div className="divide-y divide-border rounded-[14px] border border-border">
              {messages.filter(isProcessedToolCall).map(msg => (
                <div key={msg.id} data-message-id={msg.id} className={cn(JUMP_TARGET_CLASS, "px-3 py-2.5")}>
                  <ToolCallMessage
                    message={msg}
                    isLoading={isLoading}
                    localPath={localPath}
                    chatId={chatId}
                  />
                </div>
              ))}
            </div>
            {messages.length > 5 && (
              <button
                type="button"
                onClick={() => onExpandedChange(false)}
                className={cn(TRANSCRIPT_DISCLOSURE_CLASS, "text-13 text-muted-foreground")}
              >
                <div className="grid grid-cols-[auto_1fr] items-center gap-1.5">
                  <div className="relative flex size-5 items-center justify-center">
                    <ChevronRight aria-hidden strokeWidth={1.7} className="size-4 -rotate-90 text-chevron" />
                  </div>
                  <MetaLabel className="text-left">Collapse</MetaLabel>
                </div>
              </button>
            )}
          </div>
        )}
      </div>
    </MetaRow>
  )
}
