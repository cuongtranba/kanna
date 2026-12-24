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
