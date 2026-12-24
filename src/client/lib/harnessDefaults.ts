import { isHarnessDefaultProvider, type HarnessProfile } from "#shared/harness-profile.ts"
import { normalizeProviderModelId } from "#shared/provider-model-types.ts"
import type { AgentProvider } from "#shared/types.ts"
import { useChatPreferencesStore, withComposerReasoningEffort, type ComposerState } from "#client/stores/chatPreferencesStore.ts"

export function composerWithHarnessDefaults(state: ComposerState, harness: HarnessProfile): ComposerState {
  if (!isHarnessDefaultProvider(state.provider)) return state
  const preferred = harness.defaults[state.provider]
  if (preferred === undefined) return state
  const withModel = preferred.model === undefined
    ? state
    : { ...state, model: normalizeProviderModelId(state.provider, preferred.model, preferred.model) }
  return preferred.effort === undefined ? withModel : withComposerReasoningEffort(withModel, preferred.effort)
}

export function seededComposerState(composerId: string, harness: HarnessProfile): ComposerState {
  const { explicitComposerIds, getComposerState } = useChatPreferencesStore.getState()
  const stored = getComposerState(composerId)
  return explicitComposerIds.has(composerId) ? stored : composerWithHarnessDefaults(stored, harness)
}

export function chooseSeededModel(composerId: string, harness: HarnessProfile, provider: AgentProvider, model: string): void {
  const store = useChatPreferencesStore.getState()
  if (store.getComposerState(composerId).provider !== provider) store.resetChatComposerFromProvider(composerId, provider)
  store.setComposerState(composerId, seededComposerState(composerId, harness))
  store.setChatComposerModel(composerId, model)
}
