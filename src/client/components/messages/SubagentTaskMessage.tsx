import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { useCallback } from "react"
import { UserRound, ArrowUp, ChevronRight, Loader2 } from "lucide-react"
import { cn } from "#client/lib/utils.ts"
import { formatCompactDuration } from "#client/lib/formatDuration.ts"
import { type StatusTone } from "#client/lib/statusLabel.ts"
import { StateMarkLabel } from "#client/components/ui/state-mark.tsx"
import { formatContextWindowTokens } from "#client/lib/contextWindow.ts"
import { processTranscriptMessages } from "#client/lib/parseTranscript.ts"
import { onRejected } from "#shared/errors.ts"
import type { SubagentTaskResult, SubagentToolStats } from "#shared/types.ts"
import { SubagentEntryRow } from "#client/components/messages/SubagentEntryRow.tsx"
import { useSubagentTranscriptFetch } from "#client/components/messages/subagent-fetch-context.tsx"
import { SubagentTaskMessageStore } from "#client/components/messages/SubagentTaskMessage.store.ts"

interface Props {
  subagentType?: string
  model?: string
  result?: SubagentTaskResult
  isError?: boolean
  localPath?: string | null
}

function toneFor(status: string | undefined, isError: boolean | undefined): StatusTone {
  if (isError || status === "failed" || status === "error") return "destructive"
  if (status === "in_progress" || status === "running") return "active"
  return "muted"
}

function summarizeToolStats(stats: SubagentToolStats | undefined): string {
  if (!stats) return ""
  const parts: string[] = []
  const push = (n: number | undefined, singular: string, plural: string) => {
    if (n && n > 0) parts.push(`${n} ${n === 1 ? singular : plural}`)
  }
  push(stats.readCount, "read", "reads")
  push(stats.editFileCount, "edit", "edits")
  push(stats.bashCount, "cmd", "cmds")
  push(stats.searchCount, "search", "searches")
  push(stats.otherToolCount, "tool", "tools")
  return parts.join(" · ")
}

function SubagentTaskMessageInner({ subagentType, model, result, isError, localPath }: Props) {
  const name = subagentType || "Agent"
  const shownModel = result?.resolvedModel ?? model
  const tone = toneFor(result?.status, isError)
  const toolSummary = summarizeToolStats(result?.toolStats)

  const fetchTranscript = useSubagentTranscriptFetch()
  const agentId = result?.agentId
  const canExpand = Boolean(fetchTranscript && agentId)

  const expanded = SubagentTaskMessageStore.useScopedStore((s) => s.expanded)
  const loading = SubagentTaskMessageStore.useScopedStore((s) => s.loading)
  const loaded = SubagentTaskMessageStore.useScopedStore((s) => s.loaded)
  const children = SubagentTaskMessageStore.useScopedStore((s) => s.children)
  const error = SubagentTaskMessageStore.useScopedStore((s) => s.error)
  const setExpanded = SubagentTaskMessageStore.useScopedStore((s) => s.setExpanded)
  const setLoading = SubagentTaskMessageStore.useScopedStore((s) => s.setLoading)
  const setLoaded = SubagentTaskMessageStore.useScopedStore((s) => s.setLoaded)
  const setChildren = SubagentTaskMessageStore.useScopedStore((s) => s.setChildren)
  const setError = SubagentTaskMessageStore.useScopedStore((s) => s.setError)

  const onToggle = useCallback(() => {
    if (!fetchTranscript || !agentId) return
    const next = !expanded
    setExpanded(next)
    if (next && !loaded && !loading) {
      setLoading(true)
      setError(null)
      fetchTranscript(agentId)
        .then((entries) => {
          setChildren(processTranscriptMessages(entries))
          setLoaded(true)
        })
        .catch(onRejected((error) => setError(error.message)))
        .finally(() => setLoading(false))
    }
  }, [fetchTranscript, agentId, expanded, loaded, loading, setExpanded, setLoading, setError, setChildren, setLoaded])

  const header = (
    <div className="flex items-center gap-2 min-w-0">
      {canExpand ? (
        <ChevronRight strokeWidth={1.7} className={cn("size-4 shrink-0 text-chevron transition-transform duration-200 motion-reduce:transition-none", expanded && "rotate-90")} aria-hidden />
      ) : (
        <UserRound aria-hidden strokeWidth={1.7} className="size-4 shrink-0 text-muted-foreground" />
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <span className="truncate text-sm text-footer-text transition-colors duration-150 group-hover/subagent:text-foreground motion-reduce:transition-none">{name}</span>
        {shownModel && <span className="shrink-0 font-mono text-xs text-muted-foreground">{shownModel}</span>}
        {result?.status && <StateMarkLabel tone={tone} label={result.status} />}
        {result?.totalTokens != null && result.totalTokens > 0 && (
          <span className="inline-flex shrink-0 items-center gap-0.5 text-13 tabular-nums text-muted-foreground">
            <ArrowUp className="size-3" aria-hidden />
            {formatContextWindowTokens(result.totalTokens)} tokens
          </span>
        )}
        {result?.totalDurationMs != null && result.totalDurationMs > 0 && (
          <span className="shrink-0 text-13 tabular-nums text-muted-foreground">
            {formatCompactDuration(result.totalDurationMs)}
          </span>
        )}
        {toolSummary && (
          <span className="min-w-0 truncate text-13 tabular-nums text-muted-foreground">{toolSummary}</span>
        )}
        {loading && <Loader2 className="size-3 animate-spin text-muted-foreground" aria-label="Loading" />}
      </div>
    </div>
  )

  if (!canExpand) return header

  return (
    <div className="min-w-0">
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="group/subagent w-full cursor-pointer rounded-[7px] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand">
        {header}
      </button>
      {expanded && (
        <div className="mt-2 ml-2 space-y-2 border-l border-border pl-4">
          {error && <div className="text-13 text-destructive-text">{error}</div>}
          {!error && loaded && children.length === 0 && (
            <div className="text-13 text-muted-foreground">No subagent activity recorded.</div>
          )}
          {children.map((message) => (
            <SubagentEntryRow key={message.id} message={message} localPath={localPath ?? ""} />
          ))}
        </div>
      )}
    </div>
  )
}

export const SubagentTaskMessage = withScopedStore(SubagentTaskMessageStore, SubagentTaskMessageInner)
