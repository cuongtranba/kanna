import { useMemo } from "react"
import { BellOff, ShieldAlert, TriangleAlert } from "lucide-react"
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTitleRow, DialogTrigger } from "#client/components/ui/dialog.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { ProjectBadge } from "#client/components/workspace/ProjectBadge.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { formatAgoLabel } from "#client/lib/formatters.ts"
import {
  countSessionsByFilter,
  sessionFilterLabel,
  sessionsInFilter,
  sessionsInOrder,
  SESSION_FILTERS,
  type SessionEntry,
  type SessionFilter,
} from "#client/lib/sessionIndex.ts"
import { cn } from "#client/lib/utils.ts"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { getProviderCatalog } from "#shared/provider-model-types.ts"
import { DEFAULT_SCOPE_VIEW, useSessionScopeStore, type ScopeView, type SessionDensity } from "#client/stores/sessionScopeStore.ts"
import { ChatSessionStatus } from "#client/app/project/SessionStatus.tsx"

const NO_MUTED: ReadonlySet<string> = new Set()

const ROW_PADDING: Readonly<Record<SessionDensity, string>> = {
  comfortable: "py-4",
  compact: "py-[7px]",
}

const PLAIN_BUTTON = "flex items-center gap-[9px] rounded-[9px] px-2.5 py-2 text-left text-sm leading-[1.45] text-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"

function SessionDisplayOptions({ scope, view, inFilterRow }: { scope: string; view: ScopeView; inFilterRow: boolean }) {
  const setOrder = useSessionScopeStore((state) => state.setOrder)
  const setDensity = useSessionScopeStore((state) => state.setDensity)
  const nextOrder = view.order === "newest" ? "oldest" : "newest"
  const nextDensity = view.density === "comfortable" ? "compact" : "comfortable"
  return (
    <Dialog>
      <HoverHint label="Display options">
        <DialogTrigger asChild>
          <button type="button" className={cn(TOUCH_HIT_AREA, PLAIN_BUTTON, "ml-auto shrink-0 data-[state=open]:bg-hover", inFilterRow && "py-1.5")}>
            <WorkspaceIcon name="sort" />
            <span className="sr-only">Display options</span>
          </button>
        </DialogTrigger>
      </HoverHint>
      <DialogContent backdropBlur="dim-layer" aria-describedby={undefined} focusCloseOnOpen className="gap-0">
        <DialogTitleRow>
          <DialogTitle>Display options</DialogTitle>
        </DialogTitleRow>
        <div className="flex flex-col">
          <DialogClose asChild>
            <button type="button" data-session-order-toggle={nextOrder} onClick={() => setOrder(scope, nextOrder)} className={cn(PLAIN_BUTTON, "w-full")}>
              <WorkspaceIcon name="sort" />
              <span className="min-w-0 break-words">{nextOrder === "oldest" ? "Show oldest first" : "Show newest first"}</span>
            </button>
          </DialogClose>
          <DialogClose asChild>
            <button type="button" data-session-density-toggle={nextDensity} onClick={() => setDensity(scope, nextDensity)} className={cn(PLAIN_BUTTON, "w-full")}>
              <WorkspaceIcon name="layers" />
              <span className="min-w-0 break-words">{nextDensity === "compact" ? "Compact rows" : "Comfortable rows"}</span>
            </button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function emptyFilterCopy(filter: SessionFilter): string {
  switch (filter) {
    case "all": return "No sessions here yet."
    case "needs_you": return "Nothing needs you right now."
    case "running": return "Nothing is running."
    case "failed": return "No failed sessions."
    case "idle": return "No idle sessions."
  }
}

export interface SessionFiltersProps {
  scope: string
  sessions: readonly SessionEntry[]
  title?: string
  headingId?: string
}

export function SessionFilters({ scope, sessions, title, headingId }: SessionFiltersProps) {
  const view = useSessionScopeStore((state) => state.views[scope] ?? DEFAULT_SCOPE_VIEW)
  const setFilter = useSessionScopeStore((state) => state.setFilter)
  const counts = useMemo(() => countSessionsByFilter(sessions), [sessions])
  const options = <SessionDisplayOptions scope={scope} view={view} inFilterRow={!title} />

  return (
    <div className="flex min-w-0 flex-col leading-[1.45]">
      {title ? (
        <div className="mb-[14px] mt-[43px] flex min-w-0 items-center gap-[9px] max-roomy:mt-[30px]">
          <h2 id={headingId} className="min-w-0 truncate text-21 font-semibold tracking-[-0.65px] text-foreground">{title}</h2>
          {options}
        </div>
      ) : null}
      <div className="flex min-w-0 items-center gap-[3px] border-b border-border pb-[13px]">
        <div role="group" aria-label="Filter sessions" data-session-filters className="flex min-w-0 flex-wrap gap-[3px]">
          {SESSION_FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view.filter === option}
              onClick={() => setFilter(scope, option)}
              className="group flex items-center gap-[7px] rounded-[8px] px-3 py-1.5 text-sm leading-[1.45] text-row-meta transition-colors hover:bg-hover hover:text-muted-foreground aria-pressed:bg-chip aria-pressed:font-[550] aria-pressed:text-tab-text-active aria-pressed:hover:bg-chip focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none max-roomy:whitespace-nowrap max-roomy:p-1.5 max-roomy:text-13 max-roomy:leading-[1.45]"
            >
              {sessionFilterLabel(option)}
              <small className="text-xs leading-[1.45] text-row-meta group-hover:text-muted-foreground group-aria-pressed:text-muted-foreground max-roomy:hidden">{counts[option]}</small>
            </button>
          ))}
        </div>
        {title ? null : options}
      </div>
    </div>
  )
}

