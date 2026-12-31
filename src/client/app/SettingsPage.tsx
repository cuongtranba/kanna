import { useEffect, useMemo, type ComponentType } from "react"
import { motion } from "motion/react"
import { MOTION_SPRING } from "#client/lib/motion/index.ts"
import { fetchAuthStatus } from "#client/api/auth.ts"
import {
  Blocks,
  BookText,
  Bot,
  Brain,
  CircleArrowUp,
  Command,
  Code,
  Cpu,
  Loader2,
  MessageSquareQuote,
  Plug,
  Network,
  Radio,
  Server,
  Settings2,
  LogOut,
  Type,
  Antenna,
  Bell,
  type LucideIcon,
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
import { ChangelogSettingsBranch } from "#client/app/ChangelogSettingsBranch.tsx"
import { Notice } from "#client/components/ui/notice.tsx"
import { GeneralSettingsBranch } from "#client/app/GeneralSettingsBranch.tsx"
import { NotificationSettingsBranch } from "#client/app/NotificationSettingsBranch.tsx"
import { GlobalInstructionsSection } from "#client/app/GlobalInstructionsSection.tsx"
import { KannaPluginsSettingsBranch } from "#client/app/KannaPluginsSettingsBranch.tsx"
import { KeybindingsSection } from "#client/app/KeybindingsSection.tsx"
import { KANNA_PLUGINS_SECTION, RUN_ENVIRONMENTS_SECTION, SETTINGS_SECTIONS, resolveSettingsSectionId, settingsNavGroups, settingsSectionPath, visibleSettingsSidebarItems, type SettingsSectionId } from "#client/app/settingsSections.ts"
import { McpServersSettingsBranch } from "#client/app/McpServersSection.tsx"
import { MemorySettingsBranch } from "#client/app/MemorySettingsBranch.tsx"
import { McpSourcesSettingsBranch } from "#client/app/McpSourcesSection.tsx"
import { ModelsSettingsBranch } from "#client/app/ModelsSection.tsx"
import { ProvidersSettingsBranch } from "#client/app/ProvidersSettingsBranch.tsx"
import { RunEnvironmentsHeader, RunEnvironmentsSection } from "#client/app/run-environments/RunEnvironmentsSection.tsx"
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

const SECTION_ICONS: Record<SettingsSectionId, LucideIcon> = {
  general: Settings2,
  notifications: Bell,
  skills: BookText,
  plugins: Plug,
  [KANNA_PLUGINS_SECTION]: Blocks,
  providers: MessageSquareQuote,
  models: Cpu,
  subagents: Bot,
  [RUN_ENVIRONMENTS_SECTION]: Server,
  memory: Brain,
  "mcp-servers": Plug,
  "mcp-sources": Antenna,
  "remote-mcp": Network,
  beacons: Radio,
  snippets: Type,
  instructions: MessageSquareQuote,
  keybindings: Command,
  changelog: BookText,
}

const SETTINGS_PAGES: Record<SettingsSectionId, ComponentType<{ state: KannaState }>> = {
  general: GeneralSettingsBranch,
  notifications: NotificationSettingsBranch,
  skills: SkillsSection,
  plugins: CliPluginPackagesSection,
  [KANNA_PLUGINS_SECTION]: KannaPluginsSettingsBranch,
  providers: ProvidersSettingsBranch,
  models: ModelsSettingsBranch,
  subagents: SubagentsSettingsBranch,
  [RUN_ENVIRONMENTS_SECTION]: RunEnvironmentsSection,
  memory: MemorySettingsBranch,
  "mcp-servers": McpServersSettingsBranch,
  "mcp-sources": McpSourcesSettingsBranch,
  "remote-mcp": RemoteMcpSection,
  beacons: BeaconsSettingsBranch,
  snippets: TextSnippetsSettingsBranch,
  instructions: GlobalInstructionsSection,
  keybindings: KeybindingsSection,
  changelog: ChangelogSettingsBranch,
}

const SECTION_HEADERS: Partial<Record<SettingsSectionId, ComponentType<{ state: KannaState }>>> = {
  [RUN_ENVIRONMENTS_SECTION]: RunEnvironmentsHeader,
}

function SectionIcon({ id }: { id: SettingsSectionId }) {
  const Icon = SECTION_ICONS[id]
  return <Icon aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />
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
  const SelectedHeader = SECTION_HEADERS[selectedPage]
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

  const settingsLoaded = useAppSettingsStore((s) => s.settings !== null)
  const kannaPluginsEnabled = useAppSettingsStore(selectPluginsEnabled)
  const sectionOffered = visibleSettingsSidebarItems(kannaPluginsEnabled || !settingsLoaded).some((item) => item.id === sectionId)

  useEffect(() => {
    if (!sectionId || sectionOffered) return
    navigate(settingsSectionPath("general"), { replace: true })
  }, [navigate, sectionId, sectionOffered])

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

  const selectedSection = SETTINGS_SECTIONS.find((item) => item.id === selectedPage) ?? SETTINGS_SECTIONS[0]
  const navGroups = useMemo(() => settingsNavGroups(kannaPluginsEnabled), [kannaPluginsEnabled])
  const selectedSectionSubtitle =
    selectedPage === "keybindings"
      ? getKeybindingsSubtitle(keybindingsFilePathDisplay)
      : selectedSection.subtitle
  const showFooter = !isConnecting
  const trail = (go: WorkspaceNavigate): readonly WorkspaceCrumb[] => [
    { label: "Settings", icon: "gear", onSelect: () => go(settingsSectionPath("general")) },
    { label: selectedSection.label },
  ]

  return (
    <div className="relative flex h-full min-w-0 flex-1 flex-col bg-background">
      <PageTopBar trail={trail} />
      <div className="flex min-h-0 min-w-0 flex-1">
        <aside className="hidden w-[213px] shrink-0 overflow-y-auto md:block">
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
                  onClick={() => { navigate(settingsSectionPath(item.id)) }}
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
                    <SectionIcon id={item.id} />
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

          <div className="w-full px-[22px] pb-9 pt-6 max-roomy:px-3 md:pt-9">
            {isConnecting ? (
              <div className="flex min-h-[240px] items-center justify-center rounded-[14px] border border-card-border px-4 py-6 text-sm text-muted-foreground">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading machine settings…</span>
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-4xl kanna-settings-section-in" key={selectedPage}>
                {SelectedHeader ? <SelectedHeader state={state} /> : (
                <div className="pb-6">
                  <div className="flex min-h-[34px] items-center justify-between gap-[9px]">
                    <h1 className={PAGE_SECTION_TITLE_CLASS}>
                      {selectedSection.label}
                    </h1>
                    {selectedPage === "general" ? (
                      <SettingsHeaderButton
                        variant="outline"
                        onClick={() => { navigate(settingsSectionPath("changelog")) }}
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
                  <div className={cn(PAGE_NOTE_CLASS, "mt-1 max-w-[68ch] break-words")}>
                    {selectedSectionSubtitle}
                  </div>
                </div>
                )}

                <SelectedPage state={state} />
              </div>
            )}

            {state.commandError ? (
              <Notice tone="destructive" placement="inline" role="alert" title={state.commandError} className="mx-auto mt-4 max-w-4xl" />
            ) : null}
          </div>

          {showFooter ? (
            <SettingsFooter machineName={machineName} connectionStatus={state.connectionStatus} projectCount={projectCount} appVersion={appVersion} className="mt-6 md:hidden" />
          ) : null}
        </div>
      </div>


      {showFooter ? (
        <SettingsFooter machineName={machineName} connectionStatus={state.connectionStatus} projectCount={projectCount} appVersion={appVersion} className="shrink-0 max-md:hidden" />
      ) : null}
    </div>
  )
}

function SettingsFooter({ machineName, connectionStatus, projectCount, appVersion, className }: {
  machineName: string
  connectionStatus: string
  projectCount: number
  appVersion: string
  className: string
}) {
  return (
    <div data-settings-footer className={cn("border-t border-border bg-background", className)}>
      <div className="px-[22px] py-[14.25px] max-roomy:px-3">
        <div className="grid gap-3 text-xs text-muted-foreground grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0">
            <div className="mb-1 tracking-wide text-xs text-muted-foreground/80">Machine</div>
            <div className="break-words text-foreground/80">{machineName}</div>
          </div>
          <div className="hidden md:block">
            <div className="mb-1 tracking-wide text-xs text-muted-foreground/80">Connection</div>
            <div className="text-foreground/80">{connectionStatus}</div>
          </div>
          <div className="hidden md:block">
            <div className="mb-1 tracking-wide text-xs text-muted-foreground/80">Projects indexed</div>
            <div className="text-foreground/80">{projectCount}</div>
          </div>
          <div className="min-w-0">
            <div className="mb-1 tracking-wide text-xs text-muted-foreground/80">App version</div>
            <div className="break-words text-foreground/80">{appVersion}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
