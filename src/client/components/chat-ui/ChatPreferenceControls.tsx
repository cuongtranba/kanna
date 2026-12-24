import { useCallback, useMemo } from "react"
import { Brain, Gauge, ListTodo, Lock, LockOpen, Search, SquareMenu, SquareMinus } from "lucide-react"
import {
  ANTIGRAVITY_REASONING_OPTIONS,
  CLAUDE_CONTEXT_WINDOW_OPTIONS,
  CODEX_REASONING_OPTIONS,
  getClaudeModelEffortOptions,
  isEndpointProvider,
  type AgentProvider,
  type AntigravityModelOptions,
  type AntigravityReasoningEffort,
  type ClaudeContextWindow,
  type ClaudeModelOptions,
  type ClaudeReasoningEffort,
  type CodexModelOptions,
  type CodexReasoningEffort,
  type OpenRouterModelOptions,
  type ProviderCatalogEntry,
} from "#shared/types.ts"
import { useAppSettingsStore, selectCustomModels } from "#client/stores/appSettingsStore.ts"
import { cn } from "#client/lib/utils.ts"
import { Popover, PopoverContent, PopoverTrigger } from "#client/components/ui/popover.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { InputPopoverStore } from "#client/components/chat-ui/InputPopover.store.ts"
import { SearchableModelPopoverStore } from "#client/components/chat-ui/SearchableModelPopover.store.ts"
import { WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"

const NO_MODELS: ProviderCatalogEntry["models"] = []

const PICKER_TRIGGER_BASE_CLASS =
  "flex min-w-0 items-center gap-1.5 rounded-[9px] px-[9px] py-[7px] text-sm leading-[1.45] text-footer-text [&>svg]:shrink-0 [&>span]:whitespace-nowrap"
const PICKER_TRIGGER_DISABLED_CLASS = `${PICKER_TRIGGER_BASE_CLASS} opacity-70 cursor-default`
const PICKER_TRIGGER_CLASS = `${PICKER_TRIGGER_BASE_CLASS} cursor-pointer touch-manipulation transition-colors duration-150 hover:bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none`

const ENDPOINT_EMPTY_MESSAGE: Record<"openrouter" | "custom", string> = {
  openrouter: "Loading models… verify OpenRouter API key in Settings.",
  custom: "No models configured. Add an endpoint in Settings → Providers.",
}

export const PROVIDER_ICON_NAME: Record<AgentProvider, WorkspaceIconName> = {
  claude: "star",
  codex: "code",
  antigravity: "code",
  openrouter: "code",
  custom: "code",
}

const TRIGGER_ICON_CLASS = "size-[18px]"

const PROVIDER_CHEVRON_CLASS = "bg-no-repeat pr-[17px] [background-image:linear-gradient(45deg,transparent_50%,var(--chevron)_50%),linear-gradient(135deg,var(--chevron)_50%,transparent_50%)] [background-position:right_5px_center,right_0_center] [background-size:5px_5px]"

export function ProviderLabel({ current, labels, chevron }: { current: string; labels: readonly string[]; chevron: boolean }) {
  return (
    <span className={cn("grid min-w-0 w-[calc-size(max-content,round(up,size,1px))] text-left", chevron && PROVIDER_CHEVRON_CLASS)}>
      {[current, ...labels.filter((label) => label !== current)].map((label, index) => (
        <span key={label} aria-hidden={index === 0 ? undefined : true} className={cn("col-start-1 row-start-1 truncate", index > 0 && "invisible")}>{label}</span>
      ))}
    </span>
  )
}

function ModelIcon({ className }: { className?: string }) {
  return <WorkspaceIcon name="cube" className={className} />
}

export function PopoverMenuItem({
  onClick,
  selected,
  icon,
  label,
  description,
  disabled,
}: {
  onClick: () => void
  selected: boolean
  icon: React.ReactNode
  label: React.ReactNode
  description?: string
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-2 rounded-[9px] p-2 text-left transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none",
        selected ? "bg-selected" : "hover:bg-hover",
        disabled && "opacity-40 cursor-not-allowed"
      )}
    >
      {icon}
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {description ? <div className="text-xs text-muted-foreground">{description}</div> : null}
      </div>
    </button>
  )
}

