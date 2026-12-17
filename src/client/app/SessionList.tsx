import { useMemo } from "react"
import { ArrowDownUp, BellOff, Folder, Layers, Pin, ShieldAlert, TriangleAlert } from "lucide-react"
import { Button } from "../components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover"
import { StateMark } from "../components/ui/state-mark"
import { formatSidebarAgeLabel } from "../lib/formatters"
import {
  countSessionsByFilter,
  sessionFilterLabel,
  sessionsInFilter,
  sessionsInOrder,
  SESSION_FILTERS,
  type SessionEntry,
  type SessionFilter,
  type SessionOrder,
} from "../lib/sessionIndex"
import { statusLabel, statusTone, statusToneClass } from "../lib/statusLabel"
import { cn } from "../lib/utils"
import { getProviderCatalog } from "../../shared/provider-model-types"
import { DEFAULT_SCOPE_VIEW, useSessionScopeStore, type ScopeView, type SessionDensity } from "../stores/sessionScopeStore"

const NO_MUTED: ReadonlySet<string> = new Set()

const ORDER_CHOICES: ReadonlyArray<{ value: SessionOrder; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
]

const DENSITY_CHOICES: ReadonlyArray<{ value: SessionDensity; label: string }> = [
  { value: "comfortable", label: "Comfortable rows" },
  { value: "compact", label: "Compact rows" },
]

const ROW_PADDING: Readonly<Record<SessionDensity, string>> = {
  comfortable: "py-3",
  compact: "py-3 md:py-1.5",
}

function ChoiceGroup<T extends string>({ legend, name, value, choices, className, onChoose }: {
  legend: string
  name: string
  value: T
  choices: ReadonlyArray<{ value: T; label: string }>
  className?: string
  onChoose: (value: T) => void
}) {
  return (
    <fieldset className={cn("flex flex-col", className)}>
      <legend className="mb-1 text-xs font-medium text-muted-foreground">{legend}</legend>
      {choices.map((choice) => (
        <label key={choice.value} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-foreground hover:bg-muted/50">
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={value === choice.value}
            onChange={() => onChoose(choice.value)}
            className="size-4 shrink-0 accent-foreground"
          />
          <span className="min-w-0 break-words">{choice.label}</span>
        </label>
      ))}
    </fieldset>
  )
}

function SessionDisplayOptions({ scope, view }: { scope: string; view: ScopeView }) {
  const setOrder = useSessionScopeStore((state) => state.setOrder)
  const setDensity = useSessionScopeStore((state) => state.setDensity)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="ml-auto shrink-0 gap-1.5 text-muted-foreground">
          <ArrowDownUp aria-hidden className="size-4" />Display options
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Display options" className="w-60 p-2">
        <ChoiceGroup legend="Order" name={`${scope}-order`} value={view.order} choices={ORDER_CHOICES} onChoose={(order) => setOrder(scope, order)} />
        <ChoiceGroup legend="Rows on wide screens" name={`${scope}-density`} value={view.density} choices={DENSITY_CHOICES} className="mt-2 hidden md:flex" onChoose={(density) => setDensity(scope, density)} />
      </PopoverContent>
    </Popover>
  )
}

function emptyFilterCopy(filter: SessionFilter): string {
  switch (filter) {
    case "all": return "No sessions yet."
    case "needs_you": return "Nothing needs you right now."
    case "running": return "Nothing is running."
    case "failed": return "No failed sessions."
    case "idle": return "No idle sessions."
  }
}

export interface SessionListProps {
  scope: string
  sessions: readonly SessionEntry[]
  nowMs: number
  mutedChatIds?: ReadonlySet<string>
  onOpenChat: (chatId: string) => void
}