export interface SessionRowsProps {
  scope: string
  sessions: readonly SessionEntry[]
  nowMs: number
  labelledBy?: string
  mutedChatIds?: ReadonlySet<string>
  onOpenChat: (chatId: string) => void
}

export function SessionRows({ scope, sessions, nowMs, labelledBy, mutedChatIds = NO_MUTED, onOpenChat }: SessionRowsProps) {
  const view = useSessionScopeStore((state) => state.views[scope] ?? DEFAULT_SCOPE_VIEW)
  const showMore = useSessionScopeStore((state) => state.showMore)
  const filtered = useMemo(() => sessionsInOrder(sessionsInFilter(sessions, view.filter), view.order), [sessions, view.filter, view.order])
  const visible = filtered.slice(0, view.visibleLimit)

  return (
    <section aria-labelledby={labelledBy} className="flex min-w-0 flex-col leading-[1.45]">
      {visible.length === 0 ? (
        <p className="my-3.5 text-sm leading-[1.65] text-row-meta">{emptyFilterCopy(view.filter)}</p>
      ) : (
        <ul className="flex flex-col" data-session-order={view.order} data-session-density={view.density}>
          {visible.map((entry) => (
            <li key={entry.chatId}>
              <SessionListRow entry={entry} nowMs={nowMs} muted={mutedChatIds.has(entry.chatId)} density={view.density} onOpen={onOpenChat} />
            </li>
          ))}
        </ul>
      )}
      {filtered.length > visible.length ? (
        <div className="pt-3">
          <button type="button" className={PLAIN_BUTTON} onClick={() => showMore(scope)}>
            Show more <span className="tabular-nums text-muted-foreground">({filtered.length - visible.length})</span>
          </button>
        </div>
      ) : null}
    </section>
  )
}

function providerLabel(entry: SessionEntry): string | null {
  return entry.provider ? getProviderCatalog(entry.provider).label : null
}

export function SessionListRow({ entry, nowMs, muted, density = "comfortable", onOpen }: { entry: SessionEntry; nowMs: number; muted: boolean; density?: SessionDensity; onOpen: (chatId: string) => void }) {
  const age = formatAgoLabel(entry.activityAt, nowMs)
  const provider = providerLabel(entry)
  return (
    <button
      type="button"
      data-session-row={entry.chatId}
      onClick={() => onOpen(entry.chatId)}
      className={cn("flex w-full min-w-0 items-center gap-3.5 rounded-none border-b border-border px-[5px] text-left text-sm leading-[1.45] text-foreground transition-colors hover:bg-row-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand motion-reduce:transition-none max-roomy:gap-[9px]", ROW_PADDING[density])}
    >
      <ProjectBadge projectId={entry.owner.projectId} className="max-roomy:size-[31px]" />
      <span className="block min-w-0">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate max-roomy:whitespace-normal"><strong className={cn("text-15 leading-[1.45] max-roomy:line-clamp-2 max-roomy:text-sm max-roomy:[overflow-wrap:anywhere]", entry.unread ? "font-semibold" : "font-medium")}>{entry.title}</strong></span>
          {entry.pinnedAt !== null ? <><WorkspaceIcon name="pin" className="size-3.5 shrink-0 text-muted-foreground" /><span className="sr-only">Pinned</span></> : null}
          {entry.row.hasPolicyOverride ? <ShieldAlert aria-label="Permission override active" className="size-3.5 shrink-0 text-warning-text" /> : null}
          {entry.duplicateTag ? <span className="shrink-0 font-mono text-xs text-muted-foreground">{entry.duplicateTag}</span> : null}
          {entry.unread ? <span className="sr-only">Unread</span> : null}
        </span>
        <small className="mt-[3px] block truncate text-13 text-row-meta max-roomy:line-clamp-2 max-roomy:whitespace-normal max-roomy:[overflow-wrap:anywhere]">
          {provider ? `${entry.owner.label} \u00a0·\u00a0 ${provider}` : entry.owner.label}
        </small>
      </span>
      <span aria-hidden className="ml-auto" />
      {muted ? <BellOff aria-label="Silenced" className="size-3.5 shrink-0 text-muted-foreground" /> : null}
      {entry.row.hasProblem ? <TriangleAlert aria-label="Has a problem" className="size-3.5 shrink-0 text-warning-text" /> : null}
      <ChatSessionStatus chatId={entry.chatId} status={entry.status} />
      <span className="w-[65px] shrink-0 text-right text-13 text-row-meta max-roomy:hidden">{age}</span>
    </button>
  )
}
