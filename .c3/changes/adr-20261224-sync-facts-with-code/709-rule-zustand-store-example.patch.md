---
target: rule-zustand-store
scope: block
base: rule-zustand-store#n17149@v1:sha256:4102307f524407ab385d52e2f7dbc073a24b849af60e3e486ae25c2977e61106
---

ts
// src/client/stores/preferences.ts
import { create } from "zustand"                                // REQUIRED: zustand create import
import { persist } from "zustand/middleware"                    // REQUIRED for persisted stores; OPTIONAL otherwise
import { isFontScaleStep, type FontScaleStep } from "#shared/design/typography.ts"
import { isJsonObject, type JsonObject, type JsonValue } from "#shared/json.ts"
import { asJsonValue } from "#client/lib/asJsonValue.ts"

interface PreferencesState {                                    // REQUIRED: named state interface
  autoResumeOnRateLimit: boolean
  setAutoResumeOnRateLimit: (value: boolean) => void            // REQUIRED: setters live in the state shape
  typographyOverride?: FontScaleStep
  typographyServerDefaultCache?: FontScaleStep
  setTypographyOverride: (step: FontScaleStep) => void
  clearTypographyOverride: () => void
  cacheTypographyServerDefault: (step: FontScaleStep) => void
}

export function migratePreferencesState(                        // REQUIRED when version > 0
  persistedState: JsonValue,
): Pick<PreferencesState, "autoResumeOnRateLimit" | "typographyOverride" | "typographyServerDefaultCache"> {
  const persisted: JsonObject | null = isJsonObject(persistedState) ? persistedState : null
  const typographyOverride = stepOrUndefined(persisted?.typographyOverride)
  const typographyServerDefaultCache = stepOrUndefined(persisted?.typographyServerDefaultCache)
  return {
    autoResumeOnRateLimit: Boolean(persisted?.autoResumeOnRateLimit),
    typographyOverride,
    typographyServerDefaultCache,
  }
}

function stepOrUndefined(value: JsonValue | undefined): FontScaleStep | undefined {
  if (typeof value !== "string") return undefined
  return isFontScaleStep(value) ? value : undefined
}

export const usePreferencesStore = create<PreferencesState>()(  // REQUIRED: single exported hook named use<Concern>Store
  persist(
    (set) => ({
      autoResumeOnRateLimit: false,
      setAutoResumeOnRateLimit: (value) => set({ autoResumeOnRateLimit: value }),
      typographyOverride: undefined,
      typographyServerDefaultCache: undefined,
      setTypographyOverride: (step) => set({ typographyOverride: step }),
      clearTypographyOverride: () => set({ typographyOverride: undefined }),
      cacheTypographyServerDefault: (step) => set({ typographyServerDefaultCache: step }),
    }),
    {
      name: "kanna-preferences",                                // REQUIRED: stable storage key
      version: 2,
      migrate: (persistedState) => migratePreferencesState(asJsonValue(persistedState)),
    },
  ),
)
