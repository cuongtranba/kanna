import { matchPath } from "react-router-dom"
import {
  isPane,
  type PageKind,
  type PageTabTarget,
  type PaneLayout,
  type PaneLeaf,
  type PaneNode,
  type PaneTab,
} from "#client/lib/paneTree/types.ts"

export const CHAT_ROUTE_PATTERN = "/chat/:chatId"

export function chatPath(chatId: string): string {
  return `/chat/${chatId}`
}

export const HOME_PATH = "/"
export const PROJECTS_PATH = "/projects"
export const AUTOMATIONS_PATH = "/automations"
export const AUTOMATION_PATH_PREFIXES: readonly string[] = [AUTOMATIONS_PATH, "/cron", "/webhooks", "/workflows"]

export const PROJECT_SECTIONS = ["overview", "sessions", "changes"] as const
export type ProjectSection = (typeof PROJECT_SECTIONS)[number]
export const STACKS_PATH = "/stacks"

export function isProjectSection(value: string | undefined): value is ProjectSection {
  return PROJECT_SECTIONS.some((section) => section === value)
}

export function projectPath(projectId: string, section: ProjectSection = "overview"): string {
  const base = `${PROJECTS_PATH}/${encodeURIComponent(projectId)}`
  return section === "overview" ? base : `${base}/${section}`
}

export function stackPath(stackId: string): string {
  return `${STACKS_PATH}/${encodeURIComponent(stackId)}`
}

export const PLUGIN_PAGE_ROUTE_PATTERN = "/plugins/:pluginId/:surfaceId"

export function pluginPagePath(pluginId: string, surfaceId: string): string {
  return `/plugins/${encodeURIComponent(pluginId)}/${encodeURIComponent(surfaceId)}`
}

export interface PageRoute {
  page: PageKind
  params: Record<string, string>
}

const PAGE_ROUTE_PATTERNS: ReadonlyArray<{ page: PageKind; pattern: string }> = [
  { page: "projects", pattern: HOME_PATH },
  { page: "directory", pattern: PROJECTS_PATH },
  { page: "project", pattern: `${PROJECTS_PATH}/:projectId/:section` },
  { page: "project", pattern: `${PROJECTS_PATH}/:projectId` },
  { page: "stack", pattern: `${STACKS_PATH}/:stackId` },
  { page: "automations", pattern: AUTOMATIONS_PATH },
  { page: "settings", pattern: "/settings/:sectionId" },
  { page: "settings", pattern: "/settings" },
  { page: "cron", pattern: "/cron" },
  { page: "webhooks", pattern: "/webhooks" },
  { page: "inbox", pattern: "/inbox/:threadId" },
  { page: "inbox", pattern: "/inbox" },
  { page: "workflows", pattern: "/workflows/:chatId" },
  { page: "boards", pattern: "/boards/stack/:stackId" },
  { page: "boards", pattern: "/boards/:projectId" },
  { page: "plugin", pattern: PLUGIN_PAGE_ROUTE_PATTERN },
]

export function resolvePageRoute(path: string): PageRoute | null {
  for (const { page, pattern } of PAGE_ROUTE_PATTERNS) {
    const match = matchPath({ path: pattern, end: true }, path)
    if (!match) continue
    const params: Record<string, string> = {}
    for (const [key, value] of Object.entries(match.params)) {
      if (value !== undefined) params[key] = value
    }
    return { page, params }
  }
  return null
}

export function pageTargetForPath(path: string): PageTabTarget | null {
  const route = resolvePageRoute(path)
  return route ? { kind: "page", page: route.page, path } : null
}

function collectLeaves(node: PaneNode): PaneLeaf[] {
  return isPane(node) ? [node] : node.children.flatMap(collectLeaves)
}

function pathOfTab(tab: PaneTab): string | null {
  if (tab.target.kind === "chat") return chatPath(tab.target.chatId)
  if (tab.target.kind === "page") return tab.target.path
  return null
}

export function fallbackPathAfterClose(layout: PaneLayout): string {
  const leaves = collectLeaves(layout.root)
  const focusedLeaf = leaves.find((leaf) => leaf.id === layout.focusedPaneId)
  const focusedTab = focusedLeaf?.tabs.find((tab) => tab.tabId === focusedLeaf.focusedTabId)
  const focusedPath = focusedTab ? pathOfTab(focusedTab) : null
  if (focusedPath) return focusedPath

  const tabs = leaves.flatMap((leaf) => leaf.tabs)
  const chatTab = tabs.find((tab) => tab.target.kind === "chat")
  if (chatTab) return pathOfTab(chatTab) ?? "/"
  const pageTab = tabs.find((tab) => tab.target.kind === "page")
  return (pageTab ? pathOfTab(pageTab) : null) ?? "/"
}
