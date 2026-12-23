import { matchPath } from "react-router-dom"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import type { SidebarData } from "#shared/types.ts"
import { AUTOMATIONS_PATH, CHAT_ROUTE_PATTERN, PROJECTS_PATH } from "#client/lib/paneTree/index.ts"
import type { QuickSwitcherCommand } from "#client/lib/quickSwitcher.ts"
import { projectOwnerLabels, sessionIndexOf } from "#client/lib/sessionIndex.ts"

export interface DisplayedProject {
  projectId: string
  label: string
}

const PROJECT_PAGE_PATTERNS = [`${PROJECTS_PATH}/:projectId`, `${PROJECTS_PATH}/:projectId/:section`]

function shownProjectId(pathname: string, data: SidebarData): string | null {
  const chatId = matchPath(CHAT_ROUTE_PATTERN, pathname)?.params.chatId
  if (chatId !== undefined) return sessionIndexOf(data).byId.get(chatId)?.owner.projectId ?? null
  for (const pattern of PROJECT_PAGE_PATTERNS) {
    const projectId = matchPath(pattern, pathname)?.params.projectId
    if (projectId !== undefined) return projectId
  }
  return null
}

export function displayedProject(pathname: string, data: SidebarData): DisplayedProject | null {
  const projectId = shownProjectId(pathname, data)
  if (projectId === null) return null
  const label = projectOwnerLabels(allProjectGroups(data)).get(projectId)
  return label === undefined ? null : { projectId, label }
}

const NAVIGATION_COMMANDS: readonly QuickSwitcherCommand[] = [
  { id: "go-home", label: "Go to Home", keywords: "home sessions waiting running", target: { kind: "path", path: "/" }, unavailableReason: null, keybindingAction: null },
  { id: "go-projects", label: "Go to Projects", keywords: "projects repositories stacks directory discovered", target: { kind: "path", path: PROJECTS_PATH }, unavailableReason: null, keybindingAction: null },
  { id: "go-inbox", label: "Open Inbox", keywords: "inbox notifications needs you unread", target: { kind: "path", path: "/inbox" }, unavailableReason: null, keybindingAction: null },
  { id: "go-automations", label: "Go to Automations", keywords: "automations schedules webhooks workflows", target: { kind: "path", path: AUTOMATIONS_PATH }, unavailableReason: null, keybindingAction: null },
  { id: "go-cron", label: "Open Cron jobs", keywords: "automations schedule cron loop", target: { kind: "path", path: "/cron" }, unavailableReason: null, keybindingAction: null },
  { id: "go-webhooks", label: "Open Webhooks", keywords: "automations inbound hooks", target: { kind: "path", path: "/webhooks" }, unavailableReason: null, keybindingAction: null },
  { id: "go-settings", label: "Open Settings", keywords: "settings preferences providers models keybindings", target: { kind: "path", path: "/settings/general" }, unavailableReason: null, keybindingAction: null },
]

export function workspaceCommands(shown: DisplayedProject | null): QuickSwitcherCommand[] {
  const newSession: QuickSwitcherCommand = shown
    ? {
      id: "new-session-current",
      label: `New session in ${shown.label}`,
      keywords: "new session chat create start",
      target: { kind: "new-session", projectId: shown.projectId },
      unavailableReason: null,
      keybindingAction: "createChatInCurrentProject",
    }
    : {
      id: "new-session-current",
      label: "New session in current project",
      keywords: "new session chat create start",
      target: null,
      unavailableReason: "Open a session or project first, or pick a project in this list",
      keybindingAction: "createChatInCurrentProject",
    }
  return [newSession, ...NAVIGATION_COMMANDS]
}
