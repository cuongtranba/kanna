import { useMemo } from "react"
import type { GitWorktree, SidebarChatRow, SidebarData } from "#shared/types.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { reportCommandFailure, surfaceCommandError, withCommandFeedback } from "#client/lib/commandFeedback.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { useAppDialog } from "#client/components/ui/app-dialog.tsx"
import { NEW_CHAT_COMPOSER_ID, useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useRightSidebarStore } from "#client/stores/rightSidebarStore.ts"
import { useTerminalLayoutStore } from "#client/stores/terminalLayoutStore.ts"
import { adoptNewChat, leaveRemovedChats } from "#client/app/chatLifecycle.ts"
import { forgetDeletedLocally } from "#client/app/forgetDeletedLocally.ts"
import type { KannaSocket } from "#client/app/socket.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useStackCommands, type StackCommands } from "#client/app/useStackCommands.ts"

export async function toggleChatPin(socket: KannaSocket, chatId: string, pinned: boolean): Promise<void> {
  await surfaceCommandError(() => socket.command({ type: "chat.setPin", chatId, pinned }))
}

export async function toggleProjectStar(socket: KannaSocket, projectId: string, starred: boolean): Promise<void> {
  await surfaceCommandError(() => socket.command({ type: "project.setStar", projectId, starred }))
}

interface SidebarActionContext extends Pick<KannaState, "socket" | "chatNavigator" | "handleCreateChat" | "handleCopyPath" | "handleOpenExternalPath"> {
  dialog: ReturnType<typeof useAppDialog>
  activeChatId: string | null
  runtimeProjectId: string | null
  projectGroups: SidebarData["projectGroups"]
}

