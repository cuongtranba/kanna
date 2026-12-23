import { useCallback } from "react"
import { allProjectGroups, type SidebarGroupLists } from "#shared/sidebar-data.ts"
import type { AgentProvider, SidebarData, SidebarProjectGroup } from "#shared/types.ts"
import { clearCommandError, surfaceCommandError } from "#client/lib/commandFeedback.ts"
import { composerWithHarnessDefaults } from "#client/lib/harnessDefaults.ts"
import { harnessOf } from "#shared/harness-profile.ts"
import { useChatPreferencesStore, type ComposerState } from "#client/stores/chatPreferencesStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import type { ChatNavigatorPort } from "#client/app/chatNavigator.ts"
import type { KannaSocket } from "#client/app/socket.ts"

export function getNewestRemainingChatId(
  projectGroups: SidebarData["projectGroups"],
  activeChatId: string,
  removedChatIds: readonly string[] = [activeChatId],
): string | null {
  const projectGroup = projectGroups.find((group) => group.chats.some((chat) => chat.chatId === activeChatId))
  if (!projectGroup) return null

  return projectGroup.chats.find((chat) => !removedChatIds.includes(chat.chatId))?.chatId ?? null
}

export function leaveRemovedChats(
  removedChatIds: readonly string[],
  activeChatId: string | null,
  projectGroups: SidebarData["projectGroups"],
  chatNavigator: ChatNavigatorPort,
): void {
  if (activeChatId === null || !removedChatIds.includes(activeChatId)) return
  const nextChatId = getNewestRemainingChatId(projectGroups, activeChatId, removedChatIds)
  if (nextChatId) {
    chatNavigator.openChat(nextChatId)
  } else {
    chatNavigator.closeChat()
  }
}

export function closeUnlistedChat(
  sidebar: SidebarGroupLists,
  activeChatId: string,
  chatNavigator: ChatNavigatorPort,
): void {
  const store = useKannaStateStore.getState()
  const listed = allProjectGroups(sidebar).some((group) => group.chats.some((chat) => chat.chatId === activeChatId))
  if (listed) {
    if (store.pendingChatId === activeChatId) store.setPendingChatId(null)
    return
  }
  if (store.pendingChatId === activeChatId) return
  chatNavigator.closeChat()
}

export interface AdoptedChat {
  chatId: string
  projectId?: string
  sourceState: ComposerState
  providerHint?: AgentProvider | null
  project?: Pick<SidebarProjectGroup, "harness">
}

export function adoptNewChat(chatNavigator: ChatNavigatorPort, chat: AdoptedChat): void {
  useChatPreferencesStore.getState().initializeComposerForChat(chat.chatId, {
    sourceState: composerWithHarnessDefaults(chat.sourceState, harnessOf(chat.project)),
    providerHint: chat.providerHint,
  })
  const store = useKannaStateStore.getState()
  if (chat.projectId !== undefined) store.setSelectedProjectId(chat.projectId)
  store.setPendingChatId(chat.chatId)
  chatNavigator.openChat(chat.chatId)
  store.setSidebarOpen(false)
  clearCommandError()
}

export function useBulkArchiveChats(
  socket: KannaSocket,
  chatNavigator: ChatNavigatorPort,
  activeChatId: string | null,
  sidebarProjectGroups: SidebarData["projectGroups"],
) {
  return useCallback(async (chatIds: string[]) => {
    if (!chatIds.length) return
    await surfaceCommandError(async () => {
      for (const chatId of chatIds) {
        await socket.command({ type: "chat.archive", chatId })
      }
      leaveRemovedChats(chatIds, activeChatId, sidebarProjectGroups, chatNavigator)
    })
  }, [activeChatId, chatNavigator, sidebarProjectGroups, socket])
}
