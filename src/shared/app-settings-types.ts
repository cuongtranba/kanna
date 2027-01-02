import type { z } from "zod"
import type {
  claudeDriverSettingsSchema,
  claudeLifecycleSettingsSchema,
  keybindingsSnapshotSchema,
  packageUpdateSettingsSchema,
  subagentRuntimeSettingsSchema,
} from "#shared/app-settings-types.schema.ts"
import {
  APP_THEME_PREFERENCES,
  CHAT_SOUND_IDS,
  CHAT_SOUND_PREFERENCES,
  EDITOR_PRESETS,
  LLM_PROVIDER_KINDS,
  type AppThemePreference,
  type ChatSoundPreference,
  type ChatSoundId,
  type EditorPreset,
  type DefaultProviderPreference,
} from "#shared/core-types.ts"
import { oneOf } from "#shared/vocab.ts"
import type { PeerInboundMode } from "#shared/peer-messaging/inbound.ts"
import type { BeaconConfig, BeaconPatch } from "#shared/beacon-config.ts"
import type { BeaconScope } from "#shared/beacon-scope.ts"
import type { McpSource, McpSourceInput, McpSourcePatch } from "#shared/mcp-sources/types.ts"
import type { AuthSettings } from "#shared/settings/auth.ts"
import type { RunEnvironmentInput, RunEnvironmentPatch, RunEnvironmentPublic, RunQuotaPause } from "#shared/run-environments/settings.ts"
import type { ClaudeAutoCompactWindow } from "#shared/settings/claude-auto-compact-window.ts"
import {
  AUTH_DEFAULTS,
  AUTH_SESSION_MAX_AGE_DAYS_MAX,
  AUTH_SESSION_MAX_AGE_DAYS_MIN,
} from "#shared/settings/auth.ts"
import type {
  CloudflareTunnelMode,
  CloudflareTunnelRecord,
  CloudflareTunnelSettings,
  CloudflareTunnelState,
} from "#shared/settings/cloudflare-tunnel.ts"
import { CLOUDFLARE_TUNNEL_DEFAULTS } from "#shared/settings/cloudflare-tunnel.ts"
import type { PushSettings } from "#shared/settings/push.ts"
import { PUSH_DEFAULTS } from "#shared/settings/push.ts"
import type { RemoteMcpSettings } from "#shared/settings/remote-mcp.ts"
import { REMOTE_MCP_SETTINGS_DEFAULTS } from "#shared/settings/remote-mcp.ts"
import type { RenderingSettings } from "#shared/settings/rendering.ts"
import type { MemorySettings } from "#shared/settings/memory.ts"
import type { TelemetrySettings } from "#shared/settings/telemetry.ts"
import { TELEMETRY_DEFAULTS } from "#shared/settings/telemetry.ts"
import type { TypographySettings } from "#shared/settings/typography.ts"
import { TYPOGRAPHY_DEFAULTS } from "#shared/settings/typography.ts"
import type { UploadSettings } from "#shared/settings/uploads.ts"
import {
  UPLOAD_DEFAULTS,
  UPLOAD_MAX_FILE_SIZE_MB_MAX,
  UPLOAD_MAX_FILE_SIZE_MB_MIN,
} from "#shared/settings/uploads.ts"
import type { InstalledPluginConfig, PluginSettings } from "#shared/plugins/settings.ts"
import { PLUGIN_SETTINGS_DEFAULTS } from "#shared/plugins/settings.ts"
export type {
  AuthSettings,
  CloudflareTunnelMode,
  CloudflareTunnelRecord,
  CloudflareTunnelSettings,
  CloudflareTunnelState,
  InstalledPluginConfig,
  PluginSettings,
  PushSettings,
  RemoteMcpSettings,
  TelemetrySettings,
  TypographySettings,
  UploadSettings,
}
export {
  AUTH_DEFAULTS,
  AUTH_SESSION_MAX_AGE_DAYS_MAX,
  AUTH_SESSION_MAX_AGE_DAYS_MIN,
  CLOUDFLARE_TUNNEL_DEFAULTS,
  PLUGIN_SETTINGS_DEFAULTS,
  PUSH_DEFAULTS,
  REMOTE_MCP_SETTINGS_DEFAULTS,
  TELEMETRY_DEFAULTS,
  TYPOGRAPHY_DEFAULTS,
  UPLOAD_DEFAULTS,
  UPLOAD_MAX_FILE_SIZE_MB_MAX,
  UPLOAD_MAX_FILE_SIZE_MB_MIN,
}
import type {
  ChatProviderPreferences,
  ProviderPreference,
  ClaudeModelOptions,
  AntigravityModelOptions,
  CodexModelOptions,
  OpenRouterModelOptions,
  CustomModelEntry,
  CustomModelInput,
  CustomModelPatch,
  TextSnippet,
  TextSnippetInput,
  TextSnippetPatch,
} from "#shared/provider-model-types.ts"
import type {
  CustomProviderInput,
  CustomProviderPatch,
  CustomProviderPublic,
} from "#shared/custom-providers.ts"
import type {
  McpServerConfig,
  McpServerInput,
  McpServerPatch,
  McpServerTestResult,
  McpOAuthState,
} from "#shared/mcp-types.ts"
import type { Subagent, SubagentInput, SubagentPatch } from "#shared/subagent-types.ts"


