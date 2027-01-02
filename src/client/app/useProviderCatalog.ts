import { useMemo } from "react"
import { withCustomProviders } from "#shared/custom-providers.ts"
import { getProviderCatalog, mergedProviderCatalog, withLiveModels, type AgentProvider, type OpenRouterModel, type ProviderCatalogEntry } from "#shared/types.ts"
import { selectCustomModels, selectCustomProviders, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { selectLiveModels, useLiveModelsStore } from "#client/stores/liveModelsStore.ts"
import { selectOpenRouterModels, useOpenRouterModelsStore } from "#client/stores/openrouterModelsStore.ts"

export function useProviderCatalog(): ProviderCatalogEntry[] {
  const customModels = useAppSettingsStore(selectCustomModels)
  const customProviders = useAppSettingsStore(selectCustomProviders)
  const liveModels = useLiveModelsStore(selectLiveModels)
  return useMemo(
    () => withCustomProviders(mergedProviderCatalog(liveModels, customModels), customProviders),
    [customModels, customProviders, liveModels],
  )
}

export function catalogWithProvider(providers: readonly ProviderCatalogEntry[], current: AgentProvider): readonly ProviderCatalogEntry[] {
  return providers.some((entry) => entry.id === current) ? providers : [...providers, getProviderCatalog(current)]
}

export function useLiveProviderCatalog(providers: ProviderCatalogEntry[]): ProviderCatalogEntry[] {
  const customModels = useAppSettingsStore(selectCustomModels)
  const liveModels = useLiveModelsStore(selectLiveModels)
  const openrouterModels = useOpenRouterModelsStore(selectOpenRouterModels)
  return useMemo(
    () => withOpenRouterModels(withLiveModels(providers, liveModels, customModels), openrouterModels),
    [providers, liveModels, customModels, openrouterModels],
  )
}

function retirementHint(expiresOn: string): string {
  return `Retires ${expiresOn}`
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
        ...(m.expiresOn ? { requirementHint: retirementHint(m.expiresOn) } : {}),
      })),
    }
  })
}
