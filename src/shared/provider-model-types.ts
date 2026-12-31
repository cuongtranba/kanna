import type { z } from "zod"
import type {
  antigravityModelOptionsSchema,
  antigravityReasoningEffortSchema,
  claudeContextWindowSchema,
  claudeModelOptionsSchema,
  claudeReasoningEffortSchema,
  codexModelOptionsSchema,
  codexReasoningEffortSchema,
  customModelEntrySchema,
  customModelInputSchema,
  customModelPatchSchema,
  liveModelCatalogSchema,
  openRouterModelOptionsSchema,
  openRouterModelSchema,
  providerContextWindowOptionSchema,
  providerModelOptionSchema,
  textSnippetInputSchema,
  textSnippetPatchSchema,
  textSnippetSchema,
} from "#shared/provider-model-types.schema.ts"
import { AGENT_PROVIDERS, type AgentProvider } from "#shared/core-types.ts"
import { oneOf } from "#shared/vocab.ts"

export const CUSTOM_MODEL_PROVIDERS = ["claude", "codex"] as const
export type CustomModelProvider = (typeof CUSTOM_MODEL_PROVIDERS)[number]
export const isCustomModelProvider = oneOf(CUSTOM_MODEL_PROVIDERS)

export const DEFAULT_OPENROUTER_SDK_MODEL = "moonshotai/kimi-k3.1-pro:nitro"
export const RETIRED_OPENROUTER_DEFAULT_MODELS: readonly string[] = ["moonshotai/kimi-k2.5:nitro"]

export function normalizeOpenRouterDefaultModel(model: string | undefined): string {
  if (model === undefined || RETIRED_OPENROUTER_DEFAULT_MODELS.includes(model)) return DEFAULT_OPENROUTER_SDK_MODEL
  return model
}
export const DEFAULT_CLAUDE_CHAT_MODEL = "claude-opus-5-5"
export const DEFAULT_CODEX_CHAT_MODEL = "gpt-5.5"
export const DEFAULT_ANTIGRAVITY_CHAT_MODEL = "gemini-4-carbon"
export const QUICK_RESPONSE_CLAUDE_MODEL = "claude-haiku-5-5"
export const QUICK_RESPONSE_CODEX_MODEL = "gpt-6-luna"

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api"
export const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models"

export type OpenRouterModel = z.output<typeof openRouterModelSchema>


export type ProviderModelOption = z.output<typeof providerModelOptionSchema>

export interface ProviderEffortOption {
  id: string
  label: string
}

export type ProviderContextWindowOption = z.output<typeof providerContextWindowOptionSchema>

export const CLAUDE_REASONING_OPTIONS = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
  { id: "xhigh", label: "XHigh" },
  { id: "max", label: "Max" },
] as const satisfies readonly ProviderEffortOption[]

export const CODEX_REASONING_OPTIONS = [
  { id: "minimal", label: "Minimal" },
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
  { id: "xhigh", label: "XHigh" },
] as const satisfies readonly ProviderEffortOption[]

export const ANTIGRAVITY_REASONING_OPTIONS = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
] as const satisfies readonly ProviderEffortOption[]

export type ClaudeReasoningEffort = z.output<typeof claudeReasoningEffortSchema>
export type CodexReasoningEffort = z.output<typeof codexReasoningEffortSchema>
export type AntigravityReasoningEffort = z.output<typeof antigravityReasoningEffortSchema>
export type ClaudeContextWindow = z.output<typeof claudeContextWindowSchema>
export type ServiceTier = "fast"

export type ClaudeModelOptions = z.output<typeof claudeModelOptionsSchema>

export type CodexModelOptions = z.output<typeof codexModelOptionsSchema>

export type AntigravityModelOptions = z.output<typeof antigravityModelOptionsSchema>

export type OpenRouterModelOptions = z.output<typeof openRouterModelOptionsSchema>

export interface ProviderModelOptionsByProvider {
  claude: ClaudeModelOptions
  codex: CodexModelOptions
  antigravity: AntigravityModelOptions
  openrouter: OpenRouterModelOptions
  custom: OpenRouterModelOptions
}

