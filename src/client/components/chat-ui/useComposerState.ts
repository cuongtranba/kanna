import { useCallback, useMemo } from "react"
import { FULL_ACCESS_HARNESS, type HarnessProfile } from "../../../shared/harness-profile"
import { composerWithHarnessDefaults } from "../../lib/harnessDefaults"
import { NEW_CHAT_COMPOSER_ID, useChatPreferencesStore, type ComposerState } from "../../stores/chatPreferencesStore"

export function useComposerState(chatId: string | null | undefined, harness: HarnessProfile = FULL_ACCESS_HARNESS) {
  const composerChatId = chatId ?? NEW_CHAT_COMPOSER_ID
  const stored = useChatPreferencesStore((state) => state.chatStates[composerChatId])
  const explicitChoice = useChatPreferencesStore((state) => state.explicitComposerIds.has(composerChatId))
  const composerState = useMemo<ComposerState>(() => {
    const base = stored ?? useChatPreferencesStore.getState().getComposerState(composerChatId)
    return chatId || explicitChoice ? base : composerWithHarnessDefaults(base, harness)
  }, [chatId, composerChatId, explicitChoice, harness, stored])

  const chooseModel = useCallback((model: string) => {
    const store = useChatPreferencesStore.getState()
    if (!chatId) store.setComposerState(composerChatId, composerState)
    store.setChatComposerModel(composerChatId, model)
  }, [chatId, composerChatId, composerState])

  return { composerState, chooseModel }
}
