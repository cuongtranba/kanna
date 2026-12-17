import { useMemo } from "react"
import { withCustomProviders } from "../../shared/custom-providers"
import { getProviderCatalog, mergeCustomModels, PROVIDERS, withCodexModels, type AgentProvider, type OpenRouterModel, type ProviderCatalogEntry } from "../../shared/types"
import { selectCustomModels, selectCustomProviders, useAppSettingsStore } from "../stores/appSettingsStore"
import { selectCodexModels, useCodexModelsStore } from "../stores/codexModelsStore"
import { selectOpenRouterModels, useOpenRouterModelsStore } from "../stores/openrouterModelsStore"

export function useProviderCatalog(): ProviderCatalogEntry[] {
  const customModels = useAppSettingsStore(selectCustomModels)
  const customProviders = useAppSettingsStore(selectCustomProviders)
  const codexModels = useCodexModelsStore(selectCodexModels)
  return useMemo(
    () => withCustomProviders(
      mergeCustomModels(withCodexModels([...PROVIDERS], codexModels, customModels), customModels),
      customProviders,
    ),
    [customModels, customProviders, codexModels],
  )
}

export function catalogWithProvider(providers: readonly ProviderCatalogEntry[], current: AgentProvider): readonly ProviderCatalogEntry[] {
  return providers.some((entry) => entry.id === current) ? providers : [...providers, getProviderCatalog(current)]
}

export function useLiveProviderCatalog(providers: ProviderCatalogEntry[]): ProviderCatalogEntry[] {
  const customModels = useAppSettingsStore(selectCustomModels)
  const codexModels = useCodexModelsStore(selectCodexModels)
  const openrouterModels = useOpenRouterModelsStore(selectOpenRouterModels)
  return useMemo(
    () => withOpenRouterModels(withCodexModels(providers, codexModels, customModels), openrouterModels),
    [providers, codexModels, customModels, openrouterModels],
  )
}

export function withOpenRouterModels(
  providers: ProviderCatalogEntry[],
  models: OpenRouterModel[],
): ProviderCatalogEntry[] {
  if (models.length === 0) return providers
  return providers.map((entry) => {
    if (entry.id !== "openrouter") return entry
    return {
      ...entry,
      models: models.map((m) => ({
        id: m.id,
        label: m.label,
      })),
    }
  })
}
