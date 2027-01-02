import { type ReactNode, memo, useId } from "react"
import { ChevronRight } from "lucide-react"
import { KannaTranscriptRow, provenanceToolOf, type ResolvedTranscriptRow } from "#client/app/KannaTranscript.tsx"
import { cn } from "#client/lib/utils.ts"
import type { ProviderCatalogEntry } from "#shared/types.ts"
import { ProviderIcon } from "#client/components/workspace/ProviderIcon.tsx"
import { toolActionsLabel } from "#client/components/messages/CollapsedToolGroup.tsx"
import { TRANSCRIPT_DISCLOSURE_CLASS } from "#client/components/messages/shared.tsx"
import { useTranscriptRowActions } from "#client/app/transcriptActionsContext.tsx"
import { DELEGATE_SUBAGENT_TOOL_NAME } from "#client/app/subagent-run-placement.ts"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { TRANSCRIPT_COLUMN_CLASS } from "#client/app/ChatPage/transcriptViewport.ts"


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
  author?: ProviderCatalogEntry | null
  authorUnderChrome?: boolean
}

function ProvenanceDisclosure({ row, expanded, controls, tapRoomBelow }: { row: ResolvedTranscriptRow; expanded: boolean; controls: string; tapRoomBelow: boolean }) {
  const onExpandedChange = useTranscriptRowActions().onToolGroupExpandedChange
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
  author = null,
  authorUnderChrome = false,
}: TranscriptRowFrameProps) {
  const foldsProvenance = author !== null && provenanceToolOf(row) !== null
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
      {author ? (
        <div className={cn("flex items-center gap-[9px]", showsRow ? "mb-4" : "mb-3")}>
          <ProviderIcon provider={author.id} className="size-[31px]" />
          <strong className="min-w-0 truncate text-sm leading-[1.45] font-semibold text-foreground">{author.label}</strong>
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