export type OAuthTokenStatus = "active" | "limited" | "error" | "disabled"

export interface OAuthTokenEntry {
  id: string
  label: string
  token: string
  status: OAuthTokenStatus
  limitedUntil: number | null
  lastUsedAt: number | null
  lastErrorAt: number | null
  lastErrorMessage: string | null
  addedAt: number
  maxConcurrent?: number
  baseUrl?: string
}

export interface ClaudeAuthSettings {
  tokens: OAuthTokenEntry[]
  concurrencyDefault: number
}

export const OAUTH_TOKEN_MAX_CONCURRENT_MIN = 1
export const OAUTH_TOKEN_CONCURRENCY_DEFAULT = 1

export function isTokenConcurrency(value: number): boolean {
  return Number.isFinite(value) && Math.round(value) >= OAUTH_TOKEN_MAX_CONCURRENT_MIN
}

export function clampTokenConcurrency(raw: number): number {
  if (!Number.isFinite(raw)) return OAUTH_TOKEN_CONCURRENCY_DEFAULT
  return Math.max(OAUTH_TOKEN_MAX_CONCURRENT_MIN, Math.round(raw))
}

export const CLAUDE_AUTH_DEFAULTS: ClaudeAuthSettings = {
  tokens: [],
  concurrencyDefault: OAUTH_TOKEN_CONCURRENCY_DEFAULT,
}

export const OAUTH_TOKEN_LABEL_MAX = 64
export const OAUTH_TOKEN_VALUE_MAX = 1024
export const OAUTH_TOKEN_BASE_URL_MAX = 512



export const GLOBAL_PROMPT_APPEND_MAX_CHARS = 8_000


export type ClaudeLifecycleSettings = z.output<typeof claudeLifecycleSettingsSchema>

export const CLAUDE_LIFECYCLE_DEFAULTS: ClaudeLifecycleSettings = {
  idleTimeoutMs: 600_000,
}

export const CLAUDE_IDLE_TIMEOUT_MS_MIN = 60_000
export const CLAUDE_IDLE_TIMEOUT_MS_MAX = 3_600_000

export type ClaudeDriverSettings = z.output<typeof claudeDriverSettingsSchema>

export const CLAUDE_DRIVER_DEFAULTS: ClaudeDriverSettings = {
  lifecycle: { ...CLAUDE_LIFECYCLE_DEFAULTS },
}

export type ClaudeSessionLifecycleStatus = "cold" | "warming" | "active" | "idle" | "cooling"

export interface ChatSessionStateSnapshot {
  chatId: string
  state: ClaudeSessionLifecycleStatus
  updatedAt: number
}


export const KEYBINDING_GROUPS = [
  { id: "navigate", label: "Navigate" },
  { id: "workspace", label: "Workspace" },
  { id: "session", label: "Session" },
  { id: "panes", label: "Panes and tabs" },
  { id: "inbox", label: "Inbox" },
] as const

export type KeybindingGroupId = (typeof KEYBINDING_GROUPS)[number]["id"]

interface KeybindingDefinition {
  readonly label: string
  readonly group: KeybindingGroupId
  readonly defaults: readonly string[]
  readonly modifierOnly?: true
}

