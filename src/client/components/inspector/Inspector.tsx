import { useEffect, useId, useMemo, useRef, type KeyboardEvent, type ReactNode } from "react"
import { Bot, Code2, FileCode2, FileText, Image, LayoutDashboard, ListOrdered, Network, SquareTerminal } from "lucide-react"
import { getProviderCatalog } from "#shared/provider-model-types.ts"
import type { ChatBackgroundTask, ChatHistoryPage, ChatRuntime, HydratedTranscriptMessage, QueuedChatMessage, ResolvedProjectBinding, SubagentRunSummary, TranscriptEntry } from "#shared/types.ts"
import { BackgroundTasksSection } from "#client/app/BackgroundTasksSection.tsx"
import { deriveLatestContextWindowSnapshot, formatContextWindowTokens } from "#client/lib/contextWindow.ts"
import { indexArtifacts, type InspectorArtifact, type InspectorArtifactKind } from "#client/lib/inspectorArtifacts.ts"
import { cn } from "#client/lib/utils.ts"
import { runStepsKey, useInspectorActivityStore } from "#client/stores/inspectorActivityStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useTranscriptJumpStore, type TranscriptViewer } from "#client/stores/transcriptJumpStore.ts"
import { Button } from "#client/components/ui/button.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { reviewOfArtifact, useInspectorReview } from "#client/components/inspector/reviewTarget.tsx"
import { INSPECTOR_EMPTY, INSPECTOR_ICON_STROKE, INSPECTOR_META, INSPECTOR_ROW, RUN_STATUS_TEXT } from "#client/components/inspector/inspectorStyle.ts"

export const INSPECTOR_SECTIONS = ["overview", "changes", "terminal", "activity", "artifacts"] as const
export type InspectorSection = (typeof INSPECTOR_SECTIONS)[number]

export const SECTION_LABELS: Record<InspectorSection, string> = {
  overview: "Overview",
  changes: "Changes",
  terminal: "Terminal",
  activity: "Activity",
  artifacts: "Artifacts",
}

export interface InspectorOwner {
  readonly title: string
  readonly checkoutLabel: string | null
}

export type InspectorFocusMode = "move" | "if-lost"

export interface InspectorFocusRequest {
  readonly nonce: number
  readonly mode: InspectorFocusMode
}

interface InspectorProps {
  owner: InspectorOwner | null
  section: InspectorSection
  onSectionChange: (section: InspectorSection) => void
  onClose: () => void
  panels: Record<InspectorSection, ReactNode>
  focusRequest: InspectorFocusRequest | null
  onFocusRequestHandled: (nonce: number) => void
  shown?: boolean
  review?: ReactNode
}

function sectionAfter(section: InspectorSection, key: string): InspectorSection | null {
  const index = INSPECTOR_SECTIONS.indexOf(section)
  const last = INSPECTOR_SECTIONS.length - 1
  if (key === "ArrowRight") return INSPECTOR_SECTIONS[index === last ? 0 : index + 1] ?? null
  if (key === "ArrowLeft") return INSPECTOR_SECTIONS[index === 0 ? last : index - 1] ?? null
  if (key === "Home") return INSPECTOR_SECTIONS[0]
  if (key === "End") return INSPECTOR_SECTIONS[last] ?? null
  return null
}

export function Inspector({ owner, section, onSectionChange, onClose, panels, focusRequest, onFocusRequestHandled, shown = true, review = null }: InspectorProps) {
  const tablistRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (focusRequest === null || !shown) return
    onFocusRequestHandled(focusRequest.nonce)
    const tablist = tablistRef.current
    const focused = tablist?.ownerDocument.activeElement
    const focusStillUsable = focused && focused !== tablist?.ownerDocument.body && focused.closest("[inert]") === null && focused.getClientRects().length > 0
    if (focusRequest.mode === "if-lost" && focusStillUsable) return
    tablist?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus()
  }, [focusRequest, onFocusRequestHandled, shown])

  const handleTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next = sectionAfter(section, event.key)
    if (next === null) return
    event.preventDefault()
    onSectionChange(next)
    tablistRef.current?.querySelector<HTMLButtonElement>(`#inspector-tab-${next}`)?.focus()
  }

  return (
    <section role="region" aria-label="Inspector" className="@container flex h-full min-h-0 flex-col border-l border-border bg-background">
      <header className="flex min-h-[58px] shrink-0 items-center gap-[9px] py-2 pl-[22px] pr-[13px] @max-md:pl-[13px]">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{owner?.title ?? "No session in focus"}</p>
          {owner?.checkoutLabel ? <p className={cn("truncate", INSPECTOR_META)}>{owner.checkoutLabel}</p> : null}
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="Close inspector" className="shrink-0 text-header-text" onClick={onClose}>
          <WorkspaceIcon name="close" />
        </Button>
      </header>
      {review === null ? null : review}
      <div ref={tablistRef} role="tablist" hidden={review !== null} aria-label="Inspector sections" className="mx-[13px] flex shrink-0 gap-[3px] overflow-x-auto border-b border-border pb-[13px] [&[hidden]]:hidden">
        {INSPECTOR_SECTIONS.map((candidate) => (
          <button
            key={candidate}
            id={`inspector-tab-${candidate}`}
            type="button"
            role="tab"
            aria-selected={candidate === section}
            aria-controls={`inspector-panel-${candidate}`}
            tabIndex={candidate === section ? 0 : -1}
            onClick={() => onSectionChange(candidate)}
            onKeyDown={handleTabKey}
            className={cn(
              "flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-[8px] px-3 py-1.5 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none @max-md:px-1 @max-md:text-13",
              candidate === section ? "bg-chip font-[550] text-tab-text-active" : "text-muted-foreground hover:bg-hover",
            )}
          >
            {SECTION_LABELS[candidate]}
          </button>
        ))}
      </div>
      <div role="tabpanel" hidden={review !== null} id={`inspector-panel-${section}`} aria-labelledby={`inspector-tab-${section}`} className="flex min-h-0 flex-1 flex-col [&[hidden]]:hidden">
        {panels[section]}
      </div>
    </section>
  )
}

