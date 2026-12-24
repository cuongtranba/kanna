import type { AgentProvider } from "#shared/core-types.ts"
import type { ChatProviderPreferences, ModelOptions } from "#shared/provider-model-types.ts"

export interface TurnModelSelection {
  model?: string
  modelOptions?: ModelOptions
}

export function providerDefaultSelection(
  provider: AgentProvider,
  preferences: ChatProviderPreferences | undefined,
): TurnModelSelection {
  if (!preferences) return {}
  if (provider === "claude") {
    const preference = preferences.claude
    if (!preference) return {}
    const modelOptions = { claude: preference.modelOptions }
    return preference.model ? { model: preference.model, modelOptions } : { modelOptions }
  }
  if (provider === "codex") {
    const preference = preferences.codex
    const modelOptions = { codex: preference.modelOptions }
    return preference.model ? { model: preference.model, modelOptions } : { modelOptions }
  }
  if (provider === "antigravity") {
    const preference = preferences.antigravity
    if (!preference?.model) return {}
    return { model: preference.model, modelOptions: { antigravity: preference.modelOptions } }
  }
  if (provider === "custom") {
    const preference = preferences.custom
    if (!preference?.model) return {}
    return { model: preference.model, modelOptions: { custom: preference.modelOptions } }
  }
  const preference = preferences.openrouter
  if (!preference?.model) return {}
  return { model: preference.model, modelOptions: { openrouter: preference.modelOptions } }
}

export function resolveTurnModelSelection(
  layers: readonly (TurnModelSelection | null | undefined)[],
): TurnModelSelection {
  return {
    model: layers.find((layer) => layer?.model)?.model,
    modelOptions: layers.find((layer) => layer?.modelOptions)?.modelOptions,
  }
}
