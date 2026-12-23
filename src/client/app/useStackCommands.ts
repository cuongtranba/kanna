
import { useCallback, useMemo } from "react"
import { surfaceCommandError } from "#client/lib/commandFeedback.ts"
import type { KannaSocket } from "#client/app/socket.ts"
import type { StackDraft } from "#client/components/chat-ui/sidebar/StackCreatePanel.tsx"

export interface StackCommands {
  handleCreateStack: (draft: StackDraft) => Promise<void>
  handleRenameStack: (stackId: string, title: string) => Promise<void>
  handleRemoveStack: (stackId: string) => Promise<void>
  handleAddProjectToStack: (stackId: string, projectId: string) => Promise<void>
  handleRemoveProjectFromStack: (stackId: string, projectId: string) => Promise<void>
  handleSetProjectInstructions: (projectId: string, instructions: string) => Promise<void>
  handleSetStackInstructions: (stackId: string, instructions: string) => Promise<void>
  handleEditStack: (stackId: string, draft: StackDraft) => Promise<void>
}

export function useStackCommands(socket: KannaSocket): StackCommands {
  const run = useCallback(async (command: Parameters<KannaSocket["command"]>[0]) => {
    await surfaceCommandError(() => socket.command(command))
  }, [socket])

  const handleCreateStack = useCallback(
    async ({ title, projectIds, instructions }: StackDraft) => {
      await socket.command({ type: "stack.create", title, projectIds: [...projectIds], ...(instructions ? { instructions } : {}) })
    },
    [socket],
  )
  const handleRenameStack = useCallback(
    (stackId: string, title: string) => run({ type: "stack.rename", stackId, title }),
    [run],
  )
  const handleRemoveStack = useCallback(
    (stackId: string) => run({ type: "stack.remove", stackId }),
    [run],
  )
  const handleAddProjectToStack = useCallback(
    (stackId: string, projectId: string) => run({ type: "stack.addProject", stackId, projectId }),
    [run],
  )
  const handleRemoveProjectFromStack = useCallback(
    (stackId: string, projectId: string) => run({ type: "stack.removeProject", stackId, projectId }),
    [run],
  )
  const handleSetProjectInstructions = useCallback(
    (projectId: string, instructions: string) => run({ type: "project.setInstructions", projectId, instructions }),
    [run],
  )
  const handleSetStackInstructions = useCallback(
    (stackId: string, instructions: string) => run({ type: "stack.setInstructions", stackId, instructions }),
    [run],
  )

  const handleEditStack = useCallback(
    async (stackId: string, { title, instructions, baseTitle, baseInstructions, baseProjectIds, projectIds }: StackDraft) => {
      await socket.command({ type: "stack.update", stackId, title, instructions, baseTitle, baseInstructions, baseProjectIds: [...baseProjectIds], projectIds: [...projectIds] })
    },
    [socket],
  )

  return useMemo(() => ({
    handleCreateStack,
    handleRenameStack,
    handleRemoveStack,
    handleAddProjectToStack,
    handleRemoveProjectFromStack,
    handleSetProjectInstructions,
    handleSetStackInstructions,
    handleEditStack,
  }), [handleAddProjectToStack, handleCreateStack, handleEditStack, handleRemoveProjectFromStack, handleRemoveStack, handleRenameStack, handleSetProjectInstructions, handleSetStackInstructions])
}
