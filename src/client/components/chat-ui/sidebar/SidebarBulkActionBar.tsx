import { Archive, Trash2 } from "lucide-react"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { BULK_ARCHIVE_CHATS_KEY, BULK_DELETE_CHATS_KEY } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"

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
    <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-t border-border/50 shrink-0">
      <button
        type="button"
        onClick={onSelectAll}
        className="text-xs text-muted-foreground hover:text-foreground transition-colors duration-150"
      >
        {selectedCount === visibleChatCount ? "Deselect all" : "Select all"}
      </button>
      <div className="flex items-center gap-1.5">
        {selectedCount > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">{selectedCount} selected</span>
        )}
        <button
          type="button"
          onClick={() => runPendingAction(BULK_ARCHIVE_CHATS_KEY, onArchive)}
          disabled={selectedCount === 0 || deleting || archiving}
          aria-busy={archiving || undefined}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-transparent px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted/60 disabled:pointer-events-none disabled:opacity-40 transition-colors duration-150"
        >
          {archiving ? <Spinner /> : <Archive className="size-3.5" aria-hidden />}
          Archive
        </button>
        <button
          type="button"
          onClick={() => runPendingAction(BULK_DELETE_CHATS_KEY, onDelete)}
          disabled={selectedCount === 0 || deleting || archiving}
          aria-busy={deleting || undefined}
          className="inline-flex items-center gap-1.5 rounded-md border border-destructive/50 bg-transparent px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:pointer-events-none disabled:opacity-40 transition-colors duration-150"
        >
          {deleting ? <Spinner /> : <Trash2 className="size-3.5" aria-hidden />}
          Delete
        </button>
      </div>
    </div>
  )
}
