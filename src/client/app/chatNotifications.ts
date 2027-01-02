import { APP_NAME } from "#shared/branding.ts"
import { chatHasPendingWork } from "#shared/chat-activity.ts"
import { isSilenced, notificationHeadline } from "#shared/notifications.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import type { PushPreferences, SidebarData } from "#shared/types.ts"

const WAITING_TITLE_MAX_LENGTH = 40

function getNotificationTitleCount(sidebarData: SidebarData, inboxUnread = 0) {
  return inboxUnread + allProjectGroups(sidebarData).reduce((count, group) => (
    count + group.chats.reduce((chatCount, chat) => (
      chatCount + (chat.unread ? 1 : 0) + (chat.status === "waiting_for_user" ? 1 : 0)
    ), 0)
  ), 0)
}

interface ChatNotificationSnapshot {
  unreadCount: number
  waitingChatIds: Set<string>
}

export function getChatNotificationSnapshot(sidebarData: SidebarData, preferences: PushPreferences | null = null): ChatNotificationSnapshot {
  let unreadCount = 0
  const waitingChatIds = new Set<string>()

  for (const group of allProjectGroups(sidebarData)) {
    for (const chat of group.chats) {
      if (isSilenced({ chatId: chat.chatId, projectPath: group.localPath }, preferences)) continue
      if (chat.unread && !(chat.status === "idle" && chatHasPendingWork(chat.activity))) unreadCount += 1
      if (chat.status === "waiting_for_user") {
        waitingChatIds.add(chat.chatId)
      }
    }
  }

  return { unreadCount, waitingChatIds }
}

export function getChatsNewlyWaiting(previous: SidebarData | null, next: SidebarData, preferences: PushPreferences | null = null): string[] {
  if (!previous) return []

  const previousWaiting = getChatNotificationSnapshot(previous, preferences).waitingChatIds
  return [...getChatNotificationSnapshot(next, preferences).waitingChatIds].filter((chatId) => !previousWaiting.has(chatId))
}

export function getChatSoundBurstCount(previous: SidebarData | null, next: SidebarData, preferences: PushPreferences | null = null): number {
  if (!previous) return 0

  const unreadIncrease = Math.max(
    0,
    getChatNotificationSnapshot(next, preferences).unreadCount - getChatNotificationSnapshot(previous, preferences).unreadCount,
  )
  return unreadIncrease + getChatsNewlyWaiting(previous, next, preferences).length
}

function truncateTitle(title: string): string {
  return title.length > WAITING_TITLE_MAX_LENGTH ? `${title.slice(0, WAITING_TITLE_MAX_LENGTH)}…` : title
}

export function getNotificationTitle(sidebarData: SidebarData, inboxUnread = 0): string {
  const count = getNotificationTitleCount(sidebarData, inboxUnread)
  if (count === 0) return APP_NAME

  const waitingTitles = allProjectGroups(sidebarData).flatMap((group) =>
    group.chats.filter((chat) => chat.status === "waiting_for_user").map((chat) => chat.title))

  if (waitingTitles.length === 1) {
    return `[${count}] ${notificationHeadline("waiting_for_user", truncateTitle(waitingTitles[0]))} · ${APP_NAME}`
  }
  if (waitingTitles.length > 1) {
    return `[${count}] ${waitingTitles.length} sessions need you · ${APP_NAME}`
  }
  return `[${count}] ${APP_NAME}`
}