export interface ProviderPreference<TModelOptions> {
  model: string
  modelOptions: TModelOptions
  planMode: boolean
}

export type ChatProviderPreferences = {
  claude: ProviderPreference<ClaudeModelOptions>
  codex: ProviderPreference<CodexModelOptions>
  antigravity: ProviderPreference<AntigravityModelOptions>
  openrouter: ProviderPreference<OpenRouterModelOptions>
  custom: ProviderPreference<OpenRouterModelOptions>
}


export type ModelOptions = Partial<{
  [K in AgentProvider]: Partial<ProviderModelOptionsByProvider[K]>
}>

export interface ChatModelSelection {
  provider: AgentProvider
  model: string
  modelOptions?: ModelOptions
}

export const DEFAULT_CLAUDE_MODEL_OPTIONS = {
  reasoningEffort: "high",
  contextWindow: "200k",
} as const satisfies ClaudeModelOptions

export const DEFAULT_CODEX_MODEL_OPTIONS = {
  reasoningEffort: "high",
  fastMode: false,
} as const satisfies CodexModelOptions

export const DEFAULT_ANTIGRAVITY_MODEL_OPTIONS = {
  reasoningEffort: "medium",
} as const satisfies AntigravityModelOptions

export function isClaudeReasoningEffort(value: string | null | undefined): value is ClaudeReasoningEffort {
  return CLAUDE_REASONING_OPTIONS.some((option) => option.id === value)
}

export function isCodexReasoningEffort(value: string | null | undefined): value is CodexReasoningEffort {
  return CODEX_REASONING_OPTIONS.some((option) => option.id === value)
}

export function isAntigravityReasoningEffort(value: string | null | undefined): value is AntigravityReasoningEffort {
  return ANTIGRAVITY_REASONING_OPTIONS.some((option) => option.id === value)
}

export const CLAUDE_CONTEXT_WINDOW_OPTIONS = [
  { id: "200k", label: "200k" },
  { id: "1m", label: "1M" },
] as const satisfies readonly ProviderContextWindowOption[]

export function isClaudeContextWindow(value: string | null | undefined): value is ClaudeContextWindow {
  return CLAUDE_CONTEXT_WINDOW_OPTIONS.some((option) => option.id === value)
}

const CLAUDE_STANDARD_CONTEXT_WINDOW_TOKENS = 200_000
const CLAUDE_1M_CONTEXT_WINDOW_TOKENS = 1_000_000

const CLAUDE_TOGGLED_1M_CONTEXT_WINDOW = {
  contextWindowOptions: [...CLAUDE_CONTEXT_WINDOW_OPTIONS],
} as const satisfies Pick<ProviderModelOption, "contextWindowOptions">

const CLAUDE_NATIVE_1M_CONTEXT_WINDOW = {
  contextWindowOptions: CLAUDE_CONTEXT_WINDOW_OPTIONS.filter((option) => option.id === "1m"),
  nativeContextWindowTokens: CLAUDE_1M_CONTEXT_WINDOW_TOKENS,
} as const satisfies Pick<ProviderModelOption, "contextWindowOptions" | "nativeContextWindowTokens">


export interface ProviderCatalogEntry {
  id: AgentProvider
  label: string
  defaultModel: string
  defaultEffort?: string
  supportsPlanMode: boolean
  models: ProviderModelOption[]
  efforts: ProviderEffortOption[]
}

const ALL_CLAUDE_EFFORTS: readonly ClaudeReasoningEffort[] = CLAUDE_REASONING_OPTIONS.map((option) => option.id)
const CLAUDE_EFFORTS_STRONGEST_FIRST = [...ALL_CLAUDE_EFFORTS].reverse()