const KEYBINDING_DEFINITION_TABLE = {
  goHome: { label: "Go to Home", group: "navigate", defaults: ["cmd+ctrl+h", "ctrl+alt+h"] },
  goProjects: { label: "Go to Projects", group: "navigate", defaults: ["cmd+ctrl+p", "ctrl+alt+p"] },
  goInbox: { label: "Open Inbox", group: "navigate", defaults: ["cmd+ctrl+i", "ctrl+alt+i"] },
  goAutomations: { label: "Go to Automations", group: "navigate", defaults: ["cmd+ctrl+a", "ctrl+alt+a"] },
  goCron: { label: "Open Cron jobs", group: "navigate", defaults: [] },
  goWebhooks: { label: "Open Webhooks", group: "navigate", defaults: [] },
  goSettings: { label: "Open Settings", group: "navigate", defaults: ["cmd+ctrl+s", "ctrl+alt+s"] },
  openProjectSwitcher: { label: "Open project switcher", group: "workspace", defaults: ["cmd+k", "ctrl+k"] },
  createChatInCurrentProject: { label: "New session in current project", group: "workspace", defaults: ["cmd+alt+n"] },
  openAddProject: { label: "Open add project", group: "workspace", defaults: ["cmd+alt+o"] },
  jumpToSidebarChat: { label: "Jump to sidebar session", group: "workspace", defaults: ["cmd+alt"], modifierOnly: true },
  toggleEmbeddedTerminal: { label: "Toggle embedded terminal", group: "session", defaults: ["cmd+j", "ctrl+`"] },
  toggleRightSidebar: { label: "Toggle right sidebar", group: "session", defaults: ["cmd+b", "ctrl+b"] },
  openInFinder: { label: "Open in Finder", group: "session", defaults: ["cmd+alt+f", "ctrl+alt+f"] },
  openInEditor: { label: "Open in editor", group: "session", defaults: ["cmd+shift+o", "ctrl+shift+o"] },
  addSplitTerminal: { label: "Add split terminal", group: "session", defaults: ["cmd+/", "ctrl+/"] },
  focusPaneLeft: { label: "Focus pane left", group: "panes", defaults: ["cmd+ctrl+arrowleft", "ctrl+alt+arrowleft"] },
  focusPaneRight: { label: "Focus pane right", group: "panes", defaults: ["cmd+ctrl+arrowright", "ctrl+alt+arrowright"] },
  focusPaneUp: { label: "Focus pane up", group: "panes", defaults: ["cmd+ctrl+arrowup", "ctrl+alt+arrowup"] },
  focusPaneDown: { label: "Focus pane down", group: "panes", defaults: ["cmd+ctrl+arrowdown", "ctrl+alt+arrowdown"] },
  splitPaneRight: { label: "Split pane right", group: "panes", defaults: ["cmd+ctrl+d", "ctrl+alt+d"] },
  splitPaneDown: { label: "Split pane down", group: "panes", defaults: ["cmd+ctrl+e", "ctrl+alt+e"] },
  closePaneTab: { label: "Close tab", group: "panes", defaults: ["cmd+ctrl+w", "ctrl+alt+q"] },
  nextPaneTab: { label: "Next tab", group: "panes", defaults: ["cmd+ctrl+j", "ctrl+alt+j"] },
  previousPaneTab: { label: "Previous tab", group: "panes", defaults: ["cmd+ctrl+k", "ctrl+alt+k"] },
  openTabSwitcher: { label: "Switch to recent tab", group: "panes", defaults: ["alt+`"] },
  jumpToPaneTab: { label: "Jump to tab by number", group: "panes", defaults: ["cmd+ctrl", "ctrl+alt"], modifierOnly: true },
  resizePaneLeft: { label: "Resize pane left", group: "panes", defaults: ["cmd+ctrl+shift+arrowleft", "ctrl+alt+shift+arrowleft"] },
  resizePaneRight: { label: "Resize pane right", group: "panes", defaults: ["cmd+ctrl+shift+arrowright", "ctrl+alt+shift+arrowright"] },
  resizePaneUp: { label: "Resize pane up", group: "panes", defaults: ["cmd+ctrl+shift+arrowup", "ctrl+alt+shift+arrowup"] },
  resizePaneDown: { label: "Resize pane down", group: "panes", defaults: ["cmd+ctrl+shift+arrowdown", "ctrl+alt+shift+arrowdown"] },
  inboxNextThread: { label: "Inbox: Next thread", group: "inbox", defaults: ["j"] },
  inboxPrevThread: { label: "Inbox: Previous thread", group: "inbox", defaults: ["k"] },
  inboxFocusComposer: { label: "Inbox: Reply to thread", group: "inbox", defaults: ["r"] },
  inboxArchiveThread: { label: "Inbox: Archive thread", group: "inbox", defaults: ["e"] },
  inboxToggleUnread: { label: "Inbox: Mark read or unread", group: "inbox", defaults: ["u"] },
  inboxToggleSelect: { label: "Inbox: Select thread", group: "inbox", defaults: ["x"] },
  inboxSnoozeThread: { label: "Inbox: Snooze thread", group: "inbox", defaults: ["h"] },
  inboxApproveProposal: { label: "Inbox: Send agent proposal", group: "inbox", defaults: ["a"] },
  inboxCloseThread: { label: "Inbox: Close thread", group: "inbox", defaults: ["escape"] },
  inboxFocusSearch: { label: "Inbox: Search", group: "inbox", defaults: ["/"] },
  inboxShowShortcuts: { label: "Inbox: Show shortcuts", group: "inbox", defaults: ["shift+?"] },
} as const satisfies Record<string, KeybindingDefinition>

