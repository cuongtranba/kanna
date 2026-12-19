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
import { TRANSCRIPT_COLUMN_CLASS } from "./transcriptViewport"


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

function ProvenanceDisclosure({ row, expanded, controls, tapRoomBelow }: { row: ResolvedTranscriptRow; expanded: boolean; controls: string; tapRoomBelow: boolean }) {
  const onExpandedChange = useTranscriptActions().onToolGroupExpandedChange
  const tool = provenanceToolOf(row)
  if (tool === null) return null
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={() => onExpandedChange(row.id, !expanded)}
      className={cn(TOUCH_HIT_AREA, TRANSCRIPT_DISCLOSURE_CLASS, "shrink-0", tapRoomBelow && "max-md:self-stretch max-md:after:top-0 max-md:after:translate-y-0", expanded && "text-foreground")}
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
  const showsRow = !foldsProvenance || (toolGroupExpanded ?? false)
  const provenanceId = useId()
  return (
    <div
      className={cn(
        TRANSCRIPT_COLUMN_CLASS,
        gapClass,
        arriveIndex !== undefined && "kanna-transcript-row-in",
      )}
      style={arriveIndex === undefined
        ? undefined
        : { animationDelay: `calc(${arriveIndex} * var(--motion-stagger-loose))` }}
      data-transcript-row-id={row.id}
    >
      {authorLabel ? (
        <div className={cn("flex items-center gap-[9px]", showsRow ? "mb-4" : "mb-3")}>
          <KannaMark />
          <strong className="min-w-0 truncate text-sm leading-[1.45] font-semibold text-foreground">{authorLabel}</strong>
          {foldsProvenance ? <ProvenanceDisclosure row={row} expanded={toolGroupExpanded ?? false} controls={provenanceId} tapRoomBelow={authorUnderChrome} /> : null}
        </div>
      ) : null}
      {foldsProvenance && showsRow ? <div id={provenanceId}><KannaTranscriptRow row={row} toolGroupExpanded={toolGroupExpanded} /></div> : null}
      {foldsProvenance ? null : <KannaTranscriptRow row={row} toolGroupExpanded={toolGroupExpanded} />}
      {runTree}
    </div>
  )
}

export const TranscriptRowFrame = memo(TranscriptRowFrameImpl)
