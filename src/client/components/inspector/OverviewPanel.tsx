import { useId, useMemo, type ReactNode } from "react"
import { Link } from "react-router-dom"
import type { ChatDiffFile, ChatDiffSnapshot } from "#shared/git-diff-types.ts"
import type { HydratedTranscriptMessage } from "#shared/types.ts"
import { resolveDiffFilePath } from "#client/app/ChatPage/gitSidebarPaths.ts"
import { settingsSectionPath } from "#client/app/settingsSections.ts"
import { connectorNeedsAttention, connectorStatus, connectorStatusLabel } from "#client/lib/connectorStatus.ts"
import { indexArtifacts } from "#client/lib/inspectorArtifacts.ts"
import { cn } from "#client/lib/utils.ts"
import { selectCustomMcpServers, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import type { TranscriptViewer } from "#client/stores/transcriptJumpStore.ts"
import { Button } from "#client/components/ui/button.tsx"
import { ActivitySections, ArtifactRow, PanelScroll, SessionContext, type SessionContextProps, type InspectorSection } from "#client/components/inspector/Inspector.tsx"
import { DIFF_ADD_TEXT, DIFF_DEL_TEXT, INSPECTOR_EMPTY, INSPECTOR_META, INSPECTOR_PRESSABLE_ROW, INSPECTOR_ROW } from "#client/components/inspector/inspectorStyle.ts"
import { reviewOfLocalFile, useInspectorReview } from "#client/components/inspector/reviewTarget.tsx"

const OVERVIEW_ROWS = 5
const NO_FILES: readonly ChatDiffFile[] = []

type ActivityProps = Parameters<typeof ActivitySections>[0]

export interface OverviewPanelProps extends SessionContextProps, Omit<ActivityProps, "omitEmpty"> {
  viewer: TranscriptViewer
  messages: readonly HydratedTranscriptMessage[]
  diffs: ChatDiffSnapshot | null
  onOpenSection: (section: InspectorSection) => void
}

function OverviewSection({ title, aside, opens, onOpenSection, children }: {
  title: string
  aside?: ReactNode
  opens?: InspectorSection
  onOpenSection: (section: InspectorSection) => void
  children: ReactNode
}) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId}>
      <div className="mb-[3px] flex min-h-8 min-w-0 items-center gap-2 pl-2.5">
        <h3 id={headingId} className="shrink-0 text-13 font-[550] text-muted-foreground">{title}</h3>
        <span className={cn("min-w-0 flex-1 truncate", INSPECTOR_META)}>{aside}</span>
        {opens === undefined ? null : (
          <Button type="button" size="sm" variant="ghost" className="shrink-0" aria-label={`Open ${title}`} onClick={() => onOpenSection(opens)}>Open</Button>
        )}
      </div>
      {children}
    </section>
  )
}

function DiffTally({ additions, deletions }: { additions: number; deletions: number }) {
  return (
    <span className="shrink-0 font-mono text-13 tabular-nums">
      <span className={DIFF_ADD_TEXT}>+{additions}</span> <span className={DIFF_DEL_TEXT}>−{deletions}</span>
    </span>
  )
}

function ChangedFileRow({ file, localPath }: { file: ChatDiffFile; localPath: string }) {
  const onReview = useInspectorReview()
  const rowClass = "flex w-full min-w-0 items-center gap-[9px] px-2.5 py-2 text-left"
  const label = <span className="min-w-0 flex-1 truncate text-sm text-foreground">{file.path}</span>
  const tally = <DiffTally additions={file.additions} deletions={file.deletions} />
  if (onReview === null || file.changeType === "deleted") {
    return <li data-overview-change={file.path} className={cn(rowClass, INSPECTOR_ROW)}>{label}{tally}</li>
  }
  return (
    <li data-overview-change={file.path}>
      <button
        type="button"
        aria-label={`Review ${file.path}`}
        className={cn(rowClass, "cursor-pointer", INSPECTOR_PRESSABLE_ROW)}
        onClick={() => onReview(reviewOfLocalFile(resolveDiffFilePath(localPath, file.path)))}
      >
        {label}{tally}
      </button>
    </li>
  )
}

