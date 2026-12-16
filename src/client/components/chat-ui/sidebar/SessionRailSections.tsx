import { Archive, ChevronDown, ChevronUp } from "lucide-react"
import { useMemo, type ReactNode } from "react"
import type { SidebarChatRow, SidebarData } from "../../../../shared/types"
import { railSessionLists, sessionIndexOf, type RailSessionLists, type SessionEntry } from "../../../lib/sessionIndex"
import { useKannaSidebarStore, type RailView } from "../../../stores/kannaSidebarStore"
import { useQuickSwitcherStore } from "../../../stores/quickSwitcherStore"

const RAIL_RECENT_LIMIT = 12
const RAIL_VIEWS: readonly { view: RailView; label: string }[] = [
  { view: "sessions", label: "Sessions" },
  { view: "projects", label: "By project" },
]

export function useSessionRail(data: SidebarData): { lists: RailSessionLists; archivedCount: number } {
  const showAll = useKannaSidebarStore((state) => state.railShowAll)
  const index = sessionIndexOf(data)
  const lists = useMemo(
    () => railSessionLists(index, showAll ? Number.POSITIVE_INFINITY : RAIL_RECENT_LIMIT),
    [index, showAll],
  )
  return { lists, archivedCount: index.archived.length }
}

export function RailViewToggle() {
  const railView = useKannaSidebarStore((state) => state.railView)
  const setRailView = useKannaSidebarStore((state) => state.setRailView)
  return (
    <div className="flex shrink-0 items-center gap-1 border-t border-border/60 px-2 pb-1 pt-1.5" role="group" aria-label="Sidebar view">
      {RAIL_VIEWS.map(({ view, label }) => (
        <button
          key={view}
          type="button"
          aria-pressed={railView === view}
          onClick={() => setRailView(view)}
          className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground aria-pressed:bg-muted aria-pressed:text-foreground transition-colors duration-150 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {label}
        </button>
      ))}
    </div>
  )
}

interface SessionRailSectionsProps {
  lists: RailSessionLists
  archivedCount: number
  onClose: () => void
  renderChatRow: (chat: SidebarChatRow, ownerLabel?: string) => ReactNode
}

function RailHeading({ children }: { children: ReactNode }) {
  return <h2 className="px-2.5 pb-1 pt-3 text-xs font-medium text-muted-foreground">{children}</h2>
}

function rows(entries: readonly SessionEntry[], renderChatRow: SessionRailSectionsProps["renderChatRow"]) {
  return entries.map((entry) => renderChatRow(entry.row, entry.owner.label))
}

export function SessionRailSections({ lists, archivedCount, onClose, renderChatRow }: SessionRailSectionsProps) {
  const showAll = useKannaSidebarStore((state) => state.railShowAll)
  const onToggleShowAll = useKannaSidebarStore((state) => state.toggleRailShowAll)
  const openArchived = useQuickSwitcherStore((state) => state.openArchived)
  const onOpenArchived = () => {
    onClose()
    openArchived()
  }
  const hasAny = lists.pinned.length > 0 || lists.recent.length > 0
  return (
    <div className="flex flex-col">
      {lists.pinned.length > 0 ? (
        <section aria-label="Pinned sessions">
          <RailHeading>Pinned</RailHeading>
          {rows(lists.pinned, renderChatRow)}
        </section>
      ) : null}
      <section aria-label={showAll ? "All sessions" : "Recent sessions"}>
        <RailHeading>{showAll ? "All sessions" : "Recent"}</RailHeading>
        {rows(lists.recent, renderChatRow)}
        {!hasAny ? <p className="px-2.5 py-2 text-sm text-muted-foreground">No sessions yet. Start one from Home or Projects.</p> : null}
      </section>
      <div className="mt-1 flex flex-col">
        {lists.hiddenCount > 0 || showAll ? (
          <button
            type="button"
            aria-expanded={showAll}
            onClick={onToggleShowAll}
            className="flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1 text-left text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
          >
            {showAll ? <ChevronUp aria-hidden className="size-3.5 shrink-0" /> : <ChevronDown aria-hidden className="size-3.5 shrink-0" />}
            <span className="min-w-0 flex-1 truncate">{showAll ? "Show recent only" : "All sessions"}</span>
            {!showAll ? <span className="shrink-0 tabular-nums">{lists.hiddenCount} more</span> : null}
          </button>
        ) : null}
        {archivedCount > 0 ? (
          <button
            type="button"
            onClick={onOpenArchived}
            className="flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1 text-left text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
          >
            <Archive aria-hidden className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">Archived</span>
            <span className="shrink-0 tabular-nums">{archivedCount}</span>
          </button>
        ) : null}
      </div>
    </div>
  )
}