type KeybindingDefinitionTable = typeof KEYBINDING_DEFINITION_TABLE

export type KeybindingAction = keyof KeybindingDefinitionTable

export type KeybindingActionIn<Group extends KeybindingGroupId> = {
  [Action in KeybindingAction]: KeybindingDefinitionTable[Action]["group"] extends Group ? Action : never
}[KeybindingAction]

export const KEYBINDING_DEFINITIONS: Readonly<Record<KeybindingAction, KeybindingDefinition>> = KEYBINDING_DEFINITION_TABLE

export function isKeybindingAction(id: string): id is KeybindingAction {
  return Object.hasOwn(KEYBINDING_DEFINITION_TABLE, id)
}

export const KEYBINDING_ACTIONS: readonly KeybindingAction[] = Object.keys(KEYBINDING_DEFINITION_TABLE).filter(isKeybindingAction)

export function keybindingActionsIn<Group extends KeybindingGroupId>(group: Group): KeybindingActionIn<Group>[] {
  return KEYBINDING_ACTIONS.filter((action): action is KeybindingActionIn<Group> => KEYBINDING_DEFINITIONS[action].group === group)
}

export function defaultKeybindingsFor(id: string): string[] {
  return isKeybindingAction(id) ? [...KEYBINDING_DEFINITIONS[id].defaults] : []
}

export const DEFAULT_KEYBINDINGS: Readonly<Record<string, string[]>> = Object.fromEntries(
  KEYBINDING_ACTIONS.map((action) => [action, defaultKeybindingsFor(action)]),
)


export type KeybindingsSnapshot = z.output<typeof keybindingsSnapshotSchema>


export interface AppSettingsSnapshot {
  analyticsEnabled: boolean
  claudeCodeMode: boolean
  workspaceBoundaryForNewProjects: boolean
  claudeAutoCompactWindow: ClaudeAutoCompactWindow
  theme: AppThemePreference
  typography: TypographySettings
  chatSoundPreference: ChatSoundPreference
  chatSoundId: ChatSoundId
  terminal: {
    scrollbackLines: number
    minColumnWidth: number
  }
  panes: {
    tabMinWidth: number
  }
  editor: {
    preset: EditorPreset
    commandTemplate: string
  }
  defaultProvider: DefaultProviderPreference
  providerDefaults: ChatProviderPreferences
  warning: string | null
  filePathDisplay: string
  cloudflareTunnel: CloudflareTunnelSettings
  push: PushSettings
  telemetry: TelemetrySettings
  auth: AuthSettings
  claudeAuth: ClaudeAuthSettings
  uploads: UploadSettings
  subagents: Subagent[]
  customMcpServers: McpServerConfig[]
  customBeacons: BeaconConfig[]
  customModels: CustomModelEntry[]
  mcpSources: McpSource[]
  customProviders: CustomProviderPublic[]
  runEnvironments: RunEnvironmentPublic[]
  runQuotaPause: RunQuotaPause
  textSnippets: TextSnippet[]
  claudeDriver: ClaudeDriverSettings
  globalPromptAppend: string
  shareDefaultTtlHours: number
  peerMessagesInbound: PeerInboundMode
  subagentRuntime: SubagentRuntimeSettings
  packageUpdates: PackageUpdateSettings
  plugins: PluginSettings
  installedPlugins: InstalledPluginConfig[]
  remoteMcp: RemoteMcpSettings
  rendering: RenderingSettings
  memory: MemorySettings
}

export type SubagentRuntimeSettings = z.output<typeof subagentRuntimeSettingsSchema>

export type PackageUpdateSettings = z.output<typeof packageUpdateSettingsSchema>

export const PACKAGE_UPDATE_CHECK_INTERVAL_MIN_MS = 3_600_000
export const PACKAGE_UPDATE_CHECK_INTERVAL_MAX_MS = 2_592_000_000
export const PACKAGE_UPDATE_CHECK_INTERVAL_DEFAULT_MS = 86_400_000

