import { create } from "zustand"
import { persist } from "zustand/middleware"
import { INSPECTOR_SECTIONS, type InspectorSection } from "../components/inspector/Inspector"

interface InspectorState {
  section: InspectorSection
  setSection: (section: InspectorSection) => void
}

function isInspectorSection(value: string): value is InspectorSection {
  return INSPECTOR_SECTIONS.some((section) => section === value)
}

export const useInspectorStore = create<InspectorState>()(
  persist(
    (set) => ({
      section: "changes",
      setSection: (section) => set({ section }),
    }),
    {
      name: "kanna-inspector",
      merge: (persisted, current) => {
        const section = typeof persisted === "object" && persisted !== null && "section" in persisted && typeof persisted.section === "string" && isInspectorSection(persisted.section)
          ? persisted.section
          : current.section
        return { ...current, section }
      },
    },
  ),
)
