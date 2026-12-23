import type { TabPresentationContext } from "#client/components/panes/tabPresentation.ts"
import type { ProjectTerminalLayout } from "#client/stores/terminalLayoutStore.ts"
import type { BoardSummary, BoardViewSnapshot } from "#shared/boards/types.ts"
import type { SidebarData } from "#shared/types.ts"
import { allChatRows, allProjectGroups } from "#shared/sidebar-data.ts"
import { projectOwnerLabels } from "#client/lib/sessionIndex.ts"
import { pluginPagePath } from "#client/lib/paneTree/index.ts"
import type { PluginSidebarItem } from "#client/plugins/contributionRegistry.ts"


export interface TabPresentationSources {
  terminalProjects: Record<string, ProjectTerminalLayout>
  sidebarData: SidebarData
  boardsByOwner: Record<string, readonly BoardSummary[]>
  boardViews?: Record<string, BoardViewSnapshot | null>
  pluginSidebarItems?: readonly PluginSidebarItem[]
}

function terminalTitles(
  terminalProjects: Record<string, ProjectTerminalLayout>,
  projectTitles: ReadonlyMap<string, string>,
): Record<string, string> {
  const terminals = Object.entries(terminalProjects).flatMap(([projectId, layout]) =>
    layout.terminals.map((terminal) => ({ id: terminal.id, title: terminal.title, projectId })),
  )
  const owners = new Map<string, Set<string>>()
  for (const terminal of terminals) owners.set(terminal.title, (owners.get(terminal.title) ?? new Set<string>()).add(terminal.projectId))
  return Object.fromEntries(terminals.map((terminal) => {
    const project = projectTitles.get(terminal.projectId)
    const shared = (owners.get(terminal.title)?.size ?? 0) > 1
    return [terminal.id, shared && project !== undefined ? `${terminal.title} · ${project}` : terminal.title] as const
  }))
}

export function buildTabPresentationContext(
  sources: TabPresentationSources,
): TabPresentationContext {
  const chatRows = allChatRows(sources.sidebarData)
  const projectTitles = projectOwnerLabels(allProjectGroups(sources.sidebarData))

  return {
    terminalTitles: terminalTitles(sources.terminalProjects, projectTitles),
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
    projectTitles: Object.fromEntries(projectTitles),
    stackTitles: Object.fromEntries(sources.sidebarData.stacks.map((stack) => [stack.id, stack.title] as const)),
    pluginPageTitles: Object.fromEntries(
      (sources.pluginSidebarItems ?? []).map((item) => [pluginPagePath(item.pluginId, item.surface), item.title] as const),
    ),
  }
}