export function InputPopover({
  trigger,
  triggerClassName,
  disabled = false,
  children,
}: {
  trigger: React.ReactNode
  triggerClassName?: string
  disabled?: boolean
  children: React.ReactNode | ((close: () => void) => React.ReactNode)
}) {
  if (disabled) {
    return (
      <button disabled className={cn(PICKER_TRIGGER_DISABLED_CLASS, triggerClassName)}>
        {trigger}
      </button>
    )
  }

  return (
    <InputPopoverStore.Provider init={undefined}>
      <InputPopoverContent trigger={trigger} triggerClassName={triggerClassName}>
        {children}
      </InputPopoverContent>
    </InputPopoverStore.Provider>
  )
}

function InputPopoverContent({
  trigger,
  triggerClassName,
  children,
}: {
  trigger: React.ReactNode
  triggerClassName?: string
  children: React.ReactNode | ((close: () => void) => React.ReactNode)
}) {
  const open = InputPopoverStore.useScopedStore((state) => state.open)
  const setOpen = InputPopoverStore.useScopedStore((state) => state.setOpen)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={cn(PICKER_TRIGGER_CLASS, triggerClassName)}>
          {trigger}
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="w-64 p-1">
        <div className="space-y-1">{typeof children === "function" ? children(() => setOpen(false)) : children}</div>
      </PopoverContent>
    </Popover>
  )
}

export interface SearchableModel {
  id: string
  label: string
  description?: string
}

interface SearchableModelPopoverProps {
  models: readonly SearchableModel[]
  selectedModel: string
  triggerLabel?: string
  triggerClassName?: string
  onSelect: (id: string) => void
  emptyMessage: string
}

export function SearchableModelPopover(props: SearchableModelPopoverProps) {
  return (
    <SearchableModelPopoverStore.Provider init={undefined}>
      <SearchableModelPopoverContent {...props} />
    </SearchableModelPopoverStore.Provider>
  )
}

