import { useEffect, useMemo, type ComponentType } from "react"
import { motion } from "motion/react"
import { MOTION_SPRING } from "#client/lib/motion/index.ts"
import { fetchAuthStatus } from "#client/api/auth.ts"
import {
  Blocks,
  BookText,
  Bot,
  CircleArrowUp,
  Command,
  Code,
  Cpu,
  Info,
  Loader2,
  MessageSquareQuote,
  Plug,
  Network,
  Radio,
  Settings2,
  Sparkles,
  LogOut,
  Type,
  Antenna,
  Waypoints,
} from "lucide-react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { APP_VERSION, getKeybindingsFilePathDisplay } from "#shared/branding.ts"
import { SettingsHeaderButton } from "#client/components/ui/settings-header-button.tsx"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { getResolvedKeybindings } from "#client/lib/keybindings.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { selectPluginsEnabled, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useAuthStatusStore } from "#client/stores/authStatusStore.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { BeaconsSettingsBranch } from "#client/app/BeaconsSection.tsx"
import { ChatGptSettingsBranch } from "#client/app/ChatGptSection.tsx"
import { ChangelogSettingsBranch } from "#client/app/ChangelogSettingsBranch.tsx"
import { GeneralSettingsBranch } from "#client/app/GeneralSettingsBranch.tsx"
import { GlobalInstructionsSection } from "#client/app/GlobalInstructionsSection.tsx"
import { KannaPluginsSettingsBranch } from "#client/app/KannaPluginsSettingsBranch.tsx"
import { KeybindingsSection } from "#client/app/KeybindingsSection.tsx"
import { McpServersSettingsBranch } from "#client/app/McpServersSection.tsx"
import { McpSourcesSettingsBranch } from "#client/app/McpSourcesSection.tsx"
import { ModelsSettingsBranch } from "#client/app/ModelsSection.tsx"
import { ProvidersSettingsBranch } from "#client/app/ProvidersSettingsBranch.tsx"
import { ServiceBusSection } from "#client/app/ServiceBusSection.tsx"
import { SkillsSection } from "#client/app/SkillsSection.tsx"
import { SubagentsSettingsBranch } from "#client/app/SubagentsSection.tsx"
import { TextSnippetsSettingsBranch } from "#client/app/TextSnippetsSection.tsx"
import { CliPluginPackagesSection } from "#client/components/settings/CliPluginPackagesSection.tsx"
import { RemoteMcpSection } from "#client/components/settings/RemoteMcpSection.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import type { WorkspaceCrumb, WorkspaceNavigate } from "#client/components/workspace/WorkspaceHeader.tsx"
import { cn } from "#client/lib/utils.ts"
import { PAGE_NOTE_CLASS, PAGE_SECTION_TITLE_CLASS, PageTopBar } from "#client/app/PageHeader.tsx"
import { RAIL_BUTTON_CLASS, RAIL_HEADING_CLASS } from "#client/app/rail/railButton.ts"

const SIGN_OUT_KEY = "auth.signOut"

function settingsNavTone(active: boolean): string {
  return active ? "font-[550] text-rail-text-active" : "text-rail-text hover:bg-hover"
}

