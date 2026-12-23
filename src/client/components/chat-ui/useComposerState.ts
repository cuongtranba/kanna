import { useCallback, useMemo } from "react"
import { FULL_ACCESS_HARNESS, type HarnessProfile } from "#shared/harness-profile.ts"
import { composerWithHarnessDefaults } from "#client/lib/harnessDefaults.ts"
import { NEW_CHAT_COMPOSER_ID, useChatPreferencesStore, type ComposerState } from "#client/stores/chatPreferencesStore.ts"
import { selectCodexModels, useCodexModelsStore } from "#client/stores/codexModelsStore.ts"

export function useComposerState(chatId: string | null | undefined, harness: HarnessProfile = FULL_ACCESS_HARNESS) {
  const composerChatId = chatId ?? NEW_CHAT_COMPOSER_ID
  const stored = useChatPreferencesStore((state) => state.chatStates[composerChatId])
  const explicitChoice = useChatPreferencesStore((state) => state.explicitComposerIds.has(composerChatId))
  const liveCodexModels = useCodexModelsStore(selectCodexModels)
  const composerState = useMemo<ComposerState>(() => {
    const base = stored ?? useChatPreferencesStore.getState().getComposerState(composerChatId)
    return chatId || explicitChoice ? base : composerWithHarnessDefaults(base, harness)
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- an unstored composer resolves Codex's live default from the store, so it re-derives when model/list arrives
  }, [chatId, composerChatId, explicitChoice, harness, liveCodexModels, stored])

  const chooseModel = useCallback((model: string) => {
    const store = useChatPreferencesStore.getState()
    if (!chatId) store.setComposerState(composerChatId, composerState)
    store.setChatComposerModel(composerChatId, model)
  }, [chatId, composerChatId, composerState])

  return { composerState, chooseModel }
}
