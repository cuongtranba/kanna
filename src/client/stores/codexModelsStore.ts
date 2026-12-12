import { create } from "zustand"
import type { CodexModelCatalog } from "../../shared/types"

interface CodexModelsState {
  catalog: CodexModelCatalog | null
  setCatalog(catalog: CodexModelCatalog): void
}

export const useCodexModelsStore = create<CodexModelsState>()((set) => ({
  catalog: null,
  setCatalog: (catalog) => set({ catalog }),
}))

export function selectCodexModels(state: CodexModelsState): CodexModelCatalog | null {
  return state.catalog
}
