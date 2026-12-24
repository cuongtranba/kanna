import { create } from "zustand"
import { NO_LIVE_MODELS, type LiveModelCatalog, type LiveModelCatalogs } from "#shared/types.ts"

interface LiveModelsState {
  catalogs: LiveModelCatalogs
  setCatalog(provider: keyof LiveModelCatalogs, catalog: LiveModelCatalog | null): void
}

export const useLiveModelsStore = create<LiveModelsState>()((set) => ({
  catalogs: NO_LIVE_MODELS,
  setCatalog: (provider, catalog) => set((state) => ({ catalogs: { ...state.catalogs, [provider]: catalog } })),
}))

export function selectLiveModels(state: LiveModelsState): LiveModelCatalogs {
  return state.catalogs
}
