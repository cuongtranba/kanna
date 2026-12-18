import { type ReactNode, memo, useId } from "react"
import { ChevronRight } from "lucide-react"
import { KannaTranscriptRow, provenanceToolOf, type ResolvedTranscriptRow } from "../KannaTranscript"
import { cn } from "../../lib/utils"
import { KannaMark } from "../../components/workspace/WorkspaceIcon"
import { toolActionsLabel } from "../../components/messages/CollapsedToolGroup"
import { TRANSCRIPT_DISCLOSURE_CLASS } from "../../components/messages/shared"
import { useTranscriptActions } from "../transcriptActionsContext"
import { DELEGATE_SUBAGENT_TOOL_NAME } from "../subagent-run-placement"
import { TOUCH_HIT_AREA } from "./detail/cardActions"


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
  authorUnderChrome?: boolean
}

function ProvenanceDisclosure({ row, expanded, controls }: { row: ResolvedTranscriptRow; expanded: boolean; controls: string }) {
  const onExpandedChange = useTranscriptActions().onToolGroupExpandedChange
  const tool = provenanceToolOf(row)
  if (tool === null) return null
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={() => onExpandedChange(row.id, !expanded)}
      className={cn(TOUCH_HIT_AREA, TRANSCRIPT_DISCLOSURE_CLASS, "shrink-0", expanded && "text-foreground")}
    >
      <ChevronRight aria-hidden strokeWidth={1.7} className={cn("size-4 text-chevron transition-transform duration-200 motion-reduce:transition-none", expanded && "rotate-90")} />
      <span>{toolActionsLabel([tool])}</span>
    </button>
  )
}

function TranscriptRowFrameImpl({
  row,
  gapClass,
  arriveIndex,
  toolGroupExpanded,
  runTree,
  authorLabel = null,
  authorUnderChrome = false,
}: TranscriptRowFrameProps) {
  const foldsProvenance = authorLabel !== null && provenanceToolOf(row) !== null
  const needsTapRoom = foldsProvenance && authorUnderChrome
  const showsRow = !foldsProvenance || (toolGroupExpanded ?? false)
  const provenanceId = useId()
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
        <div className={cn("flex items-center gap-[9px]", showsRow ? "mb-4" : "mb-3", needsTapRoom && "max-md:min-h-11", needsTapRoom && (showsRow ? "max-md:mb-[9.5px]" : "max-md:mb-[5.5px]"))}>
          <KannaMark />
          <strong className="min-w-0 truncate text-sm leading-[1.45] font-semibold text-foreground">{authorLabel}</strong>
          {foldsProvenance ? <ProvenanceDisclosure row={row} expanded={toolGroupExpanded ?? false} controls={provenanceId} /> : null}
        </div>
      ) : null}
      {foldsProvenance && showsRow ? <div id={provenanceId}><KannaTranscriptRow row={row} toolGroupExpanded={toolGroupExpanded} /></div> : null}
      {foldsProvenance ? null : <KannaTranscriptRow row={row} toolGroupExpanded={toolGroupExpanded} />}
      {runTree}
    </div>
  )
}

export const TranscriptRowFrame = memo(TranscriptRowFrameImpl)
