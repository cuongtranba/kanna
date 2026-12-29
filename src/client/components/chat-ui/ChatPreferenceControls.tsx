import { useMemo } from "react"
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
import { ModelPickerStore } from "#client/components/chat-ui/ModelPicker.store.ts"
import { ProviderIcon } from "#client/components/workspace/ProviderIcon.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { withScopedStore } from "#client/lib/createScopedStore.tsx"

const NO_MODELS: ProviderCatalogEntry["models"] = []

const PICKER_TRIGGER_BASE_CLASS =
  "flex min-w-0 items-center gap-1.5 rounded-[9px] px-[9px] py-[7px] text-sm leading-[1.45] text-footer-text [&>svg]:shrink-0 [&>span]:whitespace-nowrap"
const PICKER_TRIGGER_DISABLED_CLASS = `${PICKER_TRIGGER_BASE_CLASS} opacity-70 cursor-default`
const PICKER_TRIGGER_CLASS = `${PICKER_TRIGGER_BASE_CLASS} cursor-pointer touch-manipulation transition-colors duration-150 hover:bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none`

const ENDPOINT_EMPTY_MESSAGE: Record<"openrouter" | "custom", string> = {
  openrouter: "Loading models… verify OpenRouter API key in Settings.",
  custom: "No models configured. Add an endpoint in Settings → Providers.",
}

const TRIGGER_ICON_CLASS = "size-[18px]"

export const PICKER_CHEVRON_CLASS = "bg-no-repeat pr-[17px] [background-image:linear-gradient(45deg,transparent_50%,var(--chevron)_50%),linear-gradient(135deg,var(--chevron)_50%,transparent_50%)] [background-position:right_5px_center,right_0_center] [background-size:5px_5px]"

export function modelLabelOf(provider: ProviderCatalogEntry | undefined, model: string): string {
  return provider?.models.find((candidate) => candidate.id === model)?.label ?? model
}

export function ProviderModelLabel({ provider, label, chevron }: { provider: AgentProvider; label: string; chevron: boolean }) {
  return (
    <>
      <ProviderIcon provider={provider} />
      <span className={cn("min-w-0 w-[calc-size(max-content,round(up,size,1px))] max-w-[220px] truncate text-left", chevron && PICKER_CHEVRON_CLASS)}>{label}</span>
    </>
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
      <button disabled className={cn(PICKER_TRIGGER_DISABLED_CLASS, "shrink-0", triggerClassName)}>
        {trigger}
      </button>
    )
  }

  return (
    <InputPopoverStore.Provider init={false}>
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
  const open = InputPopoverStore.useScopedStore((state) => state.value)
  const setOpen = InputPopoverStore.useScopedStore((state) => state.set)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={cn(PICKER_TRIGGER_CLASS, "shrink-0", triggerClassName)}>
          {trigger}
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="w-64 p-1">
        <div className="space-y-1">{typeof children === "function" ? children(() => setOpen(false)) : children}</div>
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

function PickerSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <div aria-hidden="true" className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">{label}</div>
      <div className="space-y-1">{children}</div>
    </div>
  )
}

interface ModelPickerProps {
  providers: readonly ProviderCatalogEntry[]
  provider: ProviderCatalogEntry | undefined
  activeProvider: AgentProvider
  model: string
  controlsOf: (provider: ProviderCatalogEntry, model: string) => ComposerControl[]
  onProviderChange?: (provider: AgentProvider) => void
  onModelChange: (provider: AgentProvider, model: string) => void
}

const ModelPicker = withScopedStore(ModelPickerStore, ModelPickerContent)

