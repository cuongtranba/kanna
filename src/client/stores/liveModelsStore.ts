import { create } from "zustand"
import { NO_LIVE_MODELS, type CustomModelProvider, type LiveModelCatalog, type LiveModelCatalogs } from "#shared/types.ts"

interface LiveModelsState {
  catalogs: LiveModelCatalogs
  setCatalog(provider: CustomModelProvider, catalog: LiveModelCatalog): void
}

export const useLiveModelsStore = create<LiveModelsState>()((set) => ({
  catalogs: NO_LIVE_MODELS,
  setCatalog: (provider, catalog) => set((state) => ({ catalogs: { ...state.catalogs, [provider]: catalog } })),
}))

export function selectLiveModels(state: LiveModelsState): LiveModelCatalogs {
  return state.catalogs
}
