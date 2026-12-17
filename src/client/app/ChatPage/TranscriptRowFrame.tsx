import { type ReactNode, memo } from "react"
import { KannaTranscriptRow, type ResolvedTranscriptRow } from "../KannaTranscript"
import { cn } from "../../lib/utils"
import { KannaMark } from "../../components/workspace/WorkspaceIcon"
import { DELEGATE_SUBAGENT_TOOL_NAME } from "../subagent-run-placement"


export function delegateRunIdOf(row: ResolvedTranscriptRow): string | null {
  return row.kind === "single"
    && row.message.kind === "tool"
    && row.message.toolName === DELEGATE_SUBAGENT_TOOL_NAME
    ? row.message.toolId
    : null
}

interface TranscriptRowFrameProps {
  row: ResolvedTranscriptRow
  gapClass: string
  arriveIndex: number | undefined
  toolGroupExpanded: boolean | undefined
  runTree: ReactNode
  authorLabel?: string | null
}

function TranscriptRowFrameImpl({
  row,
  gapClass,
  arriveIndex,
  toolGroupExpanded,
  runTree,
  authorLabel = null,
}: TranscriptRowFrameProps) {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-[750px]",
        gapClass,
        arriveIndex !== undefined && "kanna-transcript-row-in",
      )}
      style={arriveIndex === undefined
        ? undefined
        : { animationDelay: `calc(${arriveIndex} * var(--motion-stagger-loose))` }}
      data-transcript-row-id={row.id}
    >
      {authorLabel ? (
        <div className="mb-4 flex items-center gap-[9px]">
          <KannaMark />
          <strong className="min-w-0 truncate text-sm leading-[1.45] font-semibold text-foreground">{authorLabel}</strong>
        </div>
      ) : null}
      <KannaTranscriptRow row={row} toolGroupExpanded={toolGroupExpanded} />
      {runTree}
    </div>
  )
}

export const TranscriptRowFrame = memo(TranscriptRowFrameImpl)
