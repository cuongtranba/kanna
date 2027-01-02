import { useCallback, useMemo } from "react"
import type { InboxFilter } from "#shared/inbox/types.ts"
import { SearchableSelect, type SearchableOption } from "#client/components/ui/searchable-select.tsx"
import { INBOX_SOURCE_FILTERS } from "#client/lib/inboxPresentation.ts"
import type { InboundTargets } from "#client/lib/webhookTargets.ts"
import { cn } from "#client/lib/utils.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"

interface Props {
  filter: InboxFilter
  targets: InboundTargets
}

const ALL = "all"

function FilterChip({ label, active, onToggle }: { label: string; active: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        "rounded-md border px-2.5 py-1 text-xs transition-colors duration-[var(--motion-quick)] motion-reduce:transition-none",
        active ? "border-border bg-muted font-medium text-foreground" : "border-border/0 text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  )
}

export function InboxFilterBar({ filter, targets }: Props) {
  const toggleAttentionOnly = useInboxStore((state) => state.toggleAttentionOnly)
  const toggleSentByAgent = useInboxStore((state) => state.toggleSentByAgent)
  const toggleSourceKind = useInboxStore((state) => state.toggleSourceKind)
  const setProjectFilter = useInboxStore((state) => state.setProjectFilter)
  const setChatFilter = useInboxStore((state) => state.setChatFilter)

  const handleProject = useCallback(
    (value: string) => setProjectFilter(value === ALL ? null : value),
    [setProjectFilter],
  )
  const handleChat = useCallback(
    (value: string) => setChatFilter(value === ALL ? null : value),
    [setChatFilter],
  )

  const projectOptions = useMemo<SearchableOption[]>(
    () => [{ value: ALL, label: "All projects" }, ...targets.projects],
    [targets.projects],
  )
  const chatOptions = useMemo<SearchableOption[]>(
    () => [{ value: ALL, label: "All sessions" }, ...targets.chats],
    [targets.chats],
  )

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter activity">
      <FilterChip label="Needs attention" active={filter.attentionOnly === true} onToggle={toggleAttentionOnly} />
      <FilterChip label="Sent by agent" active={filter.sentByAgent === true} onToggle={toggleSentByAgent} />
      {INBOX_SOURCE_FILTERS.map((entry) => (
        <FilterChip
          key={entry.kind}
          label={entry.label}
          active={filter.sourceKind === entry.kind}
          onToggle={() => toggleSourceKind(entry.kind)}
        />
      ))}
      <div className="w-44">
        <SearchableSelect
          value={filter.projectId ?? ALL}
          options={projectOptions}
          placeholder="All projects"
          searchPlaceholder="Search projects"
          onValueChange={handleProject}
        />
      </div>
      <div className="w-52">
        <SearchableSelect
          value={filter.chatId ?? ALL}
          options={chatOptions}
          placeholder="All sessions"
          searchPlaceholder="Search sessions"
          onValueChange={handleChat}
        />
      </div>
    </div>
  )
}