const PROVIDER_CATALOG: Readonly<Record<AgentProvider, ProviderCatalogEntry>> = {
  claude: {
    id: "claude",
    label: "Claude Code",
    defaultModel: DEFAULT_CLAUDE_CHAT_MODEL,
    defaultEffort: "high",
    supportsPlanMode: true,
    models: [
      {
        id: "claude-fable-5-2",
        label: "Fable 5.2",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["fable", "fable-5-2"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-fable-5",
        label: "Fable 5",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["fable-5"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-opus-5-6",
        label: "Opus 5.6",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["opus-5-6"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-opus-5-5",
        label: "Opus 5.5",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["opus", "opus-5-5"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-opus-5",
        label: "Opus 5",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["opus-5"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-sonnet-5-6",
        label: "Sonnet 5.6",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["sonnet-5-6"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-sonnet-5-5",
        label: "Sonnet 5.5",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["sonnet", "sonnet-5-5"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-sonnet-5",
        label: "Sonnet 5",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["sonnet-5"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-opus-4-8",
        label: "Opus 4.8",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["opus-4-8"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-opus-4-7",
        label: "Opus 4.7",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["opus-4-7"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-sonnet-4-6",
        label: "Sonnet 4.6",
        supportedEfforts: ["low", "medium", "high", "max"],
        aliases: ["sonnet-4-6"],
        ...CLAUDE_TOGGLED_1M_CONTEXT_WINDOW,
      },
      {
        id: QUICK_RESPONSE_CLAUDE_MODEL,
        label: "Haiku 5.5",
        supportedEfforts: ALL_CLAUDE_EFFORTS,
        aliases: ["haiku", "haiku-5-5"],
        ...CLAUDE_NATIVE_1M_CONTEXT_WINDOW,
      },
      {
        id: "claude-haiku-4-5-20251001",
        label: "Haiku 4.5",
        supportedEfforts: ["low", "medium", "high"],
        aliases: ["haiku-4-5", "claude-haiku-4-5"],
      },
    ],
    efforts: [...CLAUDE_REASONING_OPTIONS],
  },
  codex: {
    id: "codex",
    label: "Codex",
    defaultModel: DEFAULT_CODEX_CHAT_MODEL,
    supportsPlanMode: true,
    models: [
      { id: "gpt-5.5", label: "GPT-5.5", requirementHint: "codex-cli >= 0.124" },
      { id: "gpt-5.4", label: "GPT-5.4" },
      { id: "gpt-5.3-codex", label: "GPT-5.3 Codex", aliases: ["gpt-5-codex"] },
      { id: "gpt-5.3-codex-spark", label: "GPT-5.3 Codex Spark" },
    ],
    efforts: [],
  },
  antigravity: {
    id: "antigravity",
    label: "Antigravity",
    defaultModel: DEFAULT_ANTIGRAVITY_CHAT_MODEL,
    defaultEffort: DEFAULT_ANTIGRAVITY_MODEL_OPTIONS.reasoningEffort,
    supportsPlanMode: true,
    models: [
      { id: "gemini-helium", label: "Gemini Helium" },
      { id: "gemini-4-neon", label: "Gemini 4 Neon" },
      { id: "gemini-4-carbon", label: "Gemini 4 Carbon" },
      { id: "gemini-4-argon", label: "Gemini 4 Argon" },
      { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
      { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
    ],
    efforts: [...ANTIGRAVITY_REASONING_OPTIONS],
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    defaultModel: DEFAULT_OPENROUTER_SDK_MODEL,
    supportsPlanMode: true,
    models: [],
    efforts: [],
  },
  custom: {
    id: "custom",
    label: "Custom endpoints",
    defaultModel: "",
    supportsPlanMode: true,
    models: [],
    efforts: [],
  },
}

export const PROVIDERS: ProviderCatalogEntry[] = AGENT_PROVIDERS.map((provider) => PROVIDER_CATALOG[provider])

export function getProviderCatalog(provider: AgentProvider): ProviderCatalogEntry {
  return PROVIDER_CATALOG[provider]
}


export type CustomModelEntry = z.output<typeof customModelEntrySchema>

export type CustomModelInput = z.output<typeof customModelInputSchema>

export type CustomModelPatch = z.output<typeof customModelPatchSchema>


export type TextSnippet = z.output<typeof textSnippetSchema>

export type TextSnippetInput = z.output<typeof textSnippetInputSchema>

export type TextSnippetPatch = z.output<typeof textSnippetPatchSchema>


function customEntryToModelOption(entry: CustomModelEntry): ProviderModelOption {
  return {
    id: entry.id,
    label: entry.label,
    ...(entry.supportedEfforts ? { supportedEfforts: entry.supportedEfforts } : {}),
    ...(entry.aliases ? { aliases: entry.aliases } : {}),
    ...(entry.contextWindowOptions ? { contextWindowOptions: entry.contextWindowOptions } : {}),
  }
}

export function mergeCustomModels(
  base: ProviderCatalogEntry[],
  customModels: readonly CustomModelEntry[],
): ProviderCatalogEntry[] {
  return base.map((entry) => {
    if (entry.id !== "claude" && entry.id !== "codex") return { ...entry, models: [...entry.models] }
    const forProvider = customModels.filter((m) => m.provider === entry.id)
    if (forProvider.length === 0) return { ...entry, models: [...entry.models] }
    const models = forProvider.map((custom) => {
      const option = customEntryToModelOption(custom)
      const builtin = entry.models.find((m) => m.id === option.id)
      return builtin ? { ...builtin, ...option } : option
    })
    const defaultModel = models.some((m) => m.id === entry.defaultModel)
      ? entry.defaultModel
      : models[0]?.id ?? entry.defaultModel
    return { ...entry, defaultModel, models }
  })
}


export type LiveModelCatalog = z.output<typeof liveModelCatalogSchema>

export interface LiveModelCatalogs {
  claude: LiveModelCatalog | null
  codex: LiveModelCatalog | null
}

export const NO_LIVE_MODELS: LiveModelCatalogs = { claude: null, codex: null }

export function withCodexModels(
  providers: ProviderCatalogEntry[],
  live: LiveModelCatalog | null,
  customModels: readonly CustomModelEntry[],
): ProviderCatalogEntry[] {
  if (live === null || customModels.some((m) => m.provider === "codex")) return providers
  return providers.map((entry) => (entry.id === "codex" ? { ...entry, models: live.models, defaultModel: live.defaultModel } : entry))
}

function foldClaudeModels(entry: ProviderCatalogEntry, live: LiveModelCatalog): ProviderCatalogEntry {
  const isListed = (id: string) => entry.models.some((model) => model.id === id)
  const isBuiltin = (id: string) => getProviderCatalog("claude").models.some((model) => model.id === id)
  const offered = live.models.filter((model) => isListed(model.id) || !isBuiltin(model.id))
  const moved = new Set(offered.flatMap((model) => model.aliases ?? []))
  const listed = entry.models.map((model) => {
    const kept = (model.aliases ?? []).filter((alias) => !moved.has(alias))
    const gained = offered.find((candidate) => candidate.id === model.id)?.aliases ?? []
    return { ...model, aliases: [...gained, ...kept] }
  })
  return {
    ...entry,
    models: [...listed, ...offered.filter((model) => !isListed(model.id))],
    defaultModel: offered.some((model) => model.id === live.defaultModel) ? live.defaultModel : entry.defaultModel,
  }
}

export function withClaudeModels(providers: ProviderCatalogEntry[], live: LiveModelCatalog | null): ProviderCatalogEntry[] {
  if (live === null) return providers
  return providers.map((entry) => (entry.id === "claude" ? foldClaudeModels(entry, live) : entry))
}

export function withLiveModels(
  mergedProviders: ProviderCatalogEntry[],
  live: LiveModelCatalogs,
  customModels: readonly CustomModelEntry[],
): ProviderCatalogEntry[] {
  return withClaudeModels(withCodexModels(mergedProviders, live.codex, customModels), live.claude)
}

export function mergedProviderCatalog(
  live: LiveModelCatalogs,
  customModels: readonly CustomModelEntry[],
): ProviderCatalogEntry[] {
  return withLiveModels(mergeCustomModels([...PROVIDERS], customModels), live, customModels)
}

function findCatalogModel(models: readonly ProviderModelOption[], name: string): ProviderModelOption | undefined {
  return models.find((model) => model.id === name) ?? models.find((model) => model.aliases?.includes(name))
}

export function resolvePreferredModel(
  provider: AgentProvider,
  preferredModel: string,
  providers: readonly ProviderCatalogEntry[] = PROVIDERS,
): string {
  const catalog = providers.find((entry) => entry.id === provider) ?? getProviderCatalog(provider)
  const listed = findCatalogModel(catalog.models, preferredModel)
  if (listed) return listed.id
  if (preferredModel && provider !== "claude") return preferredModel
  return catalog.defaultModel || getProviderCatalog(provider).defaultModel
}

export function isEndpointProvider(provider: AgentProvider): provider is "openrouter" | "custom" {
  return provider === "openrouter" || provider === "custom"
}

export function providerUsesSdkSession(provider: AgentProvider): boolean {
  return provider === "claude" || isEndpointProvider(provider)
}

export function providerExpandsSlashCommands(provider: AgentProvider): boolean {
  return provider === "claude" || isEndpointProvider(provider)
}

function effectiveCatalogFor(
  provider: AgentProvider,
  customModels?: readonly CustomModelEntry[],
): ProviderCatalogEntry {
  const catalog = getProviderCatalog(provider)
  if (!customModels || customModels.length === 0) return catalog
  const [merged] = mergeCustomModels([{ ...catalog, models: [...catalog.models] }], customModels)
  return merged ?? catalog
}

function catalogModelsFor(
  provider: AgentProvider,
  customModels?: readonly CustomModelEntry[],
): readonly ProviderModelOption[] {
  return effectiveCatalogFor(provider, customModels).models
}

function getProviderModelMatch(
  provider: AgentProvider,
  modelId?: string,
  customModels?: readonly CustomModelEntry[],
): ProviderModelOption | undefined {
  if (!modelId) return undefined
  return findCatalogModel(catalogModelsFor(provider, customModels), modelId)
}

export function normalizeProviderModelId(
  provider: AgentProvider,
  modelId?: string,
  fallbackModelId?: string,
  customModels?: readonly CustomModelEntry[],
): string {
  const match = getProviderModelMatch(provider, modelId, customModels)
  if (match) return match.id
  const catalog = effectiveCatalogFor(provider, customModels)
  const fallback = fallbackModelId ?? catalog.defaultModel
  const userListed = customModels?.some((m) => m.provider === provider) ?? false
  if (!userListed || catalog.models.some((m) => m.id === fallback)) return fallback
  return catalog.defaultModel
}

export function normalizeClaudeModelId(
  modelId?: string,
  fallbackModelId = DEFAULT_CLAUDE_CHAT_MODEL,
  customModels?: readonly CustomModelEntry[],
): string {
  return normalizeProviderModelId("claude", modelId, fallbackModelId, customModels)
}

const CLAUDE_FAMILY_ALIAS = /^[a-z]+$/

export function isClaudeFamilyAlias(name: string): boolean {
  return CLAUDE_FAMILY_ALIAS.test(name)
}

export function normalizeClaudePreferredModel(preferredModel: string, customModels?: readonly CustomModelEntry[]): string {
  const name = preferredModel.trim()
  const pinsBuiltin = !isClaudeFamilyAlias(name) && findCatalogModel(getProviderCatalog("claude").models, name) !== undefined
  return pinsBuiltin ? normalizeClaudeModelId(name, undefined, customModels) : name
}

export function normalizeCodexModelId(
  modelId?: string,
  fallbackModelId = DEFAULT_CODEX_CHAT_MODEL,
  customModels?: readonly CustomModelEntry[],
): string {
  return normalizeProviderModelId("codex", modelId, fallbackModelId, customModels)
}

export function getProviderModelOption(
  provider: AgentProvider,
  modelId: string,
  customModels?: readonly CustomModelEntry[],
): ProviderModelOption | undefined {
  const normalizedModelId = normalizeProviderModelId(provider, modelId, undefined, customModels)
  return catalogModelsFor(provider, customModels).find((candidate) => candidate.id === normalizedModelId)
}

export function getClaudeModelOption(
  modelId: string,
  customModels?: readonly CustomModelEntry[],
): ProviderModelOption | undefined {
  return getProviderModelOption("claude", modelId, customModels)
}

export function supportsClaudeMaxReasoningEffort(
  modelId: string,
  customModels?: readonly CustomModelEntry[],
): boolean {
  return Boolean(getClaudeModelOption(modelId, customModels)?.supportedEfforts?.includes("max"))
}

export function getClaudeModelEffortOptions(
  modelId: string,
  customModels?: readonly CustomModelEntry[],
): readonly (typeof CLAUDE_REASONING_OPTIONS)[number][] {
  const supported = getClaudeModelOption(modelId, customModels)?.supportedEfforts
  if (!supported || supported.length === 0) return []
  return CLAUDE_REASONING_OPTIONS.filter((o) => supported.includes(o.id))
}

export function normalizeClaudeReasoningEffort(
  modelId: string,
  effort: ClaudeReasoningEffort,
  customModels?: readonly CustomModelEntry[],
): ClaudeReasoningEffort {
  const supported = getClaudeModelOption(modelId, customModels)?.supportedEfforts
  if (!supported || supported.length === 0) return effort
  if (supported.includes(effort)) return effort
  return CLAUDE_EFFORTS_STRONGEST_FIRST.find((level) => supported.includes(level))
    ?? DEFAULT_CLAUDE_MODEL_OPTIONS.reasoningEffort
}

export function getClaudeContextWindowOptions(
  modelId: string,
  customModels?: readonly CustomModelEntry[],
): readonly ProviderContextWindowOption[] {
  return getClaudeModelOption(modelId, customModels)?.contextWindowOptions ?? []
}

export function normalizeClaudeContextWindow(
  modelId: string,
  contextWindow?: string,
  customModels?: readonly CustomModelEntry[],
): ClaudeContextWindow {
  const options = getClaudeContextWindowOptions(modelId, customModels)
  if (options.length === 0) return DEFAULT_CLAUDE_MODEL_OPTIONS.contextWindow
  return isClaudeContextWindow(contextWindow) && options.some((option) => option.id === contextWindow)
    ? contextWindow
    : DEFAULT_CLAUDE_MODEL_OPTIONS.contextWindow
}

export function effectiveContextWindowOptions(
  provider: CustomModelProvider,
  modelId: string,
  declared?: readonly ProviderContextWindowOption[],
): readonly ProviderContextWindowOption[] {
  if (declared) return declared
  return PROVIDER_CATALOG[provider].models.find((m) => m.id === modelId)?.contextWindowOptions ?? []
}

const CLAUDE_1M_API_SUFFIX = "[1m]"

export function resolveClaudeApiModelId(modelId: string, contextWindow?: ClaudeContextWindow): string {
  return contextWindow === "1m" ? `${modelId}${CLAUDE_1M_API_SUFFIX}` : modelId
}

export function splitClaudeApiModelId(apiModelId: string): { modelId: string; contextWindow: ClaudeContextWindow } {
  if (!apiModelId.endsWith(CLAUDE_1M_API_SUFFIX)) return { modelId: apiModelId, contextWindow: "200k" }
  return { modelId: apiModelId.slice(0, -CLAUDE_1M_API_SUFFIX.length), contextWindow: "1m" }
}

export function resolveClaudeContextWindowTokens(
  modelId: string,
  contextWindow?: string,
  customModels?: readonly CustomModelEntry[],
): number {
  if (normalizeClaudeContextWindow(modelId, contextWindow, customModels) === "1m") return CLAUDE_1M_CONTEXT_WINDOW_TOKENS
  return getClaudeModelOption(modelId, customModels)?.nativeContextWindowTokens ?? CLAUDE_STANDARD_CONTEXT_WINDOW_TOKENS
}
