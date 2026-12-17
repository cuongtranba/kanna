import { activeTabIdOf, collectPanes, type PaneLayout, type PaneLeaf } from "#client/lib/paneTree/index.ts"

export function flattenLayoutForMobile(layout: PaneLayout): PaneLeaf {
  const panes = collectPanes(layout.root)
  const focused = panes.find((pane) => pane.id === layout.focusedPaneId) ?? panes[0] ?? null
  const tabs = panes.flatMap((pane) => pane.tabs)

  return {
    kind: "pane",
    id: focused?.id ?? "mobile",
    tabs,
    focusedTabId: (focused ? activeTabIdOf(focused) : null) ?? tabs[0]?.tabId ?? null,
  }
}