function ChangesSummary({ diffs, localPath, onOpenSection }: { diffs: ChatDiffSnapshot | null; localPath: string; onOpenSection: (section: InspectorSection) => void }) {
  const files = diffs?.status === "ready" ? diffs.files : NO_FILES
  const totals = useMemo(() => files.reduce((sum, file) => ({ additions: sum.additions + file.additions, deletions: sum.deletions + file.deletions }), { additions: 0, deletions: 0 }), [files])
  const hidden = files.length - OVERVIEW_ROWS
  let empty: string | null = null
  if (diffs === null || diffs.status === "unknown") empty = "Checking this checkout for changes…"
  else if (diffs.status === "no_repo") empty = "This folder is not a Git repository."
  else if (files.length === 0) empty = "No file changes yet."
  return (
    <OverviewSection title="Changes" opens="changes" onOpenSection={onOpenSection} aside={files.length === 0 ? null : <DiffTally additions={totals.additions} deletions={totals.deletions} />}>
      {empty === null ? (
        <ul className="space-y-0.5" aria-label="Changed files">
          {files.slice(0, OVERVIEW_ROWS).map((file) => <ChangedFileRow key={file.path} file={file} localPath={localPath} />)}
        </ul>
      ) : <p className={INSPECTOR_EMPTY}>{empty}</p>}
      {hidden > 0 ? <p className={cn("px-2.5 pt-1 tabular-nums", INSPECTOR_META)}>{hidden} more changed files are in Changes.</p> : null}
    </OverviewSection>
  )
}

function ConnectorsSummary({ onOpenSection }: { onOpenSection: (section: InspectorSection) => void }) {
  const servers = useAppSettingsStore(selectCustomMcpServers)
  const rows = useMemo(() => servers.map((server) => ({ id: server.id, name: server.name, status: connectorStatus(server) })), [servers])
  const attention = rows.filter((row) => connectorNeedsAttention(row.status)).length
  return (
    <OverviewSection title="Connectors" onOpenSection={onOpenSection} aside={attention === 0 ? null : `${attention} to reconnect`}>
      {rows.length === 0 ? <p className={INSPECTOR_EMPTY}>No MCP servers added yet.</p> : (
        <ul className="space-y-0.5" aria-label="MCP servers">
          {rows.map((row) => (
            <li key={row.id} data-overview-connector={row.name} className={cn("flex min-w-0 items-center gap-[9px] px-2.5 py-2", INSPECTOR_ROW)}>
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{row.name}</span>
              <span className={cn("shrink-0 text-13", connectorNeedsAttention(row.status) ? "font-[550] text-destructive-text" : "text-muted-foreground")}>{connectorStatusLabel(row.status)}</span>
            </li>
          ))}
        </ul>
      )}
      <Link to={settingsSectionPath("mcp-servers")} className={cn("ml-2.5 mt-1 inline-block rounded-[4px] underline underline-offset-[3px] hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand", INSPECTOR_META)}>Manage MCP servers</Link>
    </OverviewSection>
  )
}

export function OverviewPanel({ runtime, entries, resolvedBindings, viewer, messages, diffs, onOpenSection, ...activity }: OverviewPanelProps) {
  const artifacts = useMemo(() => indexArtifacts(messages, runtime.localPath).reverse(), [messages, runtime.localPath])
  const hiddenArtifacts = artifacts.length - OVERVIEW_ROWS
  return (
    <PanelScroll>
      <OverviewSection title="Session" onOpenSection={onOpenSection}>
        <SessionContext runtime={runtime} entries={entries} resolvedBindings={resolvedBindings} />
      </OverviewSection>
      <ConnectorsSummary onOpenSection={onOpenSection} />
      <ChangesSummary diffs={diffs} localPath={runtime.localPath} onOpenSection={onOpenSection} />
      <ActivitySections {...activity} omitEmpty />
      <OverviewSection title="Artifacts" opens="artifacts" onOpenSection={onOpenSection}>
        {artifacts.length === 0 ? <p className={INSPECTOR_EMPTY}>No rendered output in the loaded transcript yet.</p> : (
          <ul className="space-y-0.5" aria-label="Latest rendered output">
            {artifacts.slice(0, OVERVIEW_ROWS).map((artifact) => <ArtifactRow key={artifact.id} viewer={viewer} artifact={artifact} />)}
          </ul>
        )}
        {hiddenArtifacts > 0 ? <p className={cn("px-2.5 pt-1 tabular-nums", INSPECTOR_META)}>{hiddenArtifacts} earlier ones are in Artifacts.</p> : null}
      </OverviewSection>
    </PanelScroll>
  )
}
