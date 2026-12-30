import { useCallback, useMemo } from "react"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import { INBOX_QUICK_FILTERS, type InboxQuickCounts, type InboxQuickFilter } from "#client/lib/inboxFilter.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"

interface Props {
  value: InboxQuickFilter
  counts: InboxQuickCounts
}

export function InboxQuickFilters({ value, counts }: Props) {
  const options = useMemo<SegmentedOption<InboxQuickFilter>[]>(
    () =>
      INBOX_QUICK_FILTERS.map((entry) => ({
        value: entry.id,
        label: (
          <span className="whitespace-nowrap">
            {entry.label} <span className="tabular-nums text-muted-foreground">{counts[entry.id]}</span>
          </span>
        ),
      })),
    [counts],
  )
  const handleChange = useCallback((next: InboxQuickFilter) => useInboxStore.getState().setQuickFilter(next), [])
  return (
    <div role="group" aria-label="Quick filter" className="max-w-full overflow-x-auto">
      <SegmentedControl value={value} onValueChange={handleChange} options={options} size="sm" optionClassName="max-rail:px-1.5 max-roomy:px-1 max-roomy:text-13" />
    </div>
  )
}