const sidebarItems = [
  {
    id: "general",
    label: "General",
    icon: Settings2,
    subtitle: "Manage appearance, editor behavior, and embedded terminal defaults.",
  },
  {
    id: "skills",
    label: "Skills",
    icon: BookText,
    subtitle: "Manage globally installed agent skills from the active skill lock file.",
  },
  {
    id: "plugins",
    label: "Plugins",
    icon: Plug,
    subtitle: "View and update globally installed Claude Code and Codex plugins.",
  },
  {
    id: "kanna-plugins",
    label: "Kanna plugins",
    icon: Blocks,
    subtitle: "Install local Kanna plugins that contribute UI surfaces and daemon behavior.",
  },
  {
    id: "providers",
    label: "Providers",
    icon: MessageSquareQuote,
    subtitle: "Manage the default chat provider and saved model defaults for Claude Code and Codex.",
  },
  {
    id: "models",
    label: "Models",
    icon: Cpu,
    subtitle: "Add, edit, and remove Claude and Codex models available in the model picker.",
  },
  {
    id: "subagents",
    label: "Subagents",
    icon: Bot,
    subtitle: "Define reusable agent personas. Mention them in chat with @agent/<name>.",
  },
  {
    id: "chatgpt",
    label: "ChatGPT",
    icon: Sparkles,
    subtitle: "Sign in with ChatGPT so agents can ask GPT for a second opinion on your plan.",
  },
  {
    id: "mcp-servers",
    label: "MCP servers",
    icon: Plug,
    subtitle: "Install custom MCP servers (stdio, http, sse, ws) and connect-test them.",
  },
  {
    id: "mcp-sources",
    label: "MCP sources",
    icon: Antenna,
    subtitle: "Bring messages from an MCP server, such as Zalo, into the Inbox by subscription or polling.",
  },
  {
    id: "remote-mcp",
    label: "Remote MCP",
    icon: Network,
    subtitle: "Let Claude, Codex and ChatGPT drive Kanna over MCP, with setup snippets for each client.",
  },
  {
    id: "service-bus",
    label: "Service bus",
    icon: Waypoints,
    subtitle: "Mirror Kanna's events into NATS JetStream, with an embedded or your own server.",
  },
  {
    id: "beacons",
    label: "Beacons",
    icon: Radio,
    subtitle: "Pair your own machines so the agent can read files and run approved commands there.",
  },
  {
    id: "snippets",
    label: "Text snippets",
    icon: Type,
    subtitle: "Define shortcuts that expand to full text in the chat composer with Tab.",
  },
  {
    id: "instructions",
    label: "Instructions",
    icon: MessageSquareQuote,
    subtitle: "Global instructions appended to every Claude and Codex turn (main + subagents).",
  },
  {
    id: "keybindings",
    label: "Keybindings",
    icon: Command,
    subtitle: "Edit global app shortcuts stored in the active keybindings file.",
  },
  {
    id: "changelog",
    label: "Changelog",
    icon: BookText,
    subtitle: "Release notes pulled from the public GitHub releases feed.",
  },
] as const
type SidebarItem = (typeof sidebarItems)[number]
type SidebarPageId = SidebarItem["id"]

const SETTINGS_PAGES: Record<SidebarPageId, ComponentType<{ state: KannaState }>> = {
  general: GeneralSettingsBranch,
  skills: SkillsSection,
  plugins: CliPluginPackagesSection,
  "kanna-plugins": KannaPluginsSettingsBranch,
  providers: ProvidersSettingsBranch,
  models: ModelsSettingsBranch,
  subagents: SubagentsSettingsBranch,
  chatgpt: ChatGptSettingsBranch,
  "mcp-servers": McpServersSettingsBranch,
  "mcp-sources": McpSourcesSettingsBranch,
  "remote-mcp": RemoteMcpSection,
  "service-bus": ServiceBusSection,
  beacons: BeaconsSettingsBranch,
  snippets: TextSnippetsSettingsBranch,
  instructions: GlobalInstructionsSection,
  keybindings: KeybindingsSection,
  changelog: ChangelogSettingsBranch,
}

export function resolveSettingsSectionId(sectionId: string | undefined): SidebarPageId | null {
  if (!sectionId) return null
  return sidebarItems.find((item) => item.id === sectionId)?.id ?? null
}

export function visibleSettingsSidebarItems(pluginsEnabled: boolean): readonly SidebarItem[] {
  if (pluginsEnabled) return sidebarItems
  return sidebarItems.filter((item) => item.id !== "kanna-plugins")
}

export interface SettingsNavGroup {
  label: string
  items: readonly SidebarItem[]
}

const SETTINGS_GROUPS: ReadonlyArray<{ label: string; ids: readonly SidebarPageId[] }> = [
  { label: "Workspace", ids: ["general", "keybindings", "changelog"] },
  { label: "Agents", ids: ["providers", "models", "subagents"] },
  { label: "Authoring", ids: ["skills", "snippets", "instructions"] },
  { label: "Extensions", ids: ["plugins", "kanna-plugins"] },
  { label: "Connections", ids: ["chatgpt", "mcp-servers", "mcp-sources", "remote-mcp", "service-bus", "beacons"] },
]

export function settingsNavGroups(pluginsEnabled: boolean): readonly SettingsNavGroup[] {
  const visible = visibleSettingsSidebarItems(pluginsEnabled)
  return SETTINGS_GROUPS.map((group) => ({
    label: group.label,
    items: group.ids.flatMap((id) => visible.filter((item) => item.id === id)),
  })).filter((group) => group.items.length > 0)
}

export function getKeybindingsSubtitle(filePathDisplay: string) {
  return `Edit global app shortcuts stored in ${filePathDisplay}.`
}

