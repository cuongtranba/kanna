import { useChatInputStore } from "#client/stores/chatInputStore.ts"
import { useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { useDiffCommitStore } from "#client/stores/diffCommitStore.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"

export function forgetDeletedLocally(deleted: {
  chatIds: readonly string[]
  boardIds?: readonly string[]
  projectId?: string
}): void {
  useChatInputStore.getState().forgetChats(deleted.chatIds)
  useChatPreferencesStore.getState().forgetChats(deleted.chatIds)
  usePaneLayoutStore.getState().closeTabsFor({ chatIds: deleted.chatIds, boardIds: deleted.boardIds ?? [] })
  if (deleted.projectId) useDiffCommitStore.getState().clearProject(deleted.projectId)
}
