import { isHarnessDefaultProvider, type HarnessProfile } from "#shared/harness-profile.ts"
import { normalizeProviderModelId } from "#shared/provider-model-types.ts"
import { withComposerReasoningEffort, type ComposerState } from "#client/stores/chatPreferencesStore.ts"

export function composerWithHarnessDefaults(state: ComposerState, harness: HarnessProfile): ComposerState {
  if (!isHarnessDefaultProvider(state.provider)) return state
  const preferred = harness.defaults[state.provider]
  if (preferred === undefined) return state
  const withModel = preferred.model === undefined
    ? state
    : { ...state, model: normalizeProviderModelId(state.provider, preferred.model, preferred.model) }
  return preferred.effort === undefined ? withModel : withComposerReasoningEffort(withModel, preferred.effort)
}