function ModelPickerContent({ providers, provider, activeProvider, model, controlsOf, onProviderChange, onModelChange }: ModelPickerProps) {
  const open = ModelPickerStore.useScopedStore((state) => state.open)
  const query = ModelPickerStore.useScopedStore((state) => state.query)
  const setPopoverOpen = ModelPickerStore.useScopedStore((state) => state.setPopoverOpen)
  const setQuery = ModelPickerStore.useScopedStore((state) => state.setQuery)
  const closeAndClearQuery = ModelPickerStore.useScopedStore((state) => state.closeAndClearQuery)

  const models = provider?.models ?? NO_MODELS
  const searchable = isEndpointProvider(activeProvider)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return models
    return models.filter((candidate) => candidate.id.toLowerCase().includes(q) || candidate.label.toLowerCase().includes(q))
  }, [models, query])
  const label = modelLabelOf(provider, model)
  const current = provider ? controlsOf(provider, model) : []

  function chooseProvider(next: AgentProvider) {
    setQuery("")
    onProviderChange?.(next)
  }

  function chooseModel(next: string) {
    onModelChange(activeProvider, next)
    closeAndClearQuery()
  }

  function describe(candidate: ProviderCatalogEntry["models"][number]): string | undefined {
    if (searchable) return candidate.id
    if (!provider || candidate.id === model) return undefined
    return missingControlsHint(current, controlsOf(provider, candidate.id))
  }

  return (
    <Popover open={open} onOpenChange={setPopoverOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`${label}, ${provider?.label ?? activeProvider}`} className={cn(PICKER_TRIGGER_CLASS, "bg-secondary")}>
          <ProviderModelLabel provider={activeProvider} label={label} chevron />
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="max-h-[min(var(--radix-popover-content-available-height),32rem)] w-72 space-y-1 overflow-y-auto p-1">
        {onProviderChange ? (
          <PickerSection label="Provider">
            {providers.map((candidate) => (
              <PopoverMenuItem
                key={candidate.id}
                onClick={() => chooseProvider(candidate.id)}
                selected={activeProvider === candidate.id}
                icon={<ProviderIcon provider={candidate.id} className="size-4" />}
                label={candidate.label}
                description={activeProvider === candidate.id
                  ? undefined
                  : missingControlsHint(current, controlsOf(candidate, candidate.defaultModel))}
              />
            ))}
          </PickerSection>
        ) : null}
        <PickerSection label="Model">
          {searchable ? (
            <div className="sticky -top-1 flex items-center gap-2 border-b border-border/50 bg-popover px-2 py-1.5">
              <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search models..."
                autoFocus
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
          ) : null}
          {filtered.length === 0 ? (
            <div className="px-2 py-3 text-xs text-muted-foreground text-center">
              {models.length === 0 && isEndpointProvider(activeProvider) ? ENDPOINT_EMPTY_MESSAGE[activeProvider] : "No matches"}
            </div>
          ) : filtered.map((candidate) => (
            <PopoverMenuItem
              key={candidate.id}
              onClick={() => chooseModel(candidate.id)}
              selected={model === candidate.id}
              description={describe(candidate)}
              icon={<ModelIcon className="size-4 text-muted-foreground" />}
              label={candidate.requirementHint ? (
                <>
                  {candidate.label}{" "}
                  <span className="text-xs font-normal text-muted-foreground">{candidate.requirementHint}</span>
                </>
              ) : candidate.label}
            />
          ))}
        </PickerSection>
      </PopoverContent>
    </Popover>
  )
}

interface ChatPreferenceControlsProps {
  availableProviders: readonly ProviderCatalogEntry[]
  selectedProvider: AgentProvider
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
  children?: React.ReactNode
}

export function ChatPreferenceControls({
  availableProviders,
  selectedProvider,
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
  children,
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
  const planModeOffered = includePlanMode && onPlanModeChange !== undefined

  return (
    <div className={cn("flex min-w-0 items-center gap-[5px] md:justify-center", className)}>
      {modelLock ? (
        <HoverHint label={modelLock.reason} side="top">
          <span aria-disabled="true" className={cn(PICKER_TRIGGER_DISABLED_CLASS, "bg-secondary")}>
            <ProviderModelLabel provider={activeProvider} label={modelLabelOf(providerConfig, model)} chevron={false} />
            <Lock strokeWidth={1.7} className="size-4" />
          </span>
        </HoverHint>
      ) : (
        <ModelPicker
          providers={availableProviders}
          provider={providerConfig}
          activeProvider={activeProvider}
          model={model}
          controlsOf={(candidate, candidateModel) => composerControlsOf(candidate, candidateModel, customModels, planModeOffered)}
          onProviderChange={onProviderChange}
          onModelChange={onModelChange}
        />
      )}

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
              <span>{codexModelOptions?.fastMode ? "Fast mode" : "Standard"}</span>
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
                label="Fast mode"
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
              <span className="@max-[46rem]/composer:sr-only">{planMode ? "Plan mode" : "Full access"}</span>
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
                label="Full access"
                description="Execution without approval"
              />
              <PopoverMenuItem
                onClick={() => {
                  onPlanModeChange(true)
                  close()
                }}
                selected={planMode}
                icon={<ListTodo className="h-4 w-4 text-muted-foreground" />}
                label="Plan mode"
                description="Review a plan before execution"
              />
            </>
          )}
        </InputPopover>
      ) : null}

      {children}
    </div>
  )
}
