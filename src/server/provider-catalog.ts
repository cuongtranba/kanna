import type {
  AgentProvider,
  AntigravityModelOptions,
  ClaudeModelOptions,
  LiveModelCatalogs,
  CodexModelOptions,
  ModelOptions,
  ProviderCatalogEntry,
  ServiceTier,
  LlmProviderSnapshot,
  CustomModelEntry,
  Subagent,
} from "#shared/types.ts"
import {
  DEFAULT_ANTIGRAVITY_MODEL_OPTIONS,
  DEFAULT_CLAUDE_MODEL_OPTIONS,
  DEFAULT_CODEX_MODEL_OPTIONS,
  NO_LIVE_MODELS,
  PROVIDERS,
  normalizeClaudeContextWindow,
  normalizeProviderModelId,
  isAntigravityReasoningEffort,
  isClaudeReasoningEffort,
  isCodexReasoningEffort,
  isEndpointProvider,
  mergedProviderCatalog,
} from "#shared/types.ts"
import { log } from "#shared/log.ts"

export const SERVER_PROVIDERS: ProviderCatalogEntry[] = [...PROVIDERS]

export function getServerProviderCatalog(provider: AgentProvider): ProviderCatalogEntry {
  const entry = SERVER_PROVIDERS.find((candidate) => candidate.id === provider)
  if (!entry) {
    throw new Error(`Unknown provider: ${provider}`)
  }
  return entry
}

export function normalizeServerModel(
  provider: AgentProvider,
  model?: string,
  customModels: readonly CustomModelEntry[] = [],
  live: LiveModelCatalogs = NO_LIVE_MODELS,
): string {
  const merged = mergedProviderCatalog(live, customModels)
  const catalog = merged.find((candidate) => candidate.id === provider) ?? getServerProviderCatalog(provider)
  const requested = model?.trim()
  const match = requested
    ? catalog.models.find((candidate) => candidate.id === requested || candidate.aliases?.includes(requested))
    : undefined
  if (match) return match.id
  if (provider === "codex" && requested && live.codex === null) return requested
  if (provider === "codex") return catalog.defaultModel
  const normalizedModel = normalizeProviderModelId(provider, model, catalog.defaultModel)
  if (catalog.models.some((candidate) => candidate.id === normalizedModel)) {
    return normalizedModel
  }
  return catalog.defaultModel
}

export function withResolvedClaudeModel(
  subagent: Subagent,
  customModels: readonly CustomModelEntry[],
  live: LiveModelCatalogs,
): Subagent {
  if (subagent.provider !== "claude") return subagent
  return { ...subagent, model: normalizeServerModel("claude", subagent.model, customModels, live) }
}

export function normalizeClaudeModelOptions(
  model: string,
  modelOptions?: ModelOptions,
  legacyEffort?: string,
  customModels?: readonly CustomModelEntry[],
): ClaudeModelOptions {
  const rawEffort = modelOptions?.claude?.reasoningEffort
  let resolvedEffort: ClaudeModelOptions["reasoningEffort"]
  if (isClaudeReasoningEffort(rawEffort)) {
    resolvedEffort = rawEffort
  } else if (isClaudeReasoningEffort(legacyEffort)) {
    resolvedEffort = legacyEffort
  } else {
    resolvedEffort = DEFAULT_CLAUDE_MODEL_OPTIONS.reasoningEffort
  }
  const requestedWindow = modelOptions?.claude?.contextWindow
  const contextWindow = normalizeClaudeContextWindow(model, requestedWindow, customModels)
  if (requestedWindow !== undefined && requestedWindow !== contextWindow) {
    log.warn("[kanna/provider] requested Claude context window is unavailable for this model", {
      model,
      requested: requestedWindow,
      resolved: contextWindow,
    })
  }
  return { reasoningEffort: resolvedEffort, contextWindow }
}

export function normalizeCodexModelOptions(modelOptions?: ModelOptions, legacyEffort?: string): CodexModelOptions {
  const rawEffort = modelOptions?.codex?.reasoningEffort
  let resolvedEffort: CodexModelOptions["reasoningEffort"]
  if (isCodexReasoningEffort(rawEffort)) {
    resolvedEffort = rawEffort
  } else if (isCodexReasoningEffort(legacyEffort)) {
    resolvedEffort = legacyEffort
  } else {
    resolvedEffort = DEFAULT_CODEX_MODEL_OPTIONS.reasoningEffort
  }
  return {
    reasoningEffort: resolvedEffort,
    fastMode: typeof modelOptions?.codex?.fastMode === "boolean"
      ? modelOptions.codex.fastMode
      : DEFAULT_CODEX_MODEL_OPTIONS.fastMode,
  }
}

export function normalizeAntigravityModelOptions(
  modelOptions?: ModelOptions,
  legacyEffort?: string,
): AntigravityModelOptions {
  const rawEffort = modelOptions?.antigravity?.reasoningEffort
  if (isAntigravityReasoningEffort(rawEffort)) return { reasoningEffort: rawEffort }
  if (isAntigravityReasoningEffort(legacyEffort)) return { reasoningEffort: legacyEffort }
  return { reasoningEffort: DEFAULT_ANTIGRAVITY_MODEL_OPTIONS.reasoningEffort }
}

export function codexServiceTierFromModelOptions(modelOptions: CodexModelOptions): ServiceTier | undefined {
  return modelOptions.fastMode ? "fast" : undefined
}

export function isClaudeSdkProvider(provider: AgentProvider): boolean {
  return provider === "claude" || isEndpointProvider(provider)
}

export function providerCompactsNatively(provider: AgentProvider): boolean {
  return isClaudeSdkProvider(provider) || provider === "antigravity"
}

export function openrouterAuthReady(snapshot: LlmProviderSnapshot): boolean {
  return snapshot.provider === "openrouter" && snapshot.enabled && snapshot.apiKey.length > 0
}

export interface ClaudeAuthPoolProbe {
  hasAnyToken(): boolean
  hasUsable(reservedFor?: string): boolean
}

export function claudeAuthReady(
  pool: ClaudeAuthPoolProbe | null | undefined,
  reservedFor?: string,
): boolean {
  if (!pool || !pool.hasAnyToken()) return true
  return pool.hasUsable(reservedFor)
}
