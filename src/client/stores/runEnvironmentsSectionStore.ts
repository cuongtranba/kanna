import { create } from "zustand"

interface RunEnvironmentsSectionState {
  openEnvironmentId: string | null
  openEnvironment(id: string): void
  showAllEnvironments(): void
}

export const useRunEnvironmentsSectionStore = create<RunEnvironmentsSectionState>()((set) => ({
  openEnvironmentId: null,
  openEnvironment: (id) => set({ openEnvironmentId: id }),
  showAllEnvironments: () => set({ openEnvironmentId: null }),
}))
