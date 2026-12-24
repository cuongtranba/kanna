import { useCallback, useMemo } from "react"
import { FULL_ACCESS_HARNESS, type HarnessProfile } from "#shared/harness-profile.ts"
import { chooseSeededModel, seededComposerState } from "#client/lib/harnessDefaults.ts"
import { NEW_CHAT_COMPOSER_ID, useChatPreferencesStore, type ComposerState } from "#client/stores/chatPreferencesStore.ts"
import { selectCodexModels, useCodexModelsStore } from "#client/stores/codexModelsStore.ts"

export function useSeededComposer(composerId: string, harness: HarnessProfile): ComposerState {
  const stored = useChatPreferencesStore((state) => state.chatStates[composerId])
  const explicitChoice = useChatPreferencesStore((state) => state.explicitComposerIds.has(composerId))
  const defaultProvider = useChatPreferencesStore((state) => state.defaultProvider)
  const providerDefaults = useChatPreferencesStore((state) => state.providerDefaults)
  const liveCodexModels = useCodexModelsStore(selectCodexModels)
  return useMemo<ComposerState>(
    () => seededComposerState(composerId, harness),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- seededComposerState reads these from the stores, so the composer re-derives when any of them changes
    [composerId, harness, stored, explicitChoice, defaultProvider, providerDefaults, liveCodexModels],
  )
}

export function useComposerState(chatId: string | null | undefined, harness: HarnessProfile = FULL_ACCESS_HARNESS) {
  const composerChatId = chatId ?? NEW_CHAT_COMPOSER_ID
  const seed = chatId ? FULL_ACCESS_HARNESS : harness
  const composerState = useSeededComposer(composerChatId, seed)
  const { provider } = composerState
  const chooseModel = useCallback(
    (model: string) => chooseSeededModel(composerChatId, seed, provider, model),
    [composerChatId, seed, provider],
  )
  return { composerState, chooseModel }
}
