import { create } from "zustand"
import { persist } from "zustand/middleware"
import { localPersistStorage } from "#client/stores/localPersistStorage.ts"
import type { InspectorReview } from "#client/components/inspector/reviewTarget.tsx"
import { INSPECTOR_SECTIONS, type InspectorFocusMode, type InspectorFocusRequest, type InspectorSection } from "#client/components/inspector/Inspector.tsx"

interface InspectorState {
  section: InspectorSection
  setSection: (section: InspectorSection) => void
  focusRequest: InspectorFocusRequest | null
  requestFocus: (mode: InspectorFocusMode) => void
  consumeFocus: (nonce: number) => void
  review: { chatId: string; target: InspectorReview } | null
  openReview: (chatId: string, target: InspectorReview) => void
  closeReview: () => void
}

function isInspectorSection(value: string): value is InspectorSection {
  return INSPECTOR_SECTIONS.some((section) => section === value)
}

export const useInspectorStore = create<InspectorState>()(
  persist(
    (set, get) => ({
      section: "overview",
      setSection: (section) => set({ section, review: null }),
      review: null,
      openReview: (chatId, target) => set({ review: { chatId, target } }),
      closeReview: () => set({ review: null }),
      focusRequest: null,
      requestFocus: (mode) => set({ focusRequest: { nonce: (get().focusRequest?.nonce ?? 0) + 1, mode } }),
      consumeFocus: (nonce) => {
        if (get().focusRequest?.nonce === nonce) set({ focusRequest: null })
      },
    }),
    {
      name: "kanna-inspector",
      storage: localPersistStorage(),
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
