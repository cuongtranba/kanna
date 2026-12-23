import { Archive, Trash2 } from "lucide-react"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { cn } from "#client/lib/utils.ts"
import { RAIL_CHIP_CLASS } from "#client/app/rail/railButton.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { BULK_ARCHIVE_CHATS_KEY, BULK_DELETE_CHATS_KEY } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"

const BULK_ACTION_CLASS = cn(RAIL_CHIP_CLASS, "shrink-0 text-rail-text disabled:pointer-events-none disabled:opacity-40")

interface Props {
  selectedCount: number
  visibleChatCount: number
  onSelectAll: () => void
  onArchive: () => Promise<void>
  onDelete: () => Promise<void>
}

export function SidebarBulkActionBar({ selectedCount, visibleChatCount, onSelectAll, onArchive, onDelete }: Props) {
  const deleting = usePendingAction(BULK_DELETE_CHATS_KEY)
  const archiving = usePendingAction(BULK_ARCHIVE_CHATS_KEY)
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-t border-border pt-1.5">
      <button
        type="button"
        onClick={onSelectAll}
        className={cn(RAIL_CHIP_CLASS, "shrink-0")}
      >
        {selectedCount === visibleChatCount ? "Deselect all" : "Select all"}
      </button>
      <div className="flex min-w-0 items-center gap-[3px]">
        {selectedCount > 0 && (
          <span className="shrink-0 px-1 text-13 tabular-nums text-muted-foreground">{selectedCount} selected</span>
        )}
        <button
          type="button"
          onClick={() => runPendingAction(BULK_ARCHIVE_CHATS_KEY, onArchive)}
          disabled={selectedCount === 0 || deleting || archiving}
          aria-busy={archiving || undefined}
          className={BULK_ACTION_CLASS}
        >
          {archiving ? <Spinner /> : <Archive aria-hidden strokeWidth={1.7} className="size-4" />}
          Archive
        </button>
        <button
          type="button"
          onClick={() => runPendingAction(BULK_DELETE_CHATS_KEY, onDelete)}
          disabled={selectedCount === 0 || deleting || archiving}
          aria-busy={deleting || undefined}
          className={cn(BULK_ACTION_CLASS, "text-destructive-text hover:text-destructive-text")}
        >
          {deleting ? <Spinner /> : <Trash2 aria-hidden strokeWidth={1.7} className="size-4" />}
          Delete
        </button>
      </div>
    </div>
  )
}
