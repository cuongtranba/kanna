import { useMemo } from "react"
import { surfaceCommandError } from "#client/lib/commandFeedback.ts"
import type { KannaSocket } from "#client/app/socket.ts"
import type { StackDraft } from "#client/components/chat-ui/sidebar/StackCreatePanel.tsx"

function stackCommands(socket: KannaSocket) {
  return {
    onCreateStack: async ({ title, projectIds, instructions }: StackDraft) => {
      await socket.command({ type: "stack.create", title, projectIds: [...projectIds], ...(instructions ? { instructions } : {}) })
    },
    onEditStack: async (stackId: string, { title, instructions, baseTitle, baseInstructions, baseProjectIds, projectIds }: StackDraft) => {
      await socket.command({ type: "stack.update", stackId, title, instructions, baseTitle, baseInstructions, baseProjectIds: [...baseProjectIds], projectIds: [...projectIds] })
    },
    onRemoveStack: async (stackId: string) => {
      await surfaceCommandError(() => socket.command({ type: "stack.remove", stackId }))
    },
    onSetProjectInstructions: async (projectId: string, instructions: string) => {
      await surfaceCommandError(() => socket.command({ type: "project.setInstructions", projectId, instructions }))
    },
  }
}

export type StackCommands = ReturnType<typeof stackCommands>

export function useStackCommands(socket: KannaSocket): StackCommands {
  return useMemo(() => stackCommands(socket), [socket])
}
