
import { useCallback, useMemo } from "react"
import { surfaceCommandError } from "../lib/commandFeedback"
import type { KannaSocket } from "./socket"

export interface StackCommands {
  handleCreateStack: (title: string, projectIds: string[], instructions?: string) => Promise<void>
  handleRenameStack: (stackId: string, title: string) => Promise<void>
  handleRemoveStack: (stackId: string) => Promise<void>
  handleAddProjectToStack: (stackId: string, projectId: string) => Promise<void>
  handleRemoveProjectFromStack: (stackId: string, projectId: string) => Promise<void>
  handleSetProjectInstructions: (projectId: string, instructions: string) => Promise<void>
  handleSetStackInstructions: (stackId: string, instructions: string) => Promise<void>
  handleEditStack: (stack: { id: string; projectIds: readonly string[] }, title: string, projectIds: readonly string[], instructions: string) => Promise<void>
}

export function useStackCommands(socket: KannaSocket): StackCommands {
  const run = useCallback(async (command: Parameters<KannaSocket["command"]>[0]) => {
    await surfaceCommandError(() => socket.command(command))
  }, [socket])

  const handleCreateStack = useCallback(
    (title: string, projectIds: string[], instructions?: string) =>
      run({ type: "stack.create", title, projectIds, ...(instructions ? { instructions } : {}) }),
    [run],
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
    async (stack: { id: string; projectIds: readonly string[] }, title: string, projectIds: readonly string[], instructions: string) => {
      await run({ type: "stack.rename", stackId: stack.id, title })
      await run({ type: "stack.setInstructions", stackId: stack.id, instructions })
      for (const projectId of projectIds) {
        if (!stack.projectIds.includes(projectId)) await run({ type: "stack.addProject", stackId: stack.id, projectId })
      }
      for (const projectId of stack.projectIds) {
        if (!projectIds.includes(projectId)) await run({ type: "stack.removeProject", stackId: stack.id, projectId })
      }
    },
    [run],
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
