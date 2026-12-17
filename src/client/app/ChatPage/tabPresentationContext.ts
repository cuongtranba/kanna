import type { TabPresentationContext } from "#client/components/panes/tabPresentation.ts"
import type { ProjectTerminalLayout } from "#client/stores/terminalLayoutStore.ts"
import type { BoardSummary, BoardViewSnapshot } from "#shared/boards/types.ts"
import type { SidebarData } from "#shared/types.ts"
import { allChatRows } from "#shared/sidebar-data.ts"
import { pluginPagePath } from "#client/lib/paneTree/index.ts"
import type { PluginSidebarItem } from "#client/plugins/contributionRegistry.ts"


export interface TabPresentationSources {
  terminalProjects: Record<string, ProjectTerminalLayout>
  sidebarData: SidebarData
  boardsByOwner: Record<string, readonly BoardSummary[]>
  boardViews?: Record<string, BoardViewSnapshot | null>
  pluginSidebarItems?: readonly PluginSidebarItem[]
}

export function buildTabPresentationContext(
  sources: TabPresentationSources,
): TabPresentationContext {
  const chatRows = allChatRows(sources.sidebarData)

  return {
    terminalTitles: Object.fromEntries(
      Object.values(sources.terminalProjects).flatMap((layout) =>
        layout.terminals.map((terminal) => [terminal.id, terminal.title] as const),
      ),
    ),
    chatTitles: Object.fromEntries(chatRows.map((row) => [row.chatId, row.title])),
    chatStatuses: Object.fromEntries(
      chatRows.map((row) => [
        row.chatId,
        { status: row.status, unread: row.unread, sessionState: row.sessionState },
      ]),
    ),
    boardTitles: Object.fromEntries([
      ...Object.values(sources.boardViews ?? {}).flatMap((view) =>
        view ? [[view.board.id, view.board.title] as const] : [],
      ),
      ...Object.values(sources.boardsByOwner).flatMap((boards) =>
        boards.map((board) => [board.id, board.title] as const),
      ),
    ]),
    pluginPageTitles: Object.fromEntries(
      (sources.pluginSidebarItems ?? []).map((item) => [pluginPagePath(item.pluginId, item.surface), item.title] as const),
    ),
  }
}
