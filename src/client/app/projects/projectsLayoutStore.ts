import { create } from "zustand"
import { persist } from "zustand/middleware"
import { localPersistStorage } from "#client/stores/localPersistStorage.ts"

export type ProjectsLayout = "gallery" | "list"

interface ProjectsLayoutState {
  layout: ProjectsLayout
  toggleLayout: () => void
}

export const useProjectsLayoutStore = create<ProjectsLayoutState>()(
  persist(
    (set, get) => ({
      layout: "gallery",
      toggleLayout: () => set({ layout: get().layout === "gallery" ? "list" : "gallery" }),
    }),
    {
      name: "kanna-projects-layout",
      storage: localPersistStorage(),
      partialize: (state) => ({ layout: state.layout }),
      merge: (persisted, current) => {
        const layout = typeof persisted === "object" && persisted !== null && "layout" in persisted && persisted.layout === "list" ? "list" : current.layout
        return { ...current, layout }
      },
    },
  ),
)