function SearchableModelPopoverContent({
  models,
  selectedModel,
  triggerLabel,
  triggerClassName,
  onSelect,
  emptyMessage,
}: SearchableModelPopoverProps) {
  const open = SearchableModelPopoverStore.useScopedStore((state) => state.open)
  const query = SearchableModelPopoverStore.useScopedStore((state) => state.query)
  const setPopoverOpen = SearchableModelPopoverStore.useScopedStore((state) => state.setPopoverOpen)
  const setQuery = SearchableModelPopoverStore.useScopedStore((state) => state.setQuery)
  const closeAndClearQuery = SearchableModelPopoverStore.useScopedStore((state) => state.closeAndClearQuery)

  const handleSelectModel = useCallback((id: string) => {
    onSelect(id)
    closeAndClearQuery()
  }, [onSelect, closeAndClearQuery])

  const selectedLabel = triggerLabel ?? models.find((m) => m.id === selectedModel)?.label ?? selectedModel
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return models
    return models.filter((m) => m.id.toLowerCase().includes(q) || m.label.toLowerCase().includes(q))
  }, [models, query])

  let modelsContent: React.ReactNode
  if (models.length === 0) {
    modelsContent = (
      <div className="px-2 py-3 text-xs text-muted-foreground text-center">
        {emptyMessage}
      </div>
    )
  } else if (filtered.length === 0) {
    modelsContent = <div className="px-2 py-3 text-xs text-muted-foreground text-center">No matches</div>
  } else {
    modelsContent = filtered.map((candidate) => (
      <PopoverMenuItem
        key={candidate.id}
        onClick={() => handleSelectModel(candidate.id)}
        selected={selectedModel === candidate.id}
        icon={<ModelIcon className="size-4 text-muted-foreground" />}
        label={candidate.label}
        description={candidate.description ?? candidate.id}
      />
    ))
  }

  return (
    <Popover open={open} onOpenChange={setPopoverOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={cn(PICKER_TRIGGER_CLASS, triggerClassName)}>
          <ModelIcon className={TRIGGER_ICON_CLASS} />
          <span className="max-w-[200px] truncate">{selectedLabel}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="w-80 p-1">
        <div className="flex items-center gap-2 px-2 py-1.5 border-b border-border/50">
          <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search models..."
            autoFocus
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div className="max-h-72 overflow-y-auto py-1 space-y-1">
          {modelsContent}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export interface ModelLock {
  reason: string
}

export type ModelOptionChange =
  | { type: "claudeReasoningEffort"; effort: ClaudeReasoningEffort }
  | { type: "contextWindow"; contextWindow: ClaudeContextWindow }
  | { type: "codexReasoningEffort"; effort: CodexReasoningEffort }
  | { type: "antigravityReasoningEffort"; effort: AntigravityReasoningEffort }
  | { type: "fastMode"; fastMode: boolean }

interface EffortChoice {
  id: string
  label: string
  change: ModelOptionChange
}

function effortChoicesFor(
  provider: AgentProvider,
  model: string,
  customModels: Parameters<typeof getClaudeModelEffortOptions>[1],
): EffortChoice[] | null {
  if (provider === "claude") {
    return getClaudeModelEffortOptions(model, customModels).map((effort) => ({
      ...effort,
      change: { type: "claudeReasoningEffort", effort: effort.id },
    }))
  }
  if (provider === "codex") {
    return CODEX_REASONING_OPTIONS.map((effort) => ({
      ...effort,
      change: { type: "codexReasoningEffort", effort: effort.id },
    }))
  }
  if (provider === "antigravity") {
    return ANTIGRAVITY_REASONING_OPTIONS.map((effort) => ({
      ...effort,
      change: { type: "antigravityReasoningEffort", effort: effort.id },
    }))
  }
  return null
}

type ComposerControl = "effort" | "contextWindow" | "speed" | "planMode"

const COMPOSER_CONTROL_LABEL: Record<ComposerControl, string> = {
  effort: "effort",
  contextWindow: "context window",
  speed: "speed",
  planMode: "plan mode",
}

function composerControlsOf(
  provider: ProviderCatalogEntry,
  model: string,
  customModels: Parameters<typeof getClaudeModelEffortOptions>[1],
  planModeOffered: boolean,
): ComposerControl[] {
  const contextWindows = provider.models.find((candidate) => candidate.id === model)?.contextWindowOptions ?? []
  return [
    ...(effortChoicesFor(provider.id, model, customModels) ? ["effort" as const] : []),
    ...(provider.id === "claude" && contextWindows.length > 1 ? ["contextWindow" as const] : []),
    ...(provider.id === "codex" ? ["speed" as const] : []),
    ...(planModeOffered && provider.supportsPlanMode ? ["planMode" as const] : []),
  ]
}

function missingControlsHint(current: readonly ComposerControl[], next: readonly ComposerControl[]): string | undefined {
  const missing = current.filter((control) => !next.includes(control)).map((control) => COMPOSER_CONTROL_LABEL[control])
  const last = missing.at(-1)
  if (last === undefined) return undefined
  return missing.length === 1 ? `No ${last} choice` : `No ${missing.slice(0, -1).join(", ")} or ${last} choice`
}

interface ChatPreferenceControlsProps {
  availableProviders: ProviderCatalogEntry[]
  selectedProvider: AgentProvider
  showProviderPicker?: boolean
  model: string
  modelOptions: ClaudeModelOptions | CodexModelOptions | AntigravityModelOptions | OpenRouterModelOptions
  onProviderChange?: (provider: AgentProvider) => void
  onModelChange: (provider: AgentProvider, model: string) => void
  modelLock?: ModelLock | null
  onModelOptionChange: (change: ModelOptionChange) => void
  planMode?: boolean
  onPlanModeChange?: (planMode: boolean) => void
  includePlanMode?: boolean
  className?: string
}

export function ChatPreferenceControls({
  availableProviders,
  selectedProvider,
  showProviderPicker = true,
  model,
  modelOptions,
  onProviderChange,
  onModelChange,
  modelLock = null,
  onModelOptionChange,
  planMode = false,
  onPlanModeChange,
  includePlanMode = true,
  className,
}: ChatPreferenceControlsProps) {
  const customModels = useAppSettingsStore(selectCustomModels)
  const providerConfig = availableProviders.find((provider) => provider.id === selectedProvider) ?? availableProviders[0]
  const activeProvider = providerConfig?.id ?? selectedProvider
  const showPlanMode = includePlanMode && providerConfig?.supportsPlanMode && onPlanModeChange
  const claudeModelOptions = activeProvider === "claude" && "contextWindow" in modelOptions ? modelOptions : null
  const codexModelOptions = activeProvider === "codex" && "fastMode" in modelOptions ? modelOptions : null
  const providerModels = providerConfig?.models ?? NO_MODELS
  const contextWindowOptions = providerModels.find((candidate) => candidate.id === model)?.contextWindowOptions ?? []
  const selectedContextWindow = claudeModelOptions?.contextWindow ?? CLAUDE_CONTEXT_WINDOW_OPTIONS[0].id
  const ContextWindowIcon = selectedContextWindow === "1m" ? SquareMenu : SquareMinus
  const effortChoices = effortChoicesFor(activeProvider, model, customModels)
  const modelLabel = providerModels.find((candidate) => candidate.id === model)?.label ?? model
  const planModeOffered = includePlanMode && onPlanModeChange !== undefined
  const currentControls = providerConfig ? composerControlsOf(providerConfig, model, customModels, planModeOffered) : []
  const unlockedModelPicker = isEndpointProvider(activeProvider) ? (
    <SearchableModelPopover
      models={providerModels}
      selectedModel={model}
      onSelect={(id) => onModelChange(activeProvider, id)}
      emptyMessage={ENDPOINT_EMPTY_MESSAGE[activeProvider]}
    />
  ) : (
    <InputPopover
      trigger={(
        <>
          <ModelIcon className={TRIGGER_ICON_CLASS} />
          <span>{modelLabel}</span>
        </>
      )}
    >
      {(close) => providerModels.map((candidate) => {
        return (
          <PopoverMenuItem
            key={candidate.id}
            onClick={() => {
              onModelChange(activeProvider, candidate.id)
              close()
            }}
            selected={model === candidate.id}
            description={model === candidate.id || !providerConfig
              ? undefined
              : missingControlsHint(currentControls, composerControlsOf(providerConfig, candidate.id, customModels, planModeOffered))}
            icon={<ModelIcon className="size-4 text-muted-foreground" />}
            label={
              candidate.requirementHint
                ? (
                  <>
                    {candidate.label}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      {candidate.requirementHint}
                    </span>
                  </>
                )
                : candidate.label
            }
          />
        )
      })}
    </InputPopover>
  )

  return (
    <div className={cn("flex items-center gap-[5px] md:justify-center", !showProviderPicker && "[&>:first-child]:bg-secondary", className)}>
      {modelLock ? (
        <HoverHint label={modelLock.reason} side="top">
          <span aria-disabled="true" className={PICKER_TRIGGER_DISABLED_CLASS}>
            <Lock strokeWidth={1.7} className={TRIGGER_ICON_CLASS} />
            <span>{modelLabel}</span>
          </span>
        </HoverHint>
      ) : unlockedModelPicker}

      {effortChoices ? (
        <InputPopover
          trigger={(
            <>
              <Brain strokeWidth={1.7} className={TRIGGER_ICON_CLASS} />
              <span>{effortChoices.find((effort) => effort.id === modelOptions.reasoningEffort)?.label ?? modelOptions.reasoningEffort}</span>
            </>
          )}
        >
          {(close) => effortChoices.map((effort) => (
            <PopoverMenuItem
              key={effort.id}
              onClick={() => {
                onModelOptionChange(effort.change)
                close()
              }}
              selected={modelOptions.reasoningEffort === effort.id}
              icon={<Brain className="h-4 w-4 text-muted-foreground" />}
              label={effort.label}
            />
          ))}
        </InputPopover>
      ) : null}

      {activeProvider === "claude" && contextWindowOptions.length > 1 ? (
        <InputPopover
          trigger={(
            <>
              <ContextWindowIcon strokeWidth={1.7} className={TRIGGER_ICON_CLASS} />
              <span className="@max-[46rem]/composer:sr-only">{contextWindowOptions.find((option) => option.id === selectedContextWindow)?.label ?? selectedContextWindow}</span>
            </>
          )}
        >
          {(close) => contextWindowOptions.map((option) => (
            <PopoverMenuItem
              key={option.id}
                onClick={() => {
                  onModelOptionChange({ type: "contextWindow", contextWindow: option.id })
                  close()
                }}
                selected={selectedContextWindow === option.id}
                icon={option.id === "1m"
                  ? <SquareMenu className="h-4 w-4 text-muted-foreground" />
                  : <SquareMinus className="h-4 w-4 text-muted-foreground" />}
                label={option.label}
                description={option.id === "1m" ? "Expanded context window" : "Standard context window"}
              />
          ))}
        </InputPopover>
      ) : null}

      {activeProvider === "codex" ? (
        <InputPopover
          trigger={(
            <>
              {codexModelOptions?.fastMode
                ? <Gauge strokeWidth={1.7} className={TRIGGER_ICON_CLASS} />
                : <Gauge strokeWidth={1.7} className={cn(TRIGGER_ICON_CLASS, "-scale-x-100")} />}
              <span>{codexModelOptions?.fastMode ? "Fast Mode" : "Standard"}</span>
            </>
          )}
          triggerClassName={codexModelOptions?.fastMode ? "text-success-text" : undefined}
        >
          {(close) => (
            <>
              <PopoverMenuItem
                onClick={() => {
                  onModelOptionChange({ type: "fastMode", fastMode: false })
                  close()
                }}
                selected={!codexModelOptions?.fastMode}
                icon={<Gauge className="h-4 w-4 text-muted-foreground -scale-x-100" />}
                label="Standard"
              />
              <PopoverMenuItem
                onClick={() => {
                  onModelOptionChange({ type: "fastMode", fastMode: true })
                  close()
                }}
                selected={Boolean(codexModelOptions?.fastMode)}
                icon={<Gauge className="h-4 w-4 text-muted-foreground" />}
                label="Fast Mode"
              />
            </>
          )}
        </InputPopover>
      ) : null}

      {showPlanMode ? (
        <InputPopover
          trigger={(
            <>
              {planMode ? <ListTodo strokeWidth={1.7} className={TRIGGER_ICON_CLASS} /> : <LockOpen strokeWidth={1.7} className={TRIGGER_ICON_CLASS} />}
              <span className="@max-[46rem]/composer:sr-only">{planMode ? "Plan Mode" : "Full Access"}</span>
            </>
          )}
          triggerClassName={planMode ? "text-info-text" : undefined}
        >
          {(close) => (
            <>
              <PopoverMenuItem
                onClick={() => {
                  onPlanModeChange(false)
                  close()
                }}
                selected={!planMode}
                icon={<LockOpen className="h-4 w-4 text-muted-foreground" />}
                label="Full Access"
                description="Execution without approval"
              />
              <PopoverMenuItem
                onClick={() => {
                  onPlanModeChange(true)
                  close()
                }}
                selected={planMode}
                icon={<ListTodo className="h-4 w-4 text-muted-foreground" />}
                label="Plan Mode"
                description="Review a plan before execution"
              />
            </>
          )}
        </InputPopover>
      ) : null}

      {showProviderPicker ? (
        <InputPopover
          disabled={!onProviderChange}
          triggerClassName="bg-secondary"
          trigger={(
            <>
              <WorkspaceIcon name={PROVIDER_ICON_NAME[activeProvider]} className="text-claude" />
              <ProviderLabel current={providerConfig?.label ?? activeProvider} labels={availableProviders.map((provider) => provider.label)} chevron={Boolean(onProviderChange)} />
            </>
          )}
        >
          {(close) => availableProviders.map((provider) => {
            return (
              <PopoverMenuItem
                key={provider.id}
                onClick={() => {
                  onProviderChange?.(provider.id)
                  close()
                }}
                selected={activeProvider === provider.id}
                icon={<WorkspaceIcon name={PROVIDER_ICON_NAME[provider.id]} className="size-4 text-claude" />}
                label={provider.label}
                description={activeProvider === provider.id
                  ? undefined
                  : missingControlsHint(currentControls, composerControlsOf(provider, provider.defaultModel, customModels, planModeOffered))}
              />
            )
          })}
        </InputPopover>
      ) : null}
    </div>
  )
}
