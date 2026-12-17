import { useCallback, useMemo, type ComponentType, type SVGProps } from "react"
import { Box, Brain, Gauge, ListTodo, Lock, LockOpen, Search, Server, Sparkles, SquareMenu, SquareMinus } from "lucide-react"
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
} from "../../../shared/types"
import { useAppSettingsStore, selectCustomModels } from "../../stores/appSettingsStore"
import { cn } from "../../lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover"
import { HoverHint } from "../ui/truncated-text"
import { InputPopoverStore } from "./InputPopover.store"
import { SearchableModelPopoverStore } from "./SearchableModelPopover.store"

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>

const NO_MODELS: ProviderCatalogEntry["models"] = []

const PICKER_TRIGGER_BASE_CLASS =
  "flex min-h-[36px] items-center gap-1.5 px-2 py-1 text-sm rounded-md text-muted-foreground [&>svg]:shrink-0 [&>span]:whitespace-nowrap"
const PICKER_TRIGGER_DISABLED_CLASS = `${PICKER_TRIGGER_BASE_CLASS} opacity-70 cursor-default`
const PICKER_TRIGGER_CLASS = `${PICKER_TRIGGER_BASE_CLASS} cursor-pointer touch-manipulation transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`

const ENDPOINT_EMPTY_MESSAGE: Record<"openrouter" | "custom", string> = {
  openrouter: "Loading models… verify OpenRouter API key in Settings.",
  custom: "No models configured. Add an endpoint in Settings → Providers.",
}

function AnthropicIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("shrink-0", className)}
      {...props}
    >
      <path d="M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z" />
    </svg>
  )
}

function OpenAIIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 158.7128 157.296"
      fill="currentColor"
      aria-hidden="true"
      className={cn("shrink-0", className)}
      {...props}
    >
      <path d="M60.8734 57.2556V42.3124c0-1.2586.4722-2.2029 1.5728-2.8314l30.0443-17.3023c4.0899-2.3593 8.9662-3.4599 13.9988-3.4599 18.8759 0 30.8307 14.6289 30.8307 30.2006 0 1.1007 0 2.3593-.158 3.6178l-31.1446-18.2467c-1.8872-1.1006-3.7754-1.1006-5.6629 0L60.8734 57.2556Zm70.1542 58.2005V79.7487c0-2.2028-.9446-3.7756-2.8318-4.8763l-39.481-22.9651 12.8982-7.3934c1.1007-.6285 2.0453-.6285 3.1458 0l30.0441 17.3024c8.6523 5.0341 14.4708 15.7296 14.4708 26.1107 0 11.9539-7.0769 22.965-18.2461 27.527ZM51.593 83.9964l-12.8982-7.5497c-1.1007-.6285-1.5728-1.5728-1.5728-2.8314V39.0105c0-16.8303 12.8982-29.5722 30.3585-29.5722 6.607 0 12.7403 2.2029 17.9324 6.1349l-30.987 17.9324c-1.8871 1.1007-2.8314 2.6735-2.8314 4.8764v45.6159ZM79.3562 100.0403 60.8733 89.6592V67.6383l18.4829-10.3811 18.4812 10.3811v22.0209l-18.4812 10.3811Zm11.8757 47.8188c-6.607 0-12.7403-2.2031-17.9324-6.1344l30.9866-17.9333c1.8872-1.1005 2.8318-2.6728 2.8318-4.8759v-45.616l13.0564 7.5498c1.1005.6285 1.5723 1.5728 1.5723 2.8314v34.6051c0 16.8297-13.0564 29.5723-30.5147 29.5723ZM53.9522 112.7822 23.9079 95.4798c-8.652-5.0343-14.471-15.7296-14.471-26.1107 0-12.1119 7.2356-22.9652 18.403-27.5272v35.8634c0 2.2028.9443 3.7756 2.8314 4.8763l39.3248 22.8068-12.8982 7.3938c-1.1007.6287-2.045.6287-3.1456 0ZM52.2229 138.5791c-17.7745 0-30.8306-13.3713-30.8306-29.8871 0-1.2585.1578-2.5169.3143-3.7754l30.987 17.9323c1.8871 1.1005 3.7757 1.1005 5.6628 0l39.4811-22.807v14.9435c0 1.2585-.4721 2.2021-1.5728 2.8308l-30.0443 17.3025c-4.0898 2.359-8.9662 3.4605-13.9989 3.4605h.0014ZM91.2319 157.296c19.0327 0 34.9188-13.5272 38.5383-31.4594 17.6164-4.562 28.9425-21.0779 28.9425-37.908 0-11.0112-4.719-21.7066-13.2133-29.4143.7867-3.3035 1.2595-6.607 1.2595-9.909 0-22.4929-18.2471-39.3247-39.3251-39.3247-4.2461 0-8.3363.6285-12.4262 2.045-7.0792-6.9213-16.8318-11.3254-27.5271-11.3254-19.0331 0-34.9191 13.5268-38.5384 31.4591C11.3255 36.0212 0 52.5373 0 69.3675c0 11.0112 4.7184 21.7065 13.2125 29.4142-.7865 3.3035-1.2586 6.6067-1.2586 9.9092 0 22.4923 18.2466 39.3241 39.3248 39.3241 4.2462 0 8.3362-.6277 12.426-2.0441 7.0776 6.921 16.8302 11.3251 27.5271 11.3251Z" />
    </svg>
  )
}

function OpenRouterIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("shrink-0", className)}
      {...props}
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M6.3 6.3a8 8 0 1 0 11.4 11.4" />
      <path d="M17.7 6.3a8 8 0 0 1 0 11.4" />
      <path d="M2 12h4" />
      <path d="M18 12h4" />
    </svg>
  )
}

export const PROVIDER_ICONS: Record<AgentProvider, IconComponent> = {
  claude: AnthropicIcon,
  codex: OpenAIIcon,
  antigravity: Sparkles,
  openrouter: OpenRouterIcon,
  custom: Server,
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
        "w-full flex items-center gap-2 p-2 border border-border/0 rounded-lg text-left transition-opacity",
        selected ? "bg-muted border-border" : "hover:opacity-60",
        disabled && "opacity-40 cursor-not-allowed"
      )}
    >
      {icon}
      <div>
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

function SearchableModelPopover({
  models,
  selectedModel,
  onSelect,
  ModelIcon,
  emptyMessage,
}: {
  models: readonly { id: string; label: string }[]
  selectedModel: string
  onSelect: (id: string) => void
  ModelIcon: IconComponent
  emptyMessage: string
}) {
  return (
    <SearchableModelPopoverStore.Provider init={undefined}>
      <SearchableModelPopoverContent
        models={models}
        selectedModel={selectedModel}
        onSelect={onSelect}
        ModelIcon={ModelIcon}
        emptyMessage={emptyMessage}
      />
    </SearchableModelPopoverStore.Provider>
  )
}

function SearchableModelPopoverContent({
  models,
  selectedModel,
  onSelect,
  ModelIcon,
  emptyMessage,
}: {
  models: readonly { id: string; label: string }[]
  selectedModel: string
  onSelect: (id: string) => void
  ModelIcon: IconComponent
  emptyMessage: string
}) {
  const open = SearchableModelPopoverStore.useScopedStore((state) => state.open)
  const query = SearchableModelPopoverStore.useScopedStore((state) => state.query)
  const setPopoverOpen = SearchableModelPopoverStore.useScopedStore((state) => state.setPopoverOpen)
  const setQuery = SearchableModelPopoverStore.useScopedStore((state) => state.setQuery)
  const closeAndClearQuery = SearchableModelPopoverStore.useScopedStore((state) => state.closeAndClearQuery)

  const handleSelectModel = useCallback((id: string) => {
    onSelect(id)
    closeAndClearQuery()
  }, [onSelect, closeAndClearQuery])

  const selectedLabel = models.find((m) => m.id === selectedModel)?.label ?? selectedModel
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
        icon={<Box className="h-4 w-4 text-muted-foreground" />}
        label={candidate.label}
        description={candidate.id}
      />
    ))
  }

  return (
    <Popover open={open} onOpenChange={setPopoverOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={PICKER_TRIGGER_CLASS}>
          <ModelIcon className="h-3.5 w-3.5" />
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
  const ProviderIcon = PROVIDER_ICONS[activeProvider]
  const ModelIcon = Box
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
      ModelIcon={ModelIcon}
      emptyMessage={ENDPOINT_EMPTY_MESSAGE[activeProvider]}
    />
  ) : (
    <InputPopover
      trigger={(
        <>
          <ModelIcon className="h-3.5 w-3.5" />
          <span>{modelLabel}</span>
        </>
      )}
    >
      {(close) => providerModels.map((candidate) => {
        const Icon = Box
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
            icon={<Icon className="h-4 w-4 text-muted-foreground" />}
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
    <div className={cn("flex md:justify-center items-center gap-0.5", className)}>
      {showProviderPicker ? (
        <InputPopover
          disabled={!onProviderChange}
          trigger={(
            <>
              <ProviderIcon className="h-3.5 w-3.5" />
              <span>{providerConfig?.label ?? activeProvider}</span>
            </>
          )}
        >
          {(close) => availableProviders.map((provider) => {
            const Icon = PROVIDER_ICONS[provider.id]
            return (
              <PopoverMenuItem
                key={provider.id}
                onClick={() => {
                  onProviderChange?.(provider.id)
                  close()
                }}
                selected={activeProvider === provider.id}
                icon={<Icon className="h-4 w-4 text-muted-foreground" />}
                label={provider.label}
                description={activeProvider === provider.id
                  ? undefined
                  : missingControlsHint(currentControls, composerControlsOf(provider, provider.defaultModel, customModels, planModeOffered))}
              />
            )
          })}
        </InputPopover>
      ) : null}

      {modelLock ? (
        <HoverHint label={modelLock.reason} side="top">
          <span aria-disabled="true" className={PICKER_TRIGGER_DISABLED_CLASS}>
            <Lock className="h-3.5 w-3.5" />
            <span>{modelLabel}</span>
          </span>
        </HoverHint>
      ) : unlockedModelPicker}

      {effortChoices ? (
        <InputPopover
          trigger={(
            <>
              <Brain className="h-3.5 w-3.5" />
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
              <ContextWindowIcon className="h-3.5 w-3.5" />
              <span>{contextWindowOptions.find((option) => option.id === selectedContextWindow)?.label ?? selectedContextWindow}</span>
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
                ? <Gauge className="h-3.5 w-3.5" />
                : <Gauge className="h-3.5 w-3.5 -scale-x-100" />}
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
              {planMode ? <ListTodo className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
              <span>{planMode ? "Plan Mode" : "Full Access"}</span>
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
    </div>
  )
}
