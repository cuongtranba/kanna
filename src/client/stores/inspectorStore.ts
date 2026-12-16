import { create } from "zustand"
import { persist } from "zustand/middleware"
import { INSPECTOR_SECTIONS, type InspectorSection } from "../components/inspector/Inspector"

interface InspectorState {
  section: InspectorSection
  setSection: (section: InspectorSection) => void
  focusRequest: number | null
  requestFocus: () => void
  consumeFocus: (nonce: number) => void
}

function isInspectorSection(value: string): value is InspectorSection {
  return INSPECTOR_SECTIONS.some((section) => section === value)
}

export const useInspectorStore = create<InspectorState>()(
  persist(
    (set, get) => ({
      section: "changes",
      setSection: (section) => set({ section }),
      focusRequest: null,
      requestFocus: () => set({ focusRequest: (get().focusRequest ?? 0) + 1 }),
      consumeFocus: (nonce) => {
        if (get().focusRequest === nonce) set({ focusRequest: null })
      },
    }),
    {
      name: "kanna-inspector",
      partialize: (state) => ({ section: state.section }),
      merge: (persisted, current) => {
        const section = typeof persisted === "object" && persisted !== null && "section" in persisted && typeof persisted.section === "string" && isInspectorSection(persisted.section)
          ? persisted.section
          : current.section
        return { ...current, section }
      },
    },
  ),
)
