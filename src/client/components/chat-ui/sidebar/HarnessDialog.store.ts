import { createScopedStore } from "../../../lib/createScopedStore"
import type { HarnessDefaultProvider, HarnessProfile, HarnessSection } from "../../../../shared/harness-profile"
import { draftFromHarness, type HarnessDraft, type HarnessProviderDraft } from "../../../lib/harnessDraft"

interface DraftState {
  draft: HarnessDraft
  error: string | null
  patch: (patch: Partial<HarnessDraft>) => void
  setSection: (section: HarnessSection, on: boolean) => void
  setProvider: (provider: HarnessDefaultProvider, patch: Partial<HarnessProviderDraft>) => void
  fail: (error: string | null) => void
  reset: (profile: HarnessProfile) => void
}

export const harnessDraftStore = createScopedStore<{ profile: HarnessProfile }, DraftState>(
  "HarnessDialogDraft",
  (init) => (set) => ({
    draft: draftFromHarness(init.profile),
    error: null,
    patch: (patch) => set((state) => ({ draft: { ...state.draft, ...patch }, error: null })),
    setSection: (section, on) => set((state) => ({
      draft: { ...state.draft, sections: { ...state.draft.sections, [section]: on } },
    })),
    setProvider: (provider, patch) => set((state) => ({
      draft: {
        ...state.draft,
        providers: { ...state.draft.providers, [provider]: { ...state.draft.providers[provider], ...patch } },
      },
      error: null,
    })),
    fail: (error) => set({ error }),
    reset: (profile) => set({ draft: draftFromHarness(profile), error: null }),
  }),
)
