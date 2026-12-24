import type { PaneTab, PaneTabKind } from "#client/lib/paneTree/index.ts"


export const DEFAULT_RETENTION_CAP = 8

export const DEFAULT_PRELOAD_CAP = 3

export const DEFAULT_RECENCY_LIMIT = 32

const UNLOADED_WHEN_HIDDEN: ReadonlySet<PaneTabKind> = new Set(["board", "page"])

export interface RetentionInput {
  tabs: readonly PaneTab[]
  activeTabId: string | null
  recency: readonly string[]
  cap?: number
  preloadCap?: number
}

export function selectRetainedTabIds({
  tabs,
  activeTabId,
  recency,
  cap = DEFAULT_RETENTION_CAP,
  preloadCap = DEFAULT_PRELOAD_CAP,
}: RetentionInput): string[] {
  const retained = new Set<string>()
  const unloadable = new Set<string>()

  for (const tab of tabs) {
    if (tab.tabId === activeTabId || tab.target.kind === "terminal") {
      retained.add(tab.tabId)
    } else if (!UNLOADED_WHEN_HIDDEN.has(tab.target.kind)) {
      unloadable.add(tab.tabId)
    }
  }

  const visited = recency.filter((tabId) => unloadable.has(tabId))
  const unvisited = [...unloadable].filter((tabId) => !recency.includes(tabId))

  for (const tabId of [...visited, ...unvisited.slice(0, preloadCap)].slice(0, Math.max(0, cap))) {
    retained.add(tabId)
  }

  return tabs.filter((tab) => retained.has(tab.tabId)).map((tab) => tab.tabId)
}

export function noteTabActivated(
  recency: readonly string[],
  tabId: string,
  limit: number = DEFAULT_RECENCY_LIMIT,
): readonly string[] {
  if (recency[0] === tabId) return recency

  const next = [tabId, ...recency.filter((id) => id !== tabId)]
  return next.length > limit ? next.slice(0, limit) : next
}
