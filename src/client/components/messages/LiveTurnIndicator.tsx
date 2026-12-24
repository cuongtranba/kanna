import { memo, useMemo } from "react"
import { Brain } from "lucide-react"
import type { LiveBlock } from "#shared/live-block.ts"
import { selectHoldHiddenLiveText, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useLiveBlock } from "#client/stores/liveBlockStore.ts"
import { formatByteSize } from "#client/lib/formatByteSize.ts"
import { toolIconByName } from "#client/lib/toolPresentation.ts"
import { renderMarkdownBlocks, renderMarkdownWithCaret } from "#client/components/lexical/markdown/renderMessage.tsx"
import { renderMarkdownToReact } from "#client/components/lexical/markdown/lexicalToReact.tsx"
import { AnimatedShinyText } from "#client/components/ui/animated-shiny-text.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { TruncatedText } from "#client/components/ui/truncated-text.tsx"
import { timerAdapter, domAdapter } from "#client/adapters/index.ts"
import type { DomPort, TimerPort } from "#client/ports/index.ts"
import { closeOpenMarkup, splitParagraphs } from "#client/components/messages/live-typewriter.ts"
import { TRANSCRIPT_PROSE_CLASS } from "#client/components/messages/TextMessage.tsx"
import { THINKING_BODY_CLASS } from "#client/components/messages/ThinkingBlock.tsx"
import { cn } from "#client/lib/utils.ts"
import { useLiveTypewriter, type LiveTypewriter } from "#client/components/messages/useLiveTypewriter.ts"
import { LucideIconWrapper, MetaContent, MetaLabel, MetaRow } from "#client/components/messages/shared.tsx"

type LiveTextBlock = Extract<LiveBlock, { kind: "text" }>
type LiveThinkingBlock = Extract<LiveBlock, { kind: "thinking" }>
type LiveToolUseBlock = Extract<LiveBlock, { kind: "tool_use" }>

export interface LiveTurnPorts {
  timer?: TimerPort
  dom?: DomPort
}

type CaretState = "revealing" | "idle" | "still"

function caretStateOf(typewriter: LiveTypewriter): CaretState {
  if (typewriter.reducedMotion) return "still"
  return typewriter.revealing ? "revealing" : "idle"
}

function LiveParagraphView({ source }: { source: string }) {
  return renderMarkdownBlocks(source)
}

const LiveParagraph = memo(LiveParagraphView)

function LiveText({ block, ports }: { block: LiveTextBlock; ports: LiveTurnPorts }) {
  const typewriter = useLiveTypewriter(block.text, ports.timer ?? timerAdapter, ports.dom ?? domAdapter)
  const caretState = caretStateOf(typewriter)
  const paragraphs = splitParagraphs(typewriter.revealed)
  const trailing = paragraphs[paragraphs.length - 1] ?? ""
  const trailingSource = closeOpenMarkup(trailing + typewriter.ghost).trimEnd()
  return (
    <div
      data-testid="live-block-text"
      className={TRANSCRIPT_PROSE_CLASS}
    >
      {paragraphs.slice(0, -1).map((source, index) => (
        <LiveParagraph key={index} source={source} />
      ))}
      {renderMarkdownWithCaret(trailingSource, {
        ghostLength: typewriter.ghost.length,
        renderTail: (ghost) => (
          <>
            <span aria-hidden="true" data-testid="live-caret" data-caret={caretState} className="kanna-live-caret" />
            {ghost.length > 0 ? (
              <span aria-hidden="true" data-testid="live-ghost" className="select-none text-transparent">
                {ghost}
              </span>
            ) : null}
          </>
        ),
      })}
    </div>
  )
}

function LiveThinking({ block }: { block: LiveThinkingBlock }) {
  const trimmed = block.text.trim()
  const rendered = useMemo(() => renderMarkdownToReact(trimmed), [trimmed])
  return (
    <div data-testid="live-block-thinking" className="px-0.5 w-full max-w-[70ch]">
      <div className="flex items-center gap-1.5 text-13 text-muted-foreground">
        <Brain aria-hidden strokeWidth={1.7} className="size-4" />
        <AnimatedShinyText className="ml-0">
          Thinking…
        </AnimatedShinyText>
      </div>
      {trimmed.length > 0 ? (
        <div className={cn(THINKING_BODY_CLASS, "flex max-h-56 flex-col justify-end overflow-hidden")}>
          <div>{rendered}</div>
        </div>
      ) : null}
    </div>
  )
}

function LiveToolUse({ block }: { block: LiveToolUseBlock }) {
  return (
    <MetaRow className="ml-[1px] w-full">
      <MetaContent className="min-w-0 flex-1 gap-2 text-sm">
        <Spinner className="size-4 text-muted-foreground" />
        <LucideIconWrapper icon={toolIconByName(block.toolName)} className="size-4 shrink-0 text-muted-foreground" />
        <MetaLabel className="shrink-0">
          <AnimatedShinyText>{block.toolName}</AnimatedShinyText>
        </MetaLabel>
        {block.subject ? (
          <TruncatedText tooltip={block.subject} inline className="min-w-0 text-muted-foreground">
            {block.subject}
          </TruncatedText>
        ) : null}
        {block.inputChars > 0 ? (
          <span data-testid="live-block-size" className="ml-auto shrink-0 text-13 tabular-nums text-muted-foreground">
            {formatByteSize(block.inputChars)}
          </span>
        ) : null}
      </MetaContent>
    </MetaRow>
  )
}

interface LiveTurnIndicatorProps {
  chatId: string | null
  isShown: boolean
  ports?: LiveTurnPorts
}

export function LiveTurnIndicator({ chatId, isShown, ports = {} }: LiveTurnIndicatorProps) {
  const isHoldOn = useAppSettingsStore(selectHoldHiddenLiveText)
  const block = useLiveBlock(chatId, isShown || !isHoldOn)
  if (block === null) return null
  if (block.kind === "text") return <LiveText block={block} ports={ports} />
  if (block.kind === "thinking") return <LiveThinking block={block} />
  return <LiveToolUse block={block} />
}