export function PanelScroll({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 space-y-[22px] overflow-y-auto px-[13px] pb-[18px] pt-[14px]">{children}</div>
}

export function PanelHeading({ id, children }: { id: string; children: ReactNode }) {
  return <h3 id={id} className="mb-[7px] px-2.5 text-13 font-[550] text-muted-foreground">{children}</h3>
}

function firstLine(text: string): string {
  return text.split("\n").find((line) => line.trim() !== "")?.trim() ?? ""
}

function stepSummary(entry: TranscriptEntry): string {
  switch (entry.kind) {
    case "assistant_text":
      return firstLine(entry.text)
    case "user_prompt":
      return firstLine(entry.content)
    case "tool_call":
      return `Used ${entry.tool.toolName}`
    case "tool_result":
      return entry.isError ? "Tool failed" : "Tool finished"
    default:
      return entry.kind.replaceAll("_", " ")
  }
}

interface ActivityPanelProps {
  chatId: string
  queuedMessages: readonly QueuedChatMessage[]
  backgroundTasks: ChatBackgroundTask[]
  subagentRuns: Readonly<Record<string, SubagentRunSummary>>
  loadRunEntries: (chatId: string, runId: string, beforeCursor?: string) => Promise<ChatHistoryPage>
}

function RunSteps({ chatId, run, loadRunEntries }: { chatId: string; run: SubagentRunSummary; loadRunEntries: ActivityPanelProps["loadRunEntries"] }) {
  const key = runStepsKey(chatId, run.runId)
  const expanded = useInspectorActivityStore((store) => store.expanded[key] ?? false)
  const pages = useInspectorActivityStore((store) => store.pages[key] ?? null)
  const toggleRun = useInspectorActivityStore((store) => store.toggleRun)
  const appendPage = useInspectorActivityStore((store) => store.appendPage)
  const loadKey = pendingActionKey("inspector.runSteps", key)
  const loading = usePendingAction(loadKey)

  const loadPage = (beforeCursor?: string) => {
    runPendingAction(loadKey, async () => {
      appendPage(key, await loadRunEntries(chatId, run.runId, beforeCursor))
    })
  }

  const handleToggle = () => {
    toggleRun(key)
    if (!expanded && pages === null) loadPage()
  }

  const handleLoadOlder = () => {
    if (pages?.olderCursor) loadPage(pages.olderCursor)
  }

  return (
    <li className={INSPECTOR_ROW}>
      <div className="flex items-center gap-[9px] px-2.5 py-2">
        <Bot aria-hidden strokeWidth={INSPECTOR_ICON_STROKE} className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-foreground">{run.label ?? run.subagentName}</p>
          <p className={cn("mt-[3px] truncate", INSPECTOR_META)}>{run.subagentName} · <span className={RUN_STATUS_TEXT[run.status]}>{run.status}</span> · {run.entryCount} steps</p>
        </div>
        <Button type="button" size="sm" variant="ghost" className="shrink-0" aria-expanded={expanded} onClick={handleToggle}>
          {expanded ? "Hide steps" : "Show steps"}
        </Button>
      </div>
      {expanded ? (
        <div className="pb-2 pl-[35px] pr-2.5">
          {loading && pages === null ? <p role="status" className={INSPECTOR_META}>Loading steps…</p> : null}
          <ol className="space-y-1 border-l border-border pl-[9px]">
            {(pages?.entries ?? []).map((entry) => (
              <li key={entry._id} className="truncate text-13 text-foreground">{stepSummary(entry)}</li>
            ))}
          </ol>
          {pages?.hasOlder ? (
            <Button type="button" size="sm" variant="ghost" className="mt-1" pending={loading} onClick={handleLoadOlder}>Load older steps</Button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

export function ActivitySections({ chatId, queuedMessages, backgroundTasks, subagentRuns, loadRunEntries, omitEmpty = false }: ActivityPanelProps & { readonly omitEmpty?: boolean }) {
  const runs = useMemo(() => Object.values(subagentRuns).sort((left, right) => right.startedAt - left.startedAt), [subagentRuns])
  const headingId = useId()
  return (
    <>
      {omitEmpty && queuedMessages.length === 0 ? null : <section aria-labelledby={`${headingId}-queue`}>
        <PanelHeading id={`${headingId}-queue`}>Queue</PanelHeading>
        {queuedMessages.length === 0 ? <p className={INSPECTOR_EMPTY}>Nothing queued.</p> : (
          <>
            <p className={cn("mb-1 px-2.5", INSPECTOR_META)}>{queuedMessages.length} queued</p>
            <ol>
              {queuedMessages.map((message) => (
                <li key={message.id} className={cn("flex min-w-0 items-center gap-[9px] px-2.5 py-2 text-sm text-foreground", INSPECTOR_ROW)}>
                  <ListOrdered aria-hidden strokeWidth={INSPECTOR_ICON_STROKE} className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 truncate">{firstLine(message.content) || "Attachment only"}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>}
      {omitEmpty && backgroundTasks.length === 0 ? null : <section aria-labelledby={`${headingId}-tasks`}>
        <PanelHeading id={`${headingId}-tasks`}>Background tasks</PanelHeading>
        {backgroundTasks.length === 0 ? <p className={INSPECTOR_EMPTY}>No background tasks running.</p> : <BackgroundTasksSection chatId={chatId} tasks={backgroundTasks} />}
      </section>}
      {omitEmpty && runs.length === 0 ? null : <section aria-labelledby={`${headingId}-runs`}>
        <PanelHeading id={`${headingId}-runs`}>Subagent runs</PanelHeading>
        {runs.length === 0 ? <p className={INSPECTOR_EMPTY}>No subagent runs in this session.</p> : (
          <ul className="space-y-0.5">
            {runs.map((run) => <RunSteps key={run.runId} chatId={chatId} run={run} loadRunEntries={loadRunEntries} />)}
          </ul>
        )}
      </section>}
    </>
  )
}

export function ActivityPanel(props: ActivityPanelProps) {
  return (
    <PanelScroll>
      <ActivitySections {...props} />
    </PanelScroll>
  )
}

const ARTIFACT_ICONS: Record<InspectorArtifactKind, typeof Image> = {
  attachment: Image,
  diagram: Network,
  view: LayoutDashboard,
  file: FileCode2,
  code: Code2,
}

const ARTIFACT_KIND_LABELS: Record<InspectorArtifactKind, string> = {
  attachment: "Attachment",
  diagram: "Diagram",
  view: "Generated view",
  file: "Written file",
  code: "Code",
}

export function ArtifactRow({ viewer, artifact }: { viewer: TranscriptViewer; artifact: InspectorArtifact }) {
  const sourceKey = `${viewer.chatId}\n${artifact.id}`
  const outcome = useTranscriptJumpStore((store) => store.outcomes[sourceKey] ?? null)
  const requestJump = useTranscriptJumpStore((store) => store.requestJump)
  const onReview = useInspectorReview()
  const review = useMemo(() => reviewOfArtifact(artifact), [artifact])
  const Icon = ARTIFACT_ICONS[artifact.kind]
  const handleJump = () => requestJump(viewer, artifact.messageId, sourceKey)
  return (
    <li data-artifact-id={artifact.id} className={cn("flex items-start gap-[9px] px-2.5 py-2", INSPECTOR_ROW)}>
      <Icon aria-hidden strokeWidth={INSPECTOR_ICON_STROKE} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        {review === null || onReview === null ? (
          <p data-artifact-label className="truncate text-sm text-foreground">{artifact.label}</p>
        ) : (
          <button
            type="button"
            data-artifact-label
            aria-label={`Review ${artifact.label}`}
            onClick={() => onReview(review)}
            className="block max-w-full cursor-pointer truncate rounded-[4px] text-left text-sm text-foreground underline decoration-chevron underline-offset-[3px] hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-brand"
          >
            {artifact.label}
          </button>
        )}
        <p className={cn("mt-[3px] truncate", INSPECTOR_META)}>{ARTIFACT_KIND_LABELS[artifact.kind]}</p>
        {outcome === "not-loaded" ? (
          <p role="status" className={cn("mt-1", INSPECTOR_META)}>Not in the loaded transcript. Load older messages in the session to reach it.</p>
        ) : null}
      </div>
      <Button type="button" size="sm" variant="ghost" className="shrink-0" pending={outcome === "looking"} onClick={handleJump}>Jump to source</Button>
    </li>
  )
}

export function ArtifactsPanel({ viewer, localPath, messages }: { viewer: TranscriptViewer; localPath: string | null; messages: readonly HydratedTranscriptMessage[] }) {
  const artifacts = useMemo(() => indexArtifacts(messages, localPath), [localPath, messages])
  return (
    <PanelScroll>
      {artifacts.length === 0 ? <p className={INSPECTOR_EMPTY}>No rendered output in the loaded transcript yet.</p> : (
        <ul className="space-y-0.5" aria-label="Rendered output">
          {artifacts.map((artifact) => <ArtifactRow key={artifact.id} viewer={viewer} artifact={artifact} />)}
        </ul>
      )}
    </PanelScroll>
  )
}

export interface SessionContextProps {
  runtime: Pick<ChatRuntime, "localPath" | "provider" | "planMode" | "policyOverride">
  entries: readonly TranscriptEntry[]
  resolvedBindings: readonly ResolvedProjectBinding[]
}

function ContextRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className={INSPECTOR_META}>{label}</dt>
      <dd className="mt-[3px] break-words text-sm text-foreground">{children}</dd>
    </div>
  )
}

export function SessionContext({ runtime, entries, resolvedBindings }: SessionContextProps) {
  const usage = useMemo(() => deriveLatestContextWindowSnapshot(entries), [entries])
  const memoryFiles = useMemo(() => [...new Set(entries.flatMap((entry) => entry.kind === "memory_loaded" ? [entry.path] : []))], [entries])
  return (
    <dl className="space-y-[14px] px-2.5">
      <ContextRow label="Working folder"><span className="wrap-anywhere rounded-[6px] bg-code-bg px-1.5 py-0.5 font-mono text-xs">{runtime.localPath}</span></ContextRow>
      <ContextRow label="Agent">{runtime.provider === null ? "Not started yet" : getProviderCatalog(runtime.provider).label}</ContextRow>
      <ContextRow label="Mode">{runtime.planMode ? "Plan mode on" : "Plan mode off"}</ContextRow>
      <ContextRow label="Permissions">{runtime.policyOverride === null ? "Project default" : "Changed for this session"}</ContextRow>
      <ContextRow label="Context window">
        {usage === null ? "No context usage reported yet." : (
          <>
            {formatContextWindowTokens(usage.usedTokens)}
            {usage.limitTokens === null ? " tokens used" : ` of ${formatContextWindowTokens(usage.limitTokens)} tokens`}
            {usage.usedPercentage === null ? null : <span className="text-muted-foreground"> ({Math.round(usage.usedPercentage)}%)</span>}
          </>
        )}
      </ContextRow>
      {memoryFiles.length === 0 ? null : (
        <ContextRow label="Memory files">
          <ul className="space-y-0.5">
            {memoryFiles.map((path) => (
              <li key={path} className="flex min-w-0 items-center gap-1.5">
                <FileText aria-hidden strokeWidth={INSPECTOR_ICON_STROKE} className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 wrap-anywhere font-mono text-xs">{path}</span>
              </li>
            ))}
          </ul>
        </ContextRow>
      )}
      {resolvedBindings.length === 0 ? null : (
        <ContextRow label="Projects">
          <ul className="space-y-0.5">
            {resolvedBindings.map((binding) => (
              <li key={binding.projectId} className="break-words">{binding.projectTitle} · {binding.role}{binding.projectStatus === "missing" ? " · missing" : ""}</li>
            ))}
          </ul>
        </ContextRow>
      )}
    </dl>
  )
}

interface TerminalPanelProps {
  terminals: ReadonlyArray<{ id: string; title: string }>
  onShow: (terminalId: string) => void
  onNew: () => void
}

export function TerminalPanel({ terminals, onShow, onNew }: TerminalPanelProps) {
  return (
    <PanelScroll>
      {terminals.length === 0 ? <p className={INSPECTOR_EMPTY}>No terminals for this project yet.</p> : (
        <ul className="space-y-0.5">
          {terminals.map((terminal) => (
            <li key={terminal.id} className={cn("flex items-center gap-[9px] px-2.5 py-1.5", INSPECTOR_ROW)}>
              <SquareTerminal aria-hidden strokeWidth={INSPECTOR_ICON_STROKE} className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{terminal.title}</span>
              <Button type="button" size="sm" variant="ghost" className="shrink-0" aria-label={`Show ${terminal.title}`} onClick={() => onShow(terminal.id)}>Show</Button>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" variant="outline" className="ml-2.5" onClick={onNew}>
        <WorkspaceIcon name="plus" className="size-4" />New terminal
      </Button>
    </PanelScroll>
  )
}
