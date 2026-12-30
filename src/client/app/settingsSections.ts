export const KANNA_PLUGINS_SECTION = "kanna-plugins"
export const RUN_ENVIRONMENTS_SECTION = "run-environments"

export const SETTINGS_SECTIONS = [
  {
    id: "general",
    label: "General",
    subtitle: "Manage appearance, editor behavior, and embedded terminal defaults.",
  },
  {
    id: "notifications",
    label: "Notifications",
    subtitle: "Choose how Kanna tells you a session needs you, finished or failed: the sound it plays and the push it sends to this device.",
  },
  {
    id: "skills",
    label: "Skills",
    subtitle: "Manage globally installed agent skills from the active skill lock file.",
  },
  {
    id: "plugins",
    label: "Plugins",
    subtitle: "View and update globally installed Claude Code and Codex plugins.",
  },
  {
    id: KANNA_PLUGINS_SECTION,
    label: "Kanna plugins",
    subtitle: "Install local Kanna plugins that contribute UI surfaces and daemon behavior.",
  },
  {
    id: "providers",
    label: "Providers",
    subtitle: "Manage the default chat provider and saved model defaults for Claude Code and Codex.",
  },
  {
    id: "models",
    label: "Models",
    subtitle: "Add, edit, and remove Claude and Codex models available in the model picker.",
  },
  {
    id: "subagents",
    label: "Subagents",
    subtitle: "Define reusable agent personas. Mention them in chat with @agent/<name>.",
  },
  {
    id: RUN_ENVIRONMENTS_SECTION,
    label: "Run environments",
    subtitle: "Where agents run and how many runs work at once.",
  },
  {
    id: "memory",
    label: "Memory",
    subtitle: "Notes Kanna keeps about you and your projects and gives to every chat, whichever provider runs it.",
  },
  {
    id: "mcp-servers",
    label: "MCP servers",
    subtitle: "Install custom MCP servers (stdio, http, sse, ws) and connect-test them.",
  },
  {
    id: "mcp-sources",
    label: "MCP sources",
    subtitle: "Let Kanna listen to an MCP server you already added, such as a Zalo or mail server, and put what arrives into the Inbox. Replies go back out through the same server.",
  },
  {
    id: "remote-mcp",
    label: "Remote MCP",
    subtitle: "Let other agents and apps drive Kanna over the Model Context Protocol: Claude Code, Codex, Claude Desktop and ChatGPT can list projects, run chats, move board cards and more.",
  },
  {
    id: "beacons",
    label: "Beacons",
    subtitle: "A beacon is a small program on your own machine. Once paired, the agent can read files and run commands there, only within the scope you grant.",
  },
  {
    id: "snippets",
    label: "Text snippets",
    subtitle: "Type a shortcut in the chat composer and press Tab to expand it into the full text. Handy for prompts you send often.",
  },
  {
    id: "instructions",
    label: "Instructions",
    subtitle: "Global instructions appended to every Claude and Codex turn (main + subagents).",
  },
  {
    id: "keybindings",
    label: "Keybindings",
    subtitle: "Edit global app shortcuts stored in the active keybindings file.",
  },
  {
    id: "changelog",
    label: "Changelog",
    subtitle: "Release notes pulled from the public GitHub releases feed.",
  },
] as const

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]
export type SettingsSectionId = SettingsSection["id"]

export function settingsSectionPath(id: SettingsSectionId): string {
  return `/settings/${id}`
}

export function resolveSettingsSectionId(sectionId: string | undefined): SettingsSectionId | null {
  if (!sectionId) return null
  return SETTINGS_SECTIONS.find((item) => item.id === sectionId)?.id ?? null
}

export function visibleSettingsSidebarItems(pluginsEnabled: boolean): readonly SettingsSection[] {
  if (pluginsEnabled) return SETTINGS_SECTIONS
  return SETTINGS_SECTIONS.filter((item) => item.id !== KANNA_PLUGINS_SECTION)
}

export interface SettingsNavGroup {
  label: string
  items: readonly SettingsSection[]
}

const SETTINGS_GROUPS: ReadonlyArray<{ label: string; ids: readonly SettingsSectionId[] }> = [
  { label: "Workspace", ids: ["general", "notifications", "keybindings", "changelog"] },
  { label: "Agents", ids: ["providers", "models", "subagents", RUN_ENVIRONMENTS_SECTION, "memory"] },
  { label: "Authoring", ids: ["skills", "snippets", "instructions"] },
  { label: "Extensions", ids: ["plugins", KANNA_PLUGINS_SECTION] },
  { label: "Connections", ids: ["mcp-servers", "mcp-sources", "remote-mcp", "beacons"] },
]

export function settingsNavGroups(pluginsEnabled: boolean): readonly SettingsNavGroup[] {
  const visible = visibleSettingsSidebarItems(pluginsEnabled)
  return SETTINGS_GROUPS.map((group) => ({
    label: group.label,
    items: group.ids.flatMap((id) => visible.filter((item) => item.id === id)),
  })).filter((group) => group.items.length > 0)
}
