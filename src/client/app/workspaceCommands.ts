import type { QuickSwitcherCommand } from "../lib/quickSwitcher"

export interface WorkspaceCommandScope {
  activeProjectId: string | null
  activeProjectLabel: string | null
}

const NAVIGATION_COMMANDS: readonly QuickSwitcherCommand[] = [
  { id: "go-home", label: "Go to Home", keywords: "home sessions waiting running", target: { kind: "path", path: "/" }, unavailableReason: null, keybindingAction: null },
  { id: "go-inbox", label: "Open Inbox", keywords: "inbox notifications needs you unread", target: { kind: "path", path: "/inbox" }, unavailableReason: null, keybindingAction: null },
  { id: "go-cron", label: "Open Cron jobs", keywords: "automations schedule cron loop", target: { kind: "path", path: "/cron" }, unavailableReason: null, keybindingAction: null },
  { id: "go-webhooks", label: "Open Webhooks", keywords: "automations inbound hooks", target: { kind: "path", path: "/webhooks" }, unavailableReason: null, keybindingAction: null },
  { id: "go-settings", label: "Open Settings", keywords: "settings preferences providers models keybindings", target: { kind: "path", path: "/settings/general" }, unavailableReason: null, keybindingAction: null },
]

export function workspaceCommands(scope: WorkspaceCommandScope): QuickSwitcherCommand[] {
  const newSession: QuickSwitcherCommand = scope.activeProjectId
    ? {
      id: "new-session-current",
      label: `New session in ${scope.activeProjectLabel ?? "this project"}`,
      keywords: "new session chat create start",
      target: { kind: "new-session", projectId: scope.activeProjectId },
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
