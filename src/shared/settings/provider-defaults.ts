import { isAgentProvider, type AgentProvider, type DefaultProviderPreference } from "#shared/core-types.ts"
import type { JsonValue } from "#shared/json.ts"
import {
  DEFAULT_ANTIGRAVITY_CHAT_MODEL,
  DEFAULT_ANTIGRAVITY_MODEL_OPTIONS,
  DEFAULT_CLAUDE_CHAT_MODEL,
  DEFAULT_CLAUDE_MODEL_OPTIONS,
  DEFAULT_CODEX_CHAT_MODEL,
  DEFAULT_CODEX_MODEL_OPTIONS,
  DEFAULT_OPENROUTER_SDK_MODEL,
  isAntigravityReasoningEffort,
  isClaudeReasoningEffort,
  isCodexReasoningEffort,
  normalizeClaudeContextWindow,
  normalizeClaudeModelId,
  normalizeClaudeReasoningEffort,
  normalizeCodexModelId,
  normalizeProviderModelId,
  type AntigravityModelOptions,
  type ChatProviderPreferences,
  type ClaudeModelOptions,
  type CodexModelOptions,
  type CustomModelEntry,
  type ProviderPreference,
} from "#shared/provider-model-types.ts"
import type { Subagent } from "#shared/subagent-types.ts"

interface RawProviderPreference<TOptions> {
  model?: string
  effort?: string
  modelOptions?: Partial<Record<keyof TOptions, JsonValue>>
  planMode?: boolean
}

export interface RawProviderDefaults {
  claude?: RawProviderPreference<ClaudeModelOptions>
  codex?: RawProviderPreference<CodexModelOptions>
  antigravity?: RawProviderPreference<AntigravityModelOptions>
  openrouter?: { model?: string; planMode?: boolean }
  custom?: { model?: string; planMode?: boolean }
}

export function createDefaultProviderDefaults(): ChatProviderPreferences {
  return {
    claude: {
      model: DEFAULT_CLAUDE_CHAT_MODEL,
      modelOptions: { ...DEFAULT_CLAUDE_MODEL_OPTIONS },
      planMode: false,
    },
    codex: {
      model: DEFAULT_CODEX_CHAT_MODEL,
      modelOptions: { ...DEFAULT_CODEX_MODEL_OPTIONS },
      planMode: false,
    },
    antigravity: {
      model: DEFAULT_ANTIGRAVITY_CHAT_MODEL,
      modelOptions: { ...DEFAULT_ANTIGRAVITY_MODEL_OPTIONS },
      planMode: false,
    },
    openrouter: { model: DEFAULT_OPENROUTER_SDK_MODEL, modelOptions: {}, planMode: false },
    custom: { model: "", modelOptions: {}, planMode: false },
  }
}

export function normalizeDefaultProvider<T>(value: T): DefaultProviderPreference {
  return isAgentProvider(value) ? value : "last_used"
}

function stringOrUndefined<T>(value: T): string | undefined {
  return typeof value === "string" ? value : undefined
}

export function normalizeClaudePreference(
  value?: RawProviderPreference<ClaudeModelOptions>,
  customModels?: readonly CustomModelEntry[],
): ProviderPreference<ClaudeModelOptions> {
  const model = normalizeClaudeModelId(stringOrUndefined(value?.model), undefined, customModels)
  const effort = [value?.modelOptions?.reasoningEffort, value?.effort]
    .map(stringOrUndefined)
    .find(isClaudeReasoningEffort)
  return {
    model,
    modelOptions: {
      reasoningEffort: normalizeClaudeReasoningEffort(
        model,
        effort ?? DEFAULT_CLAUDE_MODEL_OPTIONS.reasoningEffort,
        customModels,
      ),
      contextWindow: normalizeClaudeContextWindow(
        model,
        stringOrUndefined(value?.modelOptions?.contextWindow),
        customModels,
      ),
    },
    planMode: value?.planMode === true,
  }
}

export function normalizeCodexPreference(
  value?: RawProviderPreference<CodexModelOptions>,
  customModels?: readonly CustomModelEntry[],
): ProviderPreference<CodexModelOptions> {
  const effort = [value?.modelOptions?.reasoningEffort, value?.effort]
    .map(stringOrUndefined)
    .find(isCodexReasoningEffort)
  const fastMode = value?.modelOptions?.fastMode
  return {
    model: normalizeCodexModelId(stringOrUndefined(value?.model), undefined, customModels),
    modelOptions: {
      reasoningEffort: effort ?? DEFAULT_CODEX_MODEL_OPTIONS.reasoningEffort,
      fastMode: typeof fastMode === "boolean" ? fastMode : DEFAULT_CODEX_MODEL_OPTIONS.fastMode,
    },
    planMode: value?.planMode === true,
  }
}

export function normalizeAntigravityPreference(
  value?: RawProviderPreference<AntigravityModelOptions>,
): ProviderPreference<AntigravityModelOptions> {
  const effort = [value?.modelOptions?.reasoningEffort, value?.effort]
    .map(stringOrUndefined)
    .find(isAntigravityReasoningEffort)
  return {
    model: normalizeProviderModelId("antigravity", stringOrUndefined(value?.model)),
    modelOptions: { reasoningEffort: effort ?? DEFAULT_ANTIGRAVITY_MODEL_OPTIONS.reasoningEffort },
    planMode: value?.planMode === true,
  }
}

export function normalizeSubagentModelSelection(
  provider: AgentProvider,
  rawModel: string | undefined,
  rawModelOptions: Partial<Record<keyof (ClaudeModelOptions & CodexModelOptions & AntigravityModelOptions), JsonValue>>,
  customModels?: readonly CustomModelEntry[],
): { model: string; modelOptions: Subagent["modelOptions"] } {
  if (provider === "claude") {
    const model = normalizeClaudeModelId(rawModel, undefined, customModels)
    return { model, modelOptions: normalizeClaudePreference({ model, modelOptions: rawModelOptions }, customModels).modelOptions }
  }
  if (provider === "codex") {
    const model = normalizeCodexModelId(rawModel, undefined, customModels)
    return { model, modelOptions: normalizeCodexPreference({ model, modelOptions: rawModelOptions }, customModels).modelOptions }
  }
  if (provider === "antigravity") {
    const model = normalizeProviderModelId("antigravity", rawModel)
    return { model, modelOptions: normalizeAntigravityPreference({ model, modelOptions: rawModelOptions }).modelOptions }
  }
  return { model: rawModel ?? "", modelOptions: {} }
}

export function normalizeProviderDefaults(
  value?: RawProviderDefaults,
  customModels?: readonly CustomModelEntry[],
): ChatProviderPreferences {
  return {
    claude: normalizeClaudePreference(value?.claude, customModels),
    codex: normalizeCodexPreference(value?.codex, customModels),
    antigravity: normalizeAntigravityPreference(value?.antigravity),
    openrouter: {
      model: value?.openrouter?.model ?? DEFAULT_OPENROUTER_SDK_MODEL,
      modelOptions: {},
      planMode: Boolean(value?.openrouter?.planMode),
    },
    custom: { model: value?.custom?.model ?? "", modelOptions: {}, planMode: Boolean(value?.custom?.planMode) },
  }
}
