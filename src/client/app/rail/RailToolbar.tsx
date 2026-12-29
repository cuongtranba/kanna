import { CheckSquare, FoldVertical, UnfoldVertical } from "lucide-react"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { useKannaSidebarStore, type RailView } from "#client/stores/kannaSidebarStore.ts"
import { cn } from "#client/lib/utils.ts"
import { RAIL_CHIP_CLASS } from "#client/app/rail/railButton.ts"

const RAIL_VIEWS: readonly { view: RailView; label: string }[] = [
  { view: "sessions", label: "Sessions" },
  { view: "projects", label: "By project" },
]

export interface RailFold {
  readonly allCollapsed: boolean
  readonly onToggle: () => void
}

function RailFoldButton({ allCollapsed, onToggle }: RailFold) {
  const label = allCollapsed ? "Expand all" : "Collapse all"
  const Icon = allCollapsed ? UnfoldVertical : FoldVertical
  return (
    <HoverHint label={`${label} projects`}>
      <button type="button" onClick={onToggle} aria-label={label} className={cn(RAIL_CHIP_CLASS, "ml-auto size-7 shrink-0 justify-center px-0")}>
        <Icon aria-hidden strokeWidth={1.7} className="size-4" />
      </button>
    </HoverHint>
  )
}

export interface RailToolbarProps {
  readonly fold: RailFold | null
  readonly canSelect: boolean
  readonly isSelecting: boolean
  readonly onToggleSelecting: () => void
}

export function RailToolbar({ fold, canSelect, isSelecting, onToggleSelecting }: RailToolbarProps) {
  const railView = useKannaSidebarStore((state) => state.railView)
  const setRailView = useKannaSidebarStore((state) => state.setRailView)
  const selectLabel = isSelecting ? "Cancel" : "Select"
  return (
    <div className="flex shrink-0 items-center gap-[3px] pt-1.5">
      <div className="flex min-w-0 items-center gap-[3px]" role="group" aria-label="Sidebar view">
        {RAIL_VIEWS.map(({ view, label }) => (
          <button
            key={view}
            type="button"
            aria-pressed={railView === view}
            onClick={() => setRailView(view)}
            className={cn(RAIL_CHIP_CLASS, "min-w-0")}
          >
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>
      {fold ? <RailFoldButton allCollapsed={fold.allCollapsed} onToggle={fold.onToggle} /> : null}
      {canSelect ? (
        <HoverHint label={isSelecting ? "Cancel selection" : "Select sessions"}>
          <button
            type="button"
            onClick={onToggleSelecting}
            aria-pressed={isSelecting}
            aria-label={selectLabel}
            className={cn(RAIL_CHIP_CLASS, "size-7 shrink-0 justify-center px-0", !fold && "ml-auto")}
          >
            <CheckSquare aria-hidden strokeWidth={1.7} className="size-4" />
          </button>
        </HoverHint>
      ) : null}
    </div>
  )
}
