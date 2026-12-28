import { matchPath } from "react-router-dom"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { KEYBINDING_DEFINITIONS, keybindingActionsIn, type KeybindingActionIn, type SidebarData } from "#shared/types.ts"
import type { KeyCommandHandler, KeyCommandTable } from "#client/lib/keybindings.ts"
import { AUTOMATIONS_PATH, CHAT_ROUTE_PATTERN, HOME_PATH, PROJECTS_PATH, pluginPagePath } from "#client/lib/paneTree/index.ts"
import type { PluginSidebarItem } from "#client/plugins/contributionRegistry.ts"
import { settingsSectionPath, type SettingsSection } from "#client/app/settingsSections.ts"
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

const NAVIGATION: Readonly<Record<KeybindingActionIn<"navigate">, { path: string; keywords: string }>> = {
  goHome: { path: HOME_PATH, keywords: "home sessions waiting running" },
  goProjects: { path: PROJECTS_PATH, keywords: "projects repositories directory discovered" },
  goInbox: { path: "/inbox", keywords: "inbox notifications needs you unread" },
  goAutomations: { path: AUTOMATIONS_PATH, keywords: "automations schedules webhooks workflows" },
  goCron: { path: "/cron", keywords: "automations schedule cron loop" },
  goWebhooks: { path: "/webhooks", keywords: "automations inbound hooks" },
  goSettings: { path: settingsSectionPath("general"), keywords: "settings preferences providers models keybindings" },
}

const NAVIGATION_COMMANDS: readonly QuickSwitcherCommand[] = keybindingActionsIn("navigate").map((action) => ({
  id: action,
  label: KEYBINDING_DEFINITIONS[action].label,
  keywords: NAVIGATION[action].keywords,
  target: { kind: "path", path: NAVIGATION[action].path },
  unavailableReason: null,
}))

export interface WorkspacePages {
  readonly settingsSections: readonly SettingsSection[]
  readonly pluginItems: readonly PluginSidebarItem[]
}

export interface PageCommandGroup {
  readonly label: string
  readonly commands: readonly QuickSwitcherCommand[]
}

export function pageCommandGroups(pages: WorkspacePages): readonly PageCommandGroup[] {
  const settings = pages.settingsSections
    .filter((section) => settingsSectionPath(section.id) !== NAVIGATION.goSettings.path)
    .map((section): QuickSwitcherCommand => ({
      id: `settings.${section.id}`,
      label: `Open Settings: ${section.label}`,
      keywords: `settings preferences ${section.subtitle}`,
      target: { kind: "path", path: settingsSectionPath(section.id) },
      unavailableReason: null,
    }))
  const plugins = pages.pluginItems.map((item): QuickSwitcherCommand => ({
    id: `plugin.${item.pluginId}.${item.id}`,
    label: `Open ${item.title}`,
    keywords: `plugin ${item.pluginId}`,
    target: { kind: "path", path: pluginPagePath(item.pluginId, item.surface) },
    unavailableReason: null,
  }))
  return [
    { label: "Settings pages", commands: settings },
    { label: "Plugin pages", commands: plugins },
  ].filter((group) => group.commands.length > 0)
}

const NO_PAGES: WorkspacePages = { settingsSections: [], pluginItems: [] }

export function workspaceCommands(shown: DisplayedProject | null, pages: WorkspacePages = NO_PAGES): QuickSwitcherCommand[] {
  const newSession: QuickSwitcherCommand = shown
    ? {
      id: "createChatInCurrentProject",
      label: `New session in ${shown.label}`,
      keywords: "new session chat create start",
      target: { kind: "new-session", projectId: shown.projectId },
      unavailableReason: null,
    }
    : {
      id: "createChatInCurrentProject",
      label: "New session in current project",
      keywords: "new session chat create start",
      target: null,
      unavailableReason: "Open a session or project first, or pick a project in this list",
    }
  return [newSession, ...NAVIGATION_COMMANDS, ...pageCommandGroups(pages).flatMap((group) => group.commands)]
}

export function navigationKeyCommands(commands: readonly QuickSwitcherCommand[], navigate: (path: string) => void): KeyCommandTable {
  return Object.fromEntries(commands.flatMap((command) => {
    const target = command.target
    if (target?.kind !== "path") return []
    const open: KeyCommandHandler = () => {
      navigate(target.path)
      return true
    }
    return [[command.id, open]]
  }))
}
