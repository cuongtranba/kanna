import { Archive, ChevronDown, ChevronUp } from "lucide-react"
import { useMemo, type ReactNode } from "react"
import type { SidebarChatRow, SidebarData } from "#shared/types.ts"
import { railSessionLists, sessionIndexOf, type RailSessionLists, type SessionEntry } from "#client/lib/sessionIndex.ts"
import { useKannaSidebarStore } from "#client/stores/kannaSidebarStore.ts"
import { useQuickSwitcherStore } from "#client/stores/quickSwitcherStore.ts"
import { RAIL_CHIP_CLASS, RAIL_HEADING_CLASS } from "#client/app/rail/railButton.ts"
import { cn } from "#client/lib/utils.ts"

const RAIL_RECENT_LIMIT = 12
const RAIL_LINK_CLASS = cn(RAIL_CHIP_CLASS, "w-full min-h-8 px-2.5 text-left")

export function useSessionRail(data: SidebarData): { lists: RailSessionLists; archivedCount: number } {
  const showAll = useKannaSidebarStore((state) => state.railShowAll)
  const index = sessionIndexOf(data)
  const lists = useMemo(
    () => railSessionLists(index, showAll ? Number.POSITIVE_INFINITY : RAIL_RECENT_LIMIT),
    [index, showAll],
  )
  return { lists, archivedCount: index.archived.length }
}

interface SessionRailSectionsProps {
  lists: RailSessionLists
  archivedCount: number
  onClose: () => void
  renderChatRow: (chat: SidebarChatRow, ownerLabel?: string, ownerVisible?: boolean) => ReactNode
}

function RailHeading({ children }: { children: ReactNode }) {
  return <h2 className={cn(RAIL_HEADING_CLASS, "text-row-meta")}>{children}</h2>
}

function titleKey(entry: SessionEntry): string {
  return entry.row.title.trim().toLocaleLowerCase()
}

function sharedTitles(lists: RailSessionLists): ReadonlySet<string> {
  const seen = new Set<string>()
  const shared = new Set<string>()
  for (const entry of [...lists.pinned, ...lists.recent]) {
    const key = titleKey(entry)
    if (seen.has(key)) shared.add(key)
    seen.add(key)
  }
  return shared
}

function rows(entries: readonly SessionEntry[], shared: ReadonlySet<string>, renderChatRow: SessionRailSectionsProps["renderChatRow"]) {
  return entries.map((entry) => renderChatRow(entry.row, entry.owner.label, shared.has(titleKey(entry))))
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
  const shared = useMemo(() => sharedTitles(lists), [lists])
  return (
    <div className="flex flex-col">
      {lists.pinned.length > 0 ? (
        <section aria-label="Pinned sessions">
          <RailHeading>Pinned</RailHeading>
          {rows(lists.pinned, shared, renderChatRow)}
        </section>
      ) : null}
      <section aria-label={showAll ? "All sessions" : "Recent sessions"}>
        <RailHeading>{showAll ? "All sessions" : "Recent"}</RailHeading>
        {rows(lists.recent, shared, renderChatRow)}
        {!hasAny ? <p className="px-2.5 py-2 text-13 text-muted-foreground">No sessions yet. Start one from Home or Projects.</p> : null}
      </section>
      <div className="mt-1.5 flex flex-col">
        {lists.hiddenCount > 0 || showAll ? (
          <button type="button" aria-expanded={showAll} onClick={onToggleShowAll} className={RAIL_LINK_CLASS}>
            {showAll ? <ChevronUp aria-hidden strokeWidth={1.7} className="size-4 shrink-0" /> : <ChevronDown aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />}
            <span className="min-w-0 flex-1 truncate">{showAll ? "Show recent only" : "All sessions"}</span>
            {!showAll ? <span className="shrink-0 tabular-nums">{lists.hiddenCount} more</span> : null}
          </button>
        ) : null}
        {archivedCount > 0 ? (
          <button type="button" onClick={onOpenArchived} className={RAIL_LINK_CLASS}>
            <Archive aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">Archived</span>
            <span className="shrink-0 tabular-nums">{archivedCount}</span>
          </button>
        ) : null}
      </div>
    </div>
  )
}
