import type { ReactNode } from "react"
import type { StackSummary } from "#shared/types.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { Button } from "#client/components/ui/button.tsx"
import { StackCreatePanel, type StackDraft } from "#client/components/chat-ui/sidebar/StackCreatePanel.tsx"
import { removeStackKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"

export function StackEditPanels({
  stacks,
  projects,
  createPanelOpen,
  editId,
  deleteConfirmId,
  onSubmit,
  onCancel,
  onConfirmDelete,
  onCancelDelete,
}: {
  stacks: StackSummary[]
  projects: Array<{ id: string; title: string }>
  createPanelOpen: boolean
  editId: string | null
  deleteConfirmId: string | null
  onSubmit: (draft: StackDraft) => Promise<void>
  onCancel: () => void
  onConfirmDelete: (stackId: string) => Promise<void>
  onCancelDelete: () => void
}): ReactNode {
  const editing = editId ? stacks.find((s) => s.id === editId) : undefined
  const deleting = deleteConfirmId ? stacks.find((s) => s.id === deleteConfirmId) : undefined
  const deletePending = usePendingAction(removeStackKey(deleteConfirmId ?? ""))

  return (
    <>
      {createPanelOpen && (
        <StackCreatePanel
          key={editId ?? "new"}
          stackId={editId}
          projects={projects}
          initialProjectIds={editing?.projectIds ?? []}
          initialTitle={editing?.title ?? ""}
          initialInstructions={editing?.instructions ?? ""}
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      )}

      {deleting && (
        <div className="my-1.5 flex flex-col gap-2.5 rounded-[14px] border border-border bg-background p-3">
          <p className="break-words text-sm text-foreground">Delete &quot;{deleting.title}&quot;?</p>
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="destructive"
              size="sm"
              pending={deletePending}
              onClick={() => runPendingAction(removeStackKey(deleting.id), () => onConfirmDelete(deleting.id))}
            >
              Delete
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={deletePending}
              onClick={onCancelDelete}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
