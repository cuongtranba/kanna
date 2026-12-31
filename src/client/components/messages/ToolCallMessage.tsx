import { ArrowUpRight, X } from "lucide-react"
import { isRecord } from "#shared/errors.ts"
import type { HydratedToolCall, ReadFileImageBlock } from "#shared/types.ts"
import { MetaRow, MetaLabel, MetaCodeBlock, DisclosureRow, ExpandableRow, TOOL_ROW_LINK_CLASS, VerticalLineContainer, LucideIconWrapper } from "#client/components/messages/shared.tsx"
import { useMemo, type ReactNode } from "react"
import { cn } from "#client/lib/utils.ts"
import { useShallow } from "zustand/react/shallow"
import { AnimatedShinyText } from "#client/components/ui/animated-shiny-text.tsx"
import { toolIcon, toolRowParts, toolTitle, type ToolRowParts } from "#client/lib/toolPresentation.ts"
import { reviewOfLocalFile, useInspectorReview } from "#client/components/inspector/reviewTarget.tsx"
import { FileContentView } from "#client/components/messages/FileContentView.tsx"
import { ImageViewMessage } from "#client/components/messages/ImageViewMessage.tsx"
import { WorkflowMessage } from "#client/components/messages/WorkflowMessage.tsx"
import { SubagentTaskMessage } from "#client/components/messages/SubagentTaskMessage.tsx"
import { useWorkflowsStore, selectRuns } from "#client/stores/workflowsStore.ts"

interface Props {
  message: HydratedToolCall
  isLoading?: boolean
  localPath?: string | null
  chatId?: string
}

export function ReadResultImages({ images }: { images: ReadonlyArray<ReadFileImageBlock> }) {
  return (
    <div className="flex flex-col gap-3">
      {images.map((image, index) => {
        const mimeType = image.mimeType || "image/png"
        return (
          <div key={`${mimeType}:${index}`} className="overflow-hidden rounded-[12px] bg-code-bg">
            <img
              src={`data:${mimeType};base64,${image.data}`}
              alt={`Read result ${index + 1}`}
              className="max-h-[50vh] w-full object-contain bg-background"
            />
          </div>
        )
      })}
    </div>
  )
}

function isImageBlock(block: { type: string }): block is ReadFileImageBlock {
  return block.type === "image"
}

function ReadResultBody({ result, resultText }: { result: Extract<HydratedToolCall, { toolKind: "read_file" }>["result"]; resultText: string }) {
  const images = typeof result === "object" ? (result.blocks ?? []).filter(isImageBlock) : []
  if (images.length === 0) return <FileContentView content={resultText} />
  return (
    <div>
      <span className="text-13 text-muted-foreground">Image</span>
      <div className="mt-1.5">
        <ReadResultImages images={images} />
      </div>
    </div>
  )
}

function bashInputLabel(input: Extract<HydratedToolCall, { toolKind: "bash" }>["input"]): ReactNode {
  return (
    <span className="flex items-center gap-2 w-full">
      <span>Command</span>
      {Boolean(input.timeoutMs) && (
        <span className="text-muted-foreground">timeout: {String(input.timeoutMs)}ms</span>
      )}
      {Boolean(input.runInBackground) && (
        <span className="text-muted-foreground">background</span>
      )}
    </span>
  )
}

function inputView(message: HydratedToolCall): ReactNode {
  switch (message.toolKind) {
    case "edit_file":
      return <FileContentView content="" isDiff oldString={message.input.oldString} newString={message.input.newString} />
    case "delete_file":
      return <FileContentView content={message.input.content} />
    case "read_file":
    case "write_file":
    case "image_view":
      return null
    case "bash":
      return (
        <MetaCodeBlock label={bashInputLabel(message.input)} copyText={message.input.command}>
          {message.input.command}
        </MetaCodeBlock>
      )
    default: {
      const inputText = JSON.stringify(message.input, null, 2)
      return (
        <MetaCodeBlock label="Input" copyText={inputText}>
          {inputText}
        </MetaCodeBlock>
      )
    }
  }
}