export const PACKAGE_UPDATE_SETTINGS_DEFAULTS: PackageUpdateSettings = {
  checkEnabled: true,
  checkIntervalMs: PACKAGE_UPDATE_CHECK_INTERVAL_DEFAULT_MS,
  autoApply: false,
  autoApplyKinds: [],
  skillAgents: ["universal", "claude-code", "codex"],
}

export interface EntityPatch<P> {
  update?: { id: string; patch: P }
  delete?: { id: string }
}

export interface CollectionPatch<I, P> extends EntityPatch<P> {
  create?: I
}

interface SetEnabledPatch {
  setEnabled?: { id: string; enabled: boolean }
}

export interface AppSettingsPatch {
  analyticsEnabled?: boolean
  claudeCodeMode?: boolean
  workspaceBoundaryForNewProjects?: boolean
  claudeAutoCompactWindow?: ClaudeAutoCompactWindow
  theme?: AppThemePreference
  typography?: Partial<TypographySettings>
  chatSoundPreference?: ChatSoundPreference
  chatSoundId?: ChatSoundId
  terminal?: Partial<AppSettingsSnapshot["terminal"]>
  panes?: Partial<AppSettingsSnapshot["panes"]>
  editor?: Partial<AppSettingsSnapshot["editor"]>
  defaultProvider?: DefaultProviderPreference
  providerDefaults?: {
    claude?: Partial<ProviderPreference<Partial<ClaudeModelOptions>>>
    codex?: Partial<ProviderPreference<Partial<CodexModelOptions>>>
    antigravity?: Partial<ProviderPreference<Partial<AntigravityModelOptions>>>
    openrouter?: Partial<ProviderPreference<OpenRouterModelOptions>>
    custom?: Partial<ProviderPreference<OpenRouterModelOptions>>
  }
  cloudflareTunnel?: Partial<CloudflareTunnelSettings>
  push?: Partial<PushSettings>
  telemetry?: Partial<TelemetrySettings>
  auth?: Partial<AuthSettings>
  claudeAuth?: Partial<ClaudeAuthSettings>
  uploads?: Partial<UploadSettings>
  subagents?: CollectionPatch<SubagentInput, SubagentPatch>
  customMcpServers?: CollectionPatch<McpServerInput, McpServerPatch> & SetEnabledPatch & {
    setSkills?: { id: string; skills: boolean }
    setTestResult?: { id: string; result: McpServerTestResult }
    setOAuthState?: { id: string; oauth: McpOAuthState }
  }
  customBeacons?: EntityPatch<BeaconPatch> & SetEnabledPatch & {
    setScope?: { id: string; scope: BeaconScope }
    addTrustedScript?: { id: string; hash: string }
    removeTrustedScript?: { id: string; hash: string }
  }
  customModels?: CollectionPatch<CustomModelInput, CustomModelPatch>
  mcpSources?: CollectionPatch<McpSourceInput, McpSourcePatch> & SetEnabledPatch
  customProviders?: CollectionPatch<CustomProviderInput, CustomProviderPatch>
  runEnvironments?: CollectionPatch<RunEnvironmentInput, RunEnvironmentPatch>
  runQuotaPause?: Partial<RunQuotaPause>
  textSnippets?: CollectionPatch<TextSnippetInput, TextSnippetPatch>
  claudeDriver?: {
    lifecycle?: Partial<ClaudeLifecycleSettings>
  }
  globalPromptAppend?: string
  shareDefaultTtlHours?: number
  peerMessagesInbound?: PeerInboundMode
  subagentRuntime?: Partial<SubagentRuntimeSettings>
  packageUpdates?: Partial<PackageUpdateSettings>
  plugins?: Partial<PluginSettings>
  remoteMcp?: Partial<RemoteMcpSettings>
  rendering?: Partial<RenderingSettings>
  memory?: Partial<MemorySettings>
  installedPlugins?: CollectionPatch<{ sourceDir: string; id: string }, { enabled?: boolean }>
}


export const isEditorPreset = oneOf(EDITOR_PRESETS)
export const isChatSoundPreference = oneOf(CHAT_SOUND_PREFERENCES)
export const isChatSoundId = oneOf(CHAT_SOUND_IDS)
export const isLlmProviderKind = oneOf(LLM_PROVIDER_KINDS)
export const isAppThemePreference = oneOf(APP_THEME_PREFERENCES)
