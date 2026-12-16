import { useMemo } from "react"
import { ChevronRight } from "lucide-react"
import { ToolCallMessage } from "./ToolCallMessage"
import { JUMP_TARGET_CLASS, MetaRow, MetaLabel } from "./shared"
import { AnimatedShinyText } from "../ui/animated-shiny-text"
import { toolCategory, type ToolCategory } from "../../lib/toolPresentation"
import type { HydratedToolCall, HydratedTranscriptMessage } from "../../../shared/types"

function isProcessedToolCall(msg: HydratedTranscriptMessage): msg is HydratedToolCall {
  return msg.kind === "tool"
}

function getToolGroupLabel(messages: HydratedTranscriptMessage[]): string {
  const counts = new Map<string, { category: ToolCategory; count: number }>()
  const order: string[] = []

  for (const msg of messages) {
    if (!isProcessedToolCall(msg)) continue
    const category = toolCategory(msg.toolKind)

    const existing = counts.get(category.key)
    if (existing) {
      existing.count++
    } else {
      counts.set(category.key, { category, count: 1 })
      order.push(category.key)
    }
  }

  return order.map(key => {
    const { category, count } = counts.get(key)!
    return `${count} ${count === 1 ? category.singular : category.plural}`
  }).join(", ")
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
  const label = useMemo(() => getToolGroupLabel(messages), [messages])

  const anyInProgress = messages.some(msg => isProcessedToolCall(msg) && msg.result === undefined)

  const showLoadingState = anyInProgress && isLoading

  return (
    <MetaRow className="w-full">
      <div className="flex flex-col w-full">
        <button
          onClick={() => onExpandedChange(!expanded)}
          className={`group cursor-pointer grid grid-cols-[auto_1fr] items-center gap-1 text-sm ${!expanded && !showLoadingState ? "hover:opacity-60 transition-opacity" : ""}`}
        >
          <div className="grid grid-cols-[auto_1fr] items-center gap-1.5">
            <div className="w-5 h-5 relative flex items-center justify-center">
              <ChevronRight
                className={`h-4.5 w-4.5 text-muted-icon transition-transform motion-reduce:transition-none duration-200 ${expanded ? "rotate-90" : ""}`}
              />
            </div>
            <MetaLabel className="text-left">
              <AnimatedShinyText animate={showLoadingState}>{label}</AnimatedShinyText>
            </MetaLabel>
          </div>
        </button>
        {expanded && (
          <div className="my-4 flex flex-col gap-3">
            {messages.filter(isProcessedToolCall).map(msg => (
              <div key={msg.id} data-message-id={msg.id} className={JUMP_TARGET_CLASS}>
                <ToolCallMessage
                  message={msg}
                  isLoading={isLoading}
                  localPath={localPath}
                  chatId={chatId}
                />
              </div>
            ))}
            {messages.length > 5 && (
              <button
                onClick={() => onExpandedChange(false)}
                className="cursor-pointer grid grid-cols-[auto_1fr] items-center gap-1 text-xs hover:opacity-80 transition-opacity"
              >
                <div className="grid grid-cols-[auto_1fr] items-center gap-1.5">
                  <div className="w-5 h-5 relative flex items-center justify-center">
                    <ChevronRight className="h-4.5 w-4.5 text-muted-icon -rotate-90" />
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
