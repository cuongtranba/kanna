import type { StackBinding, StackSummary } from "#shared/types.ts"
import { useKannaSidebarStore } from "#client/stores/kannaSidebarStore.ts"
import { StackChatCreateRow } from "#client/components/chat-ui/sidebar/StackChatCreateRow.tsx"

interface StackChatCreateSlotProps {
  stack: StackSummary
  projects: ReadonlyArray<{ id: string; title: string }>
  onCreateStackChat: (primaryProjectId: string, stackId: string, stackBindings: StackBinding[]) => Promise<void>
}

export function StackChatCreateSlot({ stack, projects, onCreateStackChat }: StackChatCreateSlotProps) {
  const createId = useKannaSidebarStore((s) => s.stackChatCreateId)
  const worktrees = useKannaSidebarStore((s) => s.stackChatWorktrees)
  const loading = useKannaSidebarStore((s) => s.stackChatLoading)
  const close = useKannaSidebarStore((s) => s.closeStackChatCreate)
  if (stack.id !== createId) return null
  if (loading) return <p className="py-1 text-13 text-muted-foreground">Loading worktrees…</p>
  const rowProjects = stack.projectIds.map((pid) => ({
    id: pid,
    title: projects.find((p) => p.id === pid)?.title ?? pid,
    worktrees: worktrees.get(pid) ?? [],
  }))
  return (
    <StackChatCreateRow
      stack={stack}
      projects={rowProjects}
      onCreate={async ({ primaryProjectId, stackBindings }) => {
        await onCreateStackChat(primaryProjectId, stack.id, stackBindings)
        close()
      }}
      onCancel={close}
    />
  )
}
