import { create } from "zustand"

export type NewProjectModalTab = "new" | "existing"

interface NewProjectModalState {
  tab: NewProjectModalTab
  name: string
  existingPath: string
  submitRefused: boolean
  setTab: (tab: NewProjectModalTab) => void
  setName: (name: string) => void
  setExistingPath: (existingPath: string) => void
  refuseSubmit: () => void
  resetForOpen: () => void
}

export const useNewProjectModalStore = create<NewProjectModalState>()((set) => ({
  tab: "new",
  name: "",
  existingPath: "",
  submitRefused: false,
  setTab: (tab) => set({ tab, submitRefused: false }),
  setName: (name) => set({ name, submitRefused: false }),
  setExistingPath: (existingPath) => set({ existingPath, submitRefused: false }),
  refuseSubmit: () => set({ submitRefused: true }),
  resetForOpen: () => set({ tab: "new", name: "", existingPath: "", submitRefused: false }),
}))

export const useNewProjectTab = () => useNewProjectModalStore((state) => state.tab)
export const useNewProjectName = () => useNewProjectModalStore((state) => state.name)
export const useNewProjectExistingPath = () => useNewProjectModalStore((state) => state.existingPath)
export const useNewProjectSubmitRefused = () => useNewProjectModalStore((state) => state.submitRefused)