export function SettingsPage({ sectionId }: { sectionId?: string } = {}) {
  const navigate = useNavigate()
  const state = useOutletContext<KannaState>()
  const signingOut = usePendingAction(SIGN_OUT_KEY)
  const authEnabled = useAuthStatusStore((s) => s.authEnabled)
  const setAuthEnabled = useAuthStatusStore((s) => s.setAuthEnabled)
  const selectedPage = resolveSettingsSectionId(sectionId) ?? "general"
  const SelectedPage = SETTINGS_PAGES[selectedPage]
  const appSettingsLoading = useAppSettingsStore((s) => s.hydrationStatus === "loading" && s.settings === null)
  const isConnecting = state.connectionStatus === "connecting" || !state.localProjectsReady || appSettingsLoading
  const openingKeybindings = usePendingAction("keybindings.openEditor")
  const machineName = state.localProjects?.machine.displayName ?? "Unavailable"
  const projectCount = state.localProjects?.projects.length ?? 0
  const appVersion = APP_VERSION
  const updateSnapshot = state.updateSnapshot
  const keybindingsFilePathDisplay = useMemo(
    () => getResolvedKeybindings(state.keybindings).filePathDisplay || getKeybindingsFilePathDisplay(),
    [state.keybindings],
  )

  useEffect(() => {
    if (!sectionId) return
    if (resolveSettingsSectionId(sectionId)) return
    navigate("/settings/general", { replace: true })
  }, [navigate, sectionId])

  useEffect(() => {
    let cancelled = false

    runDetached("read auth status", fetchAuthStatus().then((result) => {
      if (cancelled) return
      setAuthEnabled(result.kind === "ok" && result.status.enabled === true)
    }))

    return () => {
      cancelled = true
    }
  }, [setAuthEnabled])

  const selectedSection = sidebarItems.find((item) => item.id === selectedPage) ?? sidebarItems[0]
  const kannaPluginsEnabled = useAppSettingsStore(selectPluginsEnabled)
  const navGroups = useMemo(() => settingsNavGroups(kannaPluginsEnabled), [kannaPluginsEnabled])
  const selectedSectionSubtitle =
    selectedPage === "keybindings"
      ? getKeybindingsSubtitle(keybindingsFilePathDisplay)
      : selectedSection.subtitle
  const showFooter = !isConnecting
  const trail = (go: WorkspaceNavigate): readonly WorkspaceCrumb[] => [
    { label: "Settings", icon: "gear", onSelect: () => go("/settings/general") },
    { label: selectedSection.label },
  ]

  return (
    <div className="relative flex h-full min-w-0 flex-1 flex-col bg-background">
      <PageTopBar trail={trail} />
      <div className="flex min-h-0 min-w-0 flex-1">
        <aside className={cn("hidden w-[213px] shrink-0 overflow-y-auto md:block", showFooter && "pb-[89px]")}>
          <div className="flex flex-col gap-[3px] px-[13px] pb-3">
            {navGroups.map((group, groupIndex) => (
              <div key={group.label} role="group" aria-labelledby={`settings-group-${group.label}`} className="flex flex-col gap-[3px]">
                <div id={`settings-group-${group.label}`} className={cn(RAIL_HEADING_CLASS, groupIndex === 0 && "mt-1")}>{group.label}</div>
            {group.items.map((item) => {
              const showUpdateBadge = item.id === "changelog" && updateSnapshot?.updateAvailable === true
              return (
                <button
                  key={item.label}
                  type="button"
                  aria-current={item.id === selectedPage ? "page" : undefined}
                  onClick={() => { navigate(`/settings/${item.id}`) }}
                  className={cn(RAIL_BUTTON_CLASS, "relative cursor-pointer", settingsNavTone(item.id === selectedPage))}
                >
                  {item.id === selectedPage ? (
                    <motion.span
                      layoutId="settings-nav-indicator"
                      className="absolute inset-0 rounded-[9px] bg-selected"
                      transition={{ type: "spring", ...MOTION_SPRING.indicator }}
                    />
                  ) : null}
                  <div className="relative flex min-w-0 flex-1 items-center gap-[11px]">
                    <item.icon aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />
                    <span className="min-w-0 truncate">{item.label}</span>
                    {showUpdateBadge ? (
                      <>
                        <CircleArrowUp className="ml-auto size-3.5 shrink-0 text-warning-text" aria-hidden="true" />
                        <span className="sr-only">Update available</span>
                      </>
                    ) : null}
                  </div>
                </button>
              )
            })}
              </div>
            ))}
            {authEnabled ? (
              <button
                type="button"
                onClick={() => runPendingAction(SIGN_OUT_KEY, state.handleSignOut)}
                disabled={signingOut}
                className={cn(RAIL_BUTTON_CLASS, settingsNavTone(false), "mt-[25px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50")}
              >
                <div className="flex min-w-0 items-center gap-[11px]">
                  {signingOut ? <Spinner className="h-4 w-4" /> : <LogOut aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />}
                  <span>{signingOut ? "Signing out..." : "Sign out"}</span>
                </div>
              </button>
            ) : null}
          </div>
        </aside>

        <div className="min-w-0 flex-1 overflow-y-auto">
          <div className="sticky top-0 z-20 border-b border-border bg-background px-[22px] pb-2 max-roomy:px-3 md:hidden">
            <div className="flex items-center gap-2">
              <Select value={selectedPage} onValueChange={(value) => { navigate(`/settings/${value}`) }}>
                <SelectTrigger className="h-11 min-w-0 flex-1" aria-label="Settings section">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {navGroups.map((group) => (
                    <SelectGroup key={group.label}>
                      <SelectLabel>{group.label}</SelectLabel>
                      {group.items.map((item) => (
                        <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
              {authEnabled ? (
                <button
                  type="button"
                  onClick={() => runPendingAction(SIGN_OUT_KEY, state.handleSignOut)}
                  disabled={signingOut}
                  className="flex min-h-11 shrink-0 items-center gap-2 rounded-[9px] border border-border bg-background px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {signingOut ? <Spinner className="h-4 w-4" /> : <LogOut className="h-4 w-4 shrink-0" />}
                  <span className="sr-only">{signingOut ? "Signing out..." : "Sign out"}</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="w-full px-[22px] pb-32 pt-6 max-roomy:px-3 md:pt-9">
            {isConnecting ? (
              <div className="flex min-h-[240px] items-center justify-center rounded-[14px] border border-card-border px-4 py-6 text-sm text-muted-foreground">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading machine settings…</span>
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-4xl kanna-settings-section-in" key={selectedPage}>
                <div className="pb-6">
                  <div className="flex min-h-[34px] items-center justify-between gap-[9px]">
                    <h1 className={PAGE_SECTION_TITLE_CLASS}>
                      {selectedSection.label}
                    </h1>
                    {selectedPage === "general" ? (
                      <SettingsHeaderButton
                        variant="outline"
                        onClick={() => { navigate("/settings/changelog") }}
                      >
                        Check for updates
                      </SettingsHeaderButton>
                    ) : null}
                    {selectedPage === "keybindings" ? (
                      <SettingsHeaderButton
                        onClick={() => runPendingAction("keybindings.openEditor", () => state.handleOpenExternalPath("open_editor", keybindingsFilePathDisplay))}
                        disabled={openingKeybindings}
                        aria-busy={openingKeybindings || undefined}
                        icon={openingKeybindings ? <Spinner className="h-4 w-4" /> : <Code className="h-4 w-4" />}
                      >
                        Open in {state.editorLabel}
                      </SettingsHeaderButton>
                    ) : null}
                  </div>
                  <div className={cn(PAGE_NOTE_CLASS, "mt-1 break-words")}>
                    {selectedSectionSubtitle}
                  </div>
                </div>

                <SelectedPage state={state} />
              </div>
            )}

            {state.commandError ? (
              <div className="mx-auto mt-4 flex max-w-4xl items-start gap-3 rounded-[9px] border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive-text">
                <Info className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>{state.commandError}</span>
              </div>
            ) : null}
          </div>

        </div>
      </div>


      {showFooter ? (
        <div className="absolute bottom-0 left-0 right-0 border-t border-border bg-background">
          <div className="px-6 py-[14.25px]">
            <div className="grid gap-3 text-xs text-muted-foreground grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="mb-1 tracking-wide text-xs text-muted-foreground/80">Machine</div>
                <div className="text-foreground/80">{machineName}</div>
              </div>
              <div className="hidden md:block">
                <div className="mb-1 tracking-wide text-xs text-muted-foreground/80">Connection</div>
                <div className="text-foreground/80">{state.connectionStatus}</div>
              </div>
              <div className="hidden md:block">
                <div className="mb-1 tracking-wide text-xs text-muted-foreground/80">Projects Indexed</div>
                <div className="text-foreground/80">{projectCount}</div>
              </div>
              <div>
                <div className="mb-1 tracking-wide text-xs text-muted-foreground/80">App Version</div>
                <div className="text-foreground/80">{appVersion}</div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