function sidebarActions({ socket, chatNavigator, dialog, activeChatId, runtimeProjectId, projectGroups, ...shared }: SidebarActionContext) {
  const leave = (chatIds: readonly string[]) => leaveRemovedChats(chatIds, activeChatId, projectGroups, chatNavigator)

  function forgetProjectLayout(projectId: string) {
    useTerminalLayoutStore.getState().clearProject(projectId)
    useRightSidebarStore.getState().clearProject(projectId)
    if (runtimeProjectId === projectId) chatNavigator.closeChat()
  }

  return {
    onCreateChat: shared.handleCreateChat,
    onCopyPath: shared.handleCopyPath,
    onOpenExternalPath: shared.handleOpenExternalPath,
    onOpenAddProjectModal: () => useKannaStateStore.getState().setAddProjectModalOpen(true),
    onToggleStar: (projectId: string, starred: boolean) => toggleProjectStar(socket, projectId, starred),
    onTogglePinChat: (chatId: string, pinned: boolean) => toggleChatPin(socket, chatId, pinned),

    onForkChat: async (chat: SidebarChatRow) => {
      await surfaceCommandError(async () => {
        const result = await socket.command({ type: "chat.fork", chatId: chat.chatId })
        adoptNewChat(chatNavigator, {
          chatId: result.chatId,
          sourceState: useChatPreferencesStore.getState().getComposerState(chat.chatId),
        })
      })
    },

    onRenameChat: async (chat: SidebarChatRow) => {
      const title = await dialog.prompt({ title: "Rename Chat", initialValue: chat.title, confirmLabel: "Rename" })
      if (!title || title === chat.title) return
      await surfaceCommandError(() => socket.command({ type: "chat.rename", chatId: chat.chatId, title }))
    },

    onArchiveChat: async (chat: SidebarChatRow) => {
      await surfaceCommandError(async () => {
        await socket.command({ type: "chat.archive", chatId: chat.chatId })
        leave([chat.chatId])
      })
    },

    onArchiveBulkChats: async (chatIds: string[]) => {
      if (!chatIds.length) return
      await surfaceCommandError(async () => {
        for (const chatId of chatIds) {
          await socket.command({ type: "chat.archive", chatId })
        }
        leave(chatIds)
      })
    },

    onOpenArchivedChat: async (chatId: string) => {
      useKannaStateStore.getState().setPendingChatId(chatId)
      try {
        await withCommandFeedback(() => socket.command({ type: "chat.unarchive", chatId }))
        chatNavigator.openChat(chatId)
      } catch {
        useKannaStateStore.getState().setPendingChatId(null)
      }
    },

    onDeleteChat: async (chat: SidebarChatRow) => {
      const confirmed = await dialog.confirm({
        title: "Delete Chat",
        description: `Delete "${chat.title}"? This cannot be undone.`,
        confirmLabel: "Delete",
        confirmVariant: "destructive",
      })
      if (!confirmed) return
      await surfaceCommandError(async () => {
        await socket.command({ type: "chat.delete", chatId: chat.chatId })
        forgetDeletedLocally({ chatIds: [chat.chatId] })
        leave([chat.chatId])
      })
    },

    onDeleteBulkChats: async (chatIds: string[]) => {
      if (!chatIds.length) return false
      const n = chatIds.length
      const ok = await dialog.confirm({ title: "Delete Chats", description: `Delete ${n} chat${n === 1 ? "" : "s"}? This cannot be undone.`, confirmLabel: "Delete", confirmVariant: "destructive" })
      if (!ok) return false
      await surfaceCommandError(async () => {
        for (const chatId of chatIds) {
          await socket.command({ type: "chat.delete", chatId })
          forgetDeletedLocally({ chatIds: [chatId] })
        }
        leave(chatIds)
      })
      return true
    },

    onHideProject: async (projectId: string) => {
      await surfaceCommandError(async () => {
        await socket.command({ type: "project.remove", projectId })
        forgetProjectLayout(projectId)
      })
    },

    onDeleteProject: async (projectId: string) => {
      const group = projectGroups.find((candidate) => candidate.groupKey === projectId)
      const name = group ? fileNameOfPath(group.localPath) : "this project"
      const chatIds = [...(group?.chats ?? []), ...(group?.archivedChats ?? [])].map((chat) => chat.chatId)
      const confirmed = await dialog.confirm({
        title: "Delete Project",
        description: `Delete "${name}" and everything Kanna stored for it: ${chatIds.length} chat${chatIds.length === 1 ? "" : "s"} (archived included), boards and their worktrees, share links, and the attachments in .kanna inside the folder. Your own files in the folder are not touched. This cannot be undone.`,
        confirmLabel: "Delete",
        confirmVariant: "destructive",
      })
      if (!confirmed) return
      const result = await surfaceCommandError(() => socket.command({ type: "project.delete", projectId }))
      if (!result) return
      forgetProjectLayout(projectId)
      forgetDeletedLocally({ chatIds, boardIds: result.deletedBoardIds, projectId })
      if (result.failures.length > 0) {
        reportCommandFailure(new Error(`Project deleted, but some data could not be removed: ${result.failures.join("; ")}`))
      }
    },

    onReorderProjectGroups: async (projectIds: string[]) => {
      useKannaStateStore.getState().setOptimisticSidebarProjectOrder(projectIds)
      try {
        await withCommandFeedback(() => socket.command({ type: "sidebar.reorderProjectGroups", projectIds }))
      } catch {
        useKannaStateStore.getState().setOptimisticSidebarProjectOrder(null)
      }
    },

    onCreateStackChat: async (
      primaryProjectId: string,
      stackId: string,
      stackBindings: Array<{ projectId: string; worktreePath: string; role: "primary" | "additional" }>,
    ) => {
      await surfaceCommandError(async () => {
        const chatPreferences = useChatPreferencesStore.getState()
        const sourceState = activeChatId
          ? chatPreferences.getComposerState(activeChatId)
          : chatPreferences.getComposerState(NEW_CHAT_COMPOSER_ID)
        const result = await socket.command({ type: "chat.create", projectId: primaryProjectId, stackId, stackBindings })
        adoptNewChat(chatNavigator, { chatId: result.chatId, projectId: primaryProjectId, sourceState, project: projectGroups.find((group) => group.groupKey === primaryProjectId) })
      })
    },

    onListStackWorktrees: async (projectId: string): Promise<GitWorktree[]> => {
      const result = await surfaceCommandError(() => socket.command({ type: "stack.listWorktrees", projectId }))
      return result?.worktrees ?? []
    },
  }
}

export type SidebarActions = ReturnType<typeof sidebarActions> & StackCommands

export function useSidebarActions(state: KannaState): SidebarActions {
  const dialog = useAppDialog()
  const { socket, chatNavigator, routeChatId, sidebarData, handleCreateChat, handleCopyPath, handleOpenExternalPath } = state
  const runtimeProjectId = state.runtime?.projectId ?? null
  const stackCommands = useStackCommands(socket)
  return useMemo(
    () => ({
      ...sidebarActions({ socket, chatNavigator, dialog, activeChatId: routeChatId, runtimeProjectId, projectGroups: allProjectGroups(sidebarData), handleCreateChat, handleCopyPath, handleOpenExternalPath }),
      ...stackCommands,
    }),
    [chatNavigator, dialog, handleCopyPath, handleCreateChat, handleOpenExternalPath, routeChatId, runtimeProjectId, sidebarData, socket, stackCommands],
  )
}
