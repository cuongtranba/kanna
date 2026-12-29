import { useEffect } from "react"
import { CLAUDE_IDLE_TIMEOUT_MS_BOUND } from "#shared/settings/bounds.ts"
import {
  effectiveWarmProcesses,
  LOCAL_ENVIRONMENT_ID,
  localEnvironmentOf,
  WARM_PROCESSES_BOUND,
  WARM_PROCESSES_DEFAULT,
} from "#shared/run-environments/settings.ts"
import {
  CLAUDE_AUTO_COMPACT_WINDOW_AUTO,
  CLAUDE_AUTO_COMPACT_WINDOW_CHOICES,
  type ClaudeAutoCompactWindow,
} from "#shared/settings/claude-auto-compact-window.ts"
import {
  resolvePreferredModel,
  CLAUDE_LIFECYCLE_DEFAULTS,
  isAgentProvider,
  type AgentProvider,
} from "#shared/types.ts"
import { ChatPreferenceControls } from "#client/components/chat-ui/ChatPreferenceControls.tsx"
import { OAuthTokenPoolCard } from "#client/components/chat-ui/OAuthTokenPoolCard.tsx"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { resolveNumberCommit } from "#client/lib/numberDraft.ts"
import { selectRunEnvironments, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { useGeneralSettingsStore } from "#client/stores/generalSettingsStore.ts"
import { useProvidersSectionStore } from "#client/stores/providersSectionStore.ts"
import { CustomProvidersSettingsBranch } from "#client/app/CustomProvidersSection.tsx"
import { PendingSegmentedControl } from "#client/app/PendingSegmentedControl.tsx"
import { QuickResponseRow } from "#client/app/QuickResponseRow.tsx"
import { SettingsNumberRow } from "#client/app/SettingsNumberRow.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useAppSettingsWriter } from "#client/app/useAppSettingsWriter.ts"
import { useProviderCatalog } from "#client/app/useProviderCatalog.ts"

const MIN_IDLE_MINUTES = Math.round(CLAUDE_IDLE_TIMEOUT_MS_BOUND.min / 60_000)
const MAX_IDLE_MINUTES = Math.round(CLAUDE_IDLE_TIMEOUT_MS_BOUND.max / 60_000)
const IDLE_MINUTES_RANGE = { min: MIN_IDLE_MINUTES, max: MAX_IDLE_MINUTES } as const
const DEFAULT_IDLE_MINUTES = Math.round(CLAUDE_LIFECYCLE_DEFAULTS.idleTimeoutMs / 60_000)

const offOnOptions = [
  { value: "disabled" as const, label: "Off" },
  { value: "enabled" as const, label: "On" },
]

function ClaudeCodeModeRow({ state }: { state: Pick<KannaState, "handleWriteAppSettings"> }) {
  const { writeAsync } = useAppSettingsWriter(state)
  const claudeCodeMode = useAppSettingsStore((s) => s.settings?.claudeCodeMode)
  return (
    <SettingsRow
      title="Code mode (experimental)"
      description="Let Claude batch many tool calls into one script. Applies to new Claude sessions; existing sessions keep the mode they started in."
    >
      <PendingSegmentedControl
        pendingKey="settings.claudeCodeMode"
        value={claudeCodeMode === false ? "disabled" : "enabled"}
        onValueChange={async (next) => {
          await writeAsync({ claudeCodeMode: next === "enabled" })
        }}
        options={offOnOptions}
        size="sm"
      />
    </SettingsRow>
  )
}

function WorkspaceBoundaryForNewProjectsRow({ state }: { state: Pick<KannaState, "handleWriteAppSettings"> }) {
  const { writeAsync } = useAppSettingsWriter(state)
  const workspaceBoundaryForNewProjects = useAppSettingsStore((s) => s.settings?.workspaceBoundaryForNewProjects)
  return (
    <SettingsRow
      title="Confine new projects to their folder"
      description="New projects start with the Workspace boundary: commands run in the Claude sandbox and edits outside the project are refused. On Linux this needs bubblewrap and socat; where the sandbox is missing, a new project gets full access. Existing projects keep their boundary and are changed from the project's Harness menu."
    >
      <PendingSegmentedControl
        pendingKey="settings.workspaceBoundaryForNewProjects"
        value={workspaceBoundaryForNewProjects === true ? "enabled" : "disabled"}
        onValueChange={async (next) => {
          await writeAsync({ workspaceBoundaryForNewProjects: next === "enabled" })
        }}
        options={offOnOptions}
        size="sm"
      />
    </SettingsRow>
  )
}

const AUTO_COMPACT_WINDOW_PENDING_KEY = "settings.claudeAutoCompactWindow"

const autoCompactWindowOptions = [
  { value: CLAUDE_AUTO_COMPACT_WINDOW_AUTO, label: "Auto (recommended)" },
  ...CLAUDE_AUTO_COMPACT_WINDOW_CHOICES.map((tokens) => ({
    value: String(tokens),
    label: tokens >= 1_000_000 ? `${tokens / 1_000_000}M` : `${tokens / 1_000}K`,
  })),
]

function autoCompactWindowFromOption(value: string): ClaudeAutoCompactWindow {
  return CLAUDE_AUTO_COMPACT_WINDOW_CHOICES.find((tokens) => String(tokens) === value) ?? CLAUDE_AUTO_COMPACT_WINDOW_AUTO
}

function ClaudeAutoCompactWindowRow({ state }: { state: Pick<KannaState, "handleWriteAppSettings"> }) {
  const { writeAsync } = useAppSettingsWriter(state)
  const autoCompactWindow = useAppSettingsStore((s) => s.settings?.claudeAutoCompactWindow)
  const pending = usePendingAction(AUTO_COMPACT_WINDOW_PENDING_KEY)
  return (
    <SettingsRow
      title="Auto-compact window"
      description="Claude compacts the conversation as it nears this size, or the model's maximum if smaller. Auto picks a window tuned for each model and is strongly recommended for cost and performance. Applies to new Claude sessions; existing sessions keep the window they started with."
    >
      <div className="inline-flex items-center gap-2" aria-busy={pending || undefined}>
        {pending ? <Spinner className="text-muted-foreground" /> : null}
        <Select
          value={String(autoCompactWindow ?? CLAUDE_AUTO_COMPACT_WINDOW_AUTO)}
          disabled={pending}
          onValueChange={(next) => runPendingAction(AUTO_COMPACT_WINDOW_PENDING_KEY, async () => {
            await writeAsync({ claudeAutoCompactWindow: autoCompactWindowFromOption(next) })
          })}
        >
          <SelectTrigger className="min-w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {autoCompactWindowOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
    </SettingsRow>
  )
}

function ClaudeLifecycleRows({ state }: { state: Pick<KannaState, "handleWriteAppSettings"> }) {
  const { write } = useAppSettingsWriter(state)
  const lifecycle = useAppSettingsStore((s) => s.settings?.claudeDriver.lifecycle)
  const setAppSettingsError = useGeneralSettingsStore((s) => s.setAppSettingsError)
  const idleMinutes = Math.round((lifecycle?.idleTimeoutMs ?? CLAUDE_LIFECYCLE_DEFAULTS.idleTimeoutMs) / 60_000)
  const localEnvironment = localEnvironmentOf(useAppSettingsStore(selectRunEnvironments))
  const warmProcesses = localEnvironment ? effectiveWarmProcesses(localEnvironment) : WARM_PROCESSES_DEFAULT
  const idleDraft = useProvidersSectionStore((s) => s.claudeIdleMinutesDraft)
  const setIdleDraft = useProvidersSectionStore((s) => s.setClaudeIdleMinutesDraft)
  const warmProcessesDraft = useProvidersSectionStore((s) => s.warmProcessesDraft)
  const setWarmProcessesDraft = useProvidersSectionStore((s) => s.setWarmProcessesDraft)

  useEffect(() => {
    setIdleDraft(String(idleMinutes))
  }, [idleMinutes, setIdleDraft])

  useEffect(() => {
    setWarmProcessesDraft(String(warmProcesses))
  }, [warmProcesses, setWarmProcessesDraft])

  function commitIdleMinutes() {
    const result = resolveNumberCommit(idleDraft, idleMinutes, IDLE_MINUTES_RANGE)
    if (result.kind !== "write") {
      setIdleDraft(String(idleMinutes))
      if (result.kind === "invalid") {
        setAppSettingsError(`Idle timeout must be between ${MIN_IDLE_MINUTES} and ${MAX_IDLE_MINUTES} minutes.`)
      }
      return
    }
    write({ claudeDriver: { lifecycle: { idleTimeoutMs: result.value * 60_000 } } })
  }

  function commitWarmProcesses() {
    const result = resolveNumberCommit(warmProcessesDraft, warmProcesses, WARM_PROCESSES_BOUND)
    if (result.kind !== "write") {
      setWarmProcessesDraft(String(warmProcesses))
      if (result.kind === "invalid") {
        setAppSettingsError(`Warm processes must be ${WARM_PROCESSES_BOUND.min} or more.`)
      }
      return
    }
    write({ runEnvironments: { update: { id: LOCAL_ENVIRONMENT_ID, patch: { warmProcesses: result.value } } } })
  }

  return (
    <>
      <SettingsNumberRow
        title="Claude session idle timeout"
        description="Stop a Claude session after this many minutes without user activity. Lower values free memory sooner; higher values keep cold-start latency low."
        min={MIN_IDLE_MINUTES}
        max={MAX_IDLE_MINUTES}
        step={1}
        value={idleDraft}
        onValueChange={setIdleDraft}
        onCommit={commitIdleMinutes}
        hint={`${MIN_IDLE_MINUTES}–${MAX_IDLE_MINUTES} min · default ${DEFAULT_IDLE_MINUTES}`}
      />
      <SettingsNumberRow
        title="Warm processes"
        description="Claude processes kept in memory, working or idle, so the next message starts fast. Never fewer than the run slots."
        min={WARM_PROCESSES_BOUND.min}
        step={1}
        value={warmProcessesDraft}
        onValueChange={setWarmProcessesDraft}
        onCommit={commitWarmProcesses}
        hint={`${WARM_PROCESSES_BOUND.min} or more · default ${WARM_PROCESSES_DEFAULT}`}
      />
    </>
  )
}

function ProviderDefaultRows({ state }: { state: Pick<KannaState, "handleWriteAppSettings"> }) {
  const { write } = useAppSettingsWriter(state)
  const mergedProviders = useProviderCatalog()
  const defaultProvider = useChatPreferencesStore((store) => store.defaultProvider)
  const providerDefaults = useChatPreferencesStore((store) => store.providerDefaults)
  const setDefaultProvider = useChatPreferencesStore((store) => store.setDefaultProvider)
  const setProviderDefaultModel = useChatPreferencesStore((store) => store.setProviderDefaultModel)
  const setProviderDefaultModelOptions = useChatPreferencesStore((store) => store.setProviderDefaultModelOptions)
  const setProviderDefaultPlanMode = useChatPreferencesStore((store) => store.setProviderDefaultPlanMode)

  function handleDefaultProviderChange(nextValue: "last_used" | AgentProvider) {
    setDefaultProvider(nextValue)
    write({ defaultProvider: nextValue })
  }

  function handleModelChange(provider: AgentProvider, model: string) {
    setProviderDefaultModel(provider, model)
    write({ providerDefaults: { [provider]: { model } } })
  }

  function handleModelOptionsChange(
    provider: AgentProvider,
    modelOptions: Partial<typeof providerDefaults[typeof provider]["modelOptions"]>
  ) {
    setProviderDefaultModelOptions(provider, modelOptions)
    write({ providerDefaults: { [provider]: { modelOptions } } })
  }

  function handlePlanModeChange(provider: AgentProvider, planMode: boolean) {
    setProviderDefaultPlanMode(provider, planMode)
    write({ providerDefaults: { [provider]: { planMode } } })
  }

  return (
    <>
      <SettingsRow
        title="Default provider"
        description="The default harness used for new chats before a provider is locked by an existing session."
      >
        <Select
          value={defaultProvider}
          onValueChange={(value) => { if (value === "last_used" || isAgentProvider(value)) handleDefaultProviderChange(value) }}
        >
          <SelectTrigger className="min-w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="last_used">
                Last used
              </SelectItem>
              {mergedProviders.map((provider) => (
                <SelectItem key={provider.id} value={provider.id}>
                  {provider.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </SettingsRow>

      <CustomProvidersSettingsBranch state={state} />

      <SettingsRow
        title="Claude Code defaults"
        description="Saved defaults when using Claude Code."
        alignStart
      >
        <div className="max-w-[420px]">
          <ChatPreferenceControls
            availableProviders={mergedProviders}
            selectedProvider="claude"
            model={resolvePreferredModel("claude", providerDefaults.claude.model, mergedProviders)}
            modelOptions={providerDefaults.claude.modelOptions}
            onModelChange={(_, model) => {
              handleModelChange("claude", model)
            }}
            onModelOptionChange={(change) => {
              if (change.type === "claudeReasoningEffort") {
                handleModelOptionsChange("claude", { reasoningEffort: change.effort })
              } else if (change.type === "contextWindow") {
                handleModelOptionsChange("claude", { contextWindow: change.contextWindow })
              }
            }}
            planMode={providerDefaults.claude.planMode}
            onPlanModeChange={(planMode) => handlePlanModeChange("claude", planMode)}
            includePlanMode
            className="justify-start flex-wrap"
          />
        </div>
      </SettingsRow>

      <SettingsRow
        title="Codex defaults"
        description="Saved defaults when using Codex."
        alignStart
      >
        <div className="max-w-[420px]">
          <ChatPreferenceControls
            availableProviders={mergedProviders}
            selectedProvider="codex"
            model={resolvePreferredModel("codex", providerDefaults.codex.model, mergedProviders)}
            modelOptions={providerDefaults.codex.modelOptions}
            onModelChange={(_, model) => {
              handleModelChange("codex", model)
            }}
            onModelOptionChange={(change) => {
              if (change.type === "codexReasoningEffort") {
                handleModelOptionsChange("codex", { reasoningEffort: change.effort })
              } else if (change.type === "fastMode") {
                handleModelOptionsChange("codex", { fastMode: change.fastMode })
              }
            }}
            planMode={providerDefaults.codex.planMode}
            onPlanModeChange={(planMode) => handlePlanModeChange("codex", planMode)}
            includePlanMode
            className="justify-start flex-wrap"
          />
        </div>
      </SettingsRow>

      <SettingsRow
        title="Antigravity defaults"
        description="Saved defaults when using Antigravity."
        alignStart
      >
        <div className="max-w-[420px]">
          <ChatPreferenceControls
            availableProviders={mergedProviders}
            selectedProvider="antigravity"
            model={providerDefaults.antigravity.model}
            modelOptions={providerDefaults.antigravity.modelOptions}
            onModelChange={(_, model) => {
              handleModelChange("antigravity", model)
            }}
            onModelOptionChange={(change) => {
              if (change.type === "antigravityReasoningEffort") {
                handleModelOptionsChange("antigravity", { reasoningEffort: change.effort })
              }
            }}
            planMode={providerDefaults.antigravity.planMode}
            onPlanModeChange={(planMode) => handlePlanModeChange("antigravity", planMode)}
            includePlanMode
            className="justify-start flex-wrap"
          />
        </div>
      </SettingsRow>
    </>
  )
}

export function ProvidersSettingsBranch({ state }: { state: KannaState }) {
  const claudeAuth = useAppSettingsStore((s) => s.settings?.claudeAuth)
  return (
    <div className="border-b border-border">
      <SettingsRow
        title="Claude tokens"
        description="Manage Claude OAuth tokens and Anthropic API keys. Kanna switches automatically when one hits its rate limit."
        bordered={false}
        alignStart
      >
        <div className="w-full md:w-[420px]">
          <OAuthTokenPoolCard
            tokens={claudeAuth?.tokens ?? []}
            concurrencyDefault={claudeAuth?.concurrencyDefault ?? 1}
            onWrite={(patch) => state.handleWriteAppSettings({ claudeAuth: patch }, { type: "appSettings.setClaudeAuth", patch })}
            onTest={(token, baseUrl) => state.socket.command({ type: "appSettings.testOAuthToken", token, baseUrl })}
          />
        </div>
      </SettingsRow>

      <ClaudeCodeModeRow state={state} />
      <WorkspaceBoundaryForNewProjectsRow state={state} />
      <ClaudeAutoCompactWindowRow state={state} />
      <ClaudeLifecycleRows state={state} />
      <ProviderDefaultRows state={state} />
      <QuickResponseRow state={state} />
    </div>
  )
}
