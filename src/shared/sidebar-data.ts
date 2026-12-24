import type { SidebarChatRow, SidebarData, SidebarProjectGroup } from "#shared/types.ts"

export type SidebarGroupLists = Pick<SidebarData, "starredProjectGroups" | "projectGroups">

export function allProjectGroups(data: SidebarGroupLists): SidebarProjectGroup[] {
  return [...data.starredProjectGroups, ...data.projectGroups]
}

export function projectGroupIn(data: SidebarGroupLists, projectId: string): SidebarProjectGroup | undefined {
  return allProjectGroups(data).find((group) => group.groupKey === projectId)
}

export function allChatRows(data: SidebarGroupLists): SidebarChatRow[] {
  return allProjectGroups(data).flatMap((group) => [...group.chats, ...group.previewChats, ...group.olderChats])
}

export function getProjectIdForChat(groups: readonly SidebarProjectGroup[], chatId: string | null): string | null {
  if (!chatId) return null
  return groups.find((group) => group.chats.some((chat) => chat.chatId === chatId))?.groupKey ?? null
}