function resultView(message: HydratedToolCall, resultText: string): ReactNode {
  const hasResult = message.result !== undefined
  const succeeded = !message.isError
  const generic = hasResult ? (
    <MetaCodeBlock label={succeeded ? "Result" : "Error"} copyText={resultText}>
      {resultText}
    </MetaCodeBlock>
  ) : null

  switch (message.toolKind) {
    case "read_file":
      return hasResult && succeeded ? <ReadResultBody result={message.result} resultText={resultText} /> : null
    case "image_view":
      return succeeded
        ? (
          <ImageViewMessage
            toolId={message.toolId}
            path={message.input.path}
            contentUrl={message.input.contentUrl}
            mimeType={message.input.mimeType}
          />
        )
        : generic
    case "write_file":
      return succeeded ? <FileContentView content={message.input.content} /> : generic
    case "edit_file":
    case "delete_file":
      return succeeded ? null : generic
    default:
      return generic
  }
}

function ToolRowTarget({ parts, messageId }: { parts: ToolRowParts; messageId: string }) {
  const review = useInspectorReview()
  const link = parts.link
  if (link?.kind === "url") {
    return (
      <a href={link.href} target="_blank" rel="noreferrer" className={cn(TOOL_ROW_LINK_CLASS, "inline-flex items-center gap-1")}>
        <span className="min-w-0 truncate">{parts.target}</span>
        <ArrowUpRight aria-hidden strokeWidth={1.7} className="size-3.5 shrink-0" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    )
  }
  if (link?.kind === "file" && review !== null) {
    return (
      <button type="button" aria-label={`Review ${parts.target}`} className={TOOL_ROW_LINK_CLASS} onClick={() => review(reviewOfLocalFile(link.path, messageId))}>
        {parts.target}
      </button>
    )
  }
  return <span className="min-w-0 truncate font-[550] text-foreground">{parts.target}</span>
}

export function ToolCallMessage({ message, isLoading = false, localPath, chatId = "" }: Props) {
  const hasResult = message.result !== undefined
  const showLoadingState = !hasResult && isLoading

  const workflowRuns = useWorkflowsStore(useShallow(selectRuns(chatId)))

  const label = useMemo(() => toolTitle(message, localPath), [message, localPath])
  const parts = useMemo(() => toolRowParts(message, localPath), [message, localPath])

  const resultText = useMemo(() => {
    if (typeof message.result === "string") return message.result
    if (!message.result) return ""
    if (isRecord(message.result)) {
      const content = message.result.content
      if (typeof content === "string") return content
    }
    return JSON.stringify(message.result, null, 2)
  }, [message.result])

  let toolContent: ReactNode
  if (message.toolKind === "workflow" && !message.isError) {
    const taskId = message.result?.taskId
    const run = taskId ? workflowRuns.find((r) => r.taskId === taskId) : undefined
    toolContent = (
      <WorkflowMessage
        name={message.input.name}
        description={message.input.description}
        run={run}
      />
    )
  } else if (message.toolKind === "subagent_task" && message.result) {
    toolContent = (
      <SubagentTaskMessage
        subagentType={message.input.subagentType}
        model={message.input.model}
        result={message.result}
        isError={message.isError}
        localPath={localPath}
      />
    )
  } else {
    toolContent = null
  }

  const expandedContent = (
    <VerticalLineContainer className="my-3 text-sm">
      <div className="flex flex-col gap-2">
        {parts.link?.kind === "file" ? <p className="wrap-anywhere font-mono text-xs text-muted-foreground">{parts.link.path}</p> : null}
        {inputView(message)}
        {resultView(message, resultText)}
      </div>
    </VerticalLineContainer>
  )

  if (toolContent !== null) {
    return (
      <MetaRow className="w-full">
        <ExpandableRow expandedContent={expandedContent}>{toolContent}</ExpandableRow>
      </MetaRow>
    )
  }

  return (
    <MetaRow className="w-full">
      <DisclosureRow label={label} expandedContent={expandedContent}>
        <div className="relative flex size-5 shrink-0 items-center justify-center">
          {message.isError
            ? <X strokeWidth={1.7} className="size-4 text-destructive-text" />
            : <LucideIconWrapper icon={toolIcon(message)} className="size-4 text-muted-foreground" />}
        </div>
        {parts.verb === "" ? null : (
          <MetaLabel className="shrink-0 whitespace-nowrap text-muted-foreground">
            <AnimatedShinyText animate={showLoadingState}>{parts.verb}</AnimatedShinyText>
          </MetaLabel>
        )}
        <ToolRowTarget parts={parts} messageId={message.id} />
        {parts.hint === "" ? null : <span className="min-w-0 truncate text-13 text-muted-foreground max-roomy:shrink-[999]">{parts.hint}</span>}
      </DisclosureRow>
    </MetaRow>
  )
}