export function SessionList({ scope, sessions, nowMs, mutedChatIds = NO_MUTED, onOpenChat }: SessionListProps) {
  const view = useSessionScopeStore((state) => state.views[scope] ?? DEFAULT_SCOPE_VIEW)
  const setFilter = useSessionScopeStore((state) => state.setFilter)
  const showMore = useSessionScopeStore((state) => state.showMore)
  const counts = useMemo(() => countSessionsByFilter(sessions), [sessions])
  const filtered = useMemo(() => sessionsInOrder(sessionsInFilter(sessions, view.filter), view.order), [sessions, view.filter, view.order])
  const visible = filtered.slice(0, view.visibleLimit)

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-border pb-3">
      <div role="group" aria-label="Filter sessions" data-session-filters className="flex flex-wrap gap-1">
        {SESSION_FILTERS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={view.filter === option}
            onClick={() => setFilter(scope, option)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted/50 hover:text-foreground aria-pressed:bg-muted aria-pressed:font-medium aria-pressed:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {sessionFilterLabel(option)}
            <span className="text-xs tabular-nums">{counts[option]}</span>
          </button>
        ))}
      </div>
      <SessionDisplayOptions scope={scope} view={view} />
      </div>
      {visible.length === 0 ? (
        <p className="py-8 text-sm text-muted-foreground">{emptyFilterCopy(view.filter)}</p>
      ) : (
        <ul className="divide-y divide-border" data-session-order={view.order} data-session-density={view.density}>
          {visible.map((entry) => (
            <li key={entry.chatId}>
              <SessionListRow entry={entry} nowMs={nowMs} muted={mutedChatIds.has(entry.chatId)} density={view.density} onOpen={onOpenChat} />
            </li>
          ))}
        </ul>
      )}
      {filtered.length > visible.length ? (
        <div className="pt-3">
          <Button variant="ghost" onClick={() => showMore(scope)}>
            Show more <span className="tabular-nums">({filtered.length - visible.length})</span>
          </Button>
        </div>
      ) : null}
    </div>
  )
}

function providerLabel(entry: SessionEntry): string | null {
  return entry.provider ? getProviderCatalog(entry.provider).label : null
}

export function SessionListRow({ entry, nowMs, muted, density = "comfortable", onOpen }: { entry: SessionEntry; nowMs: number; muted: boolean; density?: SessionDensity; onOpen: (chatId: string) => void }) {
  const tone = statusTone(entry.status)
  const age = formatSidebarAgeLabel(entry.activityAt, nowMs)
  const provider = providerLabel(entry)
  const OwnerIcon = entry.owner.kind === "stack" ? Layers : Folder
  return (
    <button
      type="button"
      data-session-row={entry.chatId}
      onClick={() => onOpen(entry.chatId)}
      className={cn("flex w-full min-w-0 items-center gap-3 px-1 text-left transition-colors duration-[var(--motion-quick)] hover:bg-muted/40 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring", ROW_PADDING[density])}
    >
      <StateMark tone={tone} className={cn("shrink-0", statusToneClass(tone))} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          {entry.pinnedAt !== null ? <Pin aria-label="Pinned" className="size-3 shrink-0 text-muted-foreground" /> : null}
          {entry.row.hasPolicyOverride ? <ShieldAlert aria-label="Permission override active" className="size-3 shrink-0 text-warning-text" /> : null}
          <span className={cn("truncate text-15", entry.unread ? "font-semibold text-foreground" : "font-medium text-foreground")}>{entry.title}</span>
          {entry.duplicateTag ? <span className="shrink-0 font-mono text-xs text-muted-foreground">{entry.duplicateTag}</span> : null}
          {entry.unread ? <span className="sr-only">Unread</span> : null}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <OwnerIcon aria-hidden className="size-3 shrink-0" />
          <span className="truncate">{entry.owner.label}</span>
          {provider ? <><span aria-hidden className="shrink-0">·</span><span className="shrink-0">{provider}</span></> : null}
          {age ? <><span aria-hidden className="shrink-0">·</span><span className="shrink-0 tabular-nums">{age}</span></> : null}
        </span>
      </span>
      {muted ? <BellOff aria-label="Silenced" className="size-3.5 shrink-0 text-muted-foreground" /> : null}
      {entry.row.hasProblem ? <TriangleAlert aria-label="Has a problem" className="size-3.5 shrink-0 text-warning-text" /> : null}
      <span className={cn("shrink-0 text-xs font-medium", statusToneClass(tone))}>{statusLabel(entry.status)}</span>
    </button>
  )
}
