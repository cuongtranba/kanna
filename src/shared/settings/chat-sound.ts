import { isChatSoundId, isChatSoundPreference } from "#shared/app-settings-types.ts"
import type { ChatSoundId, ChatSoundPreference } from "#shared/core-types.ts"

export const DEFAULT_CHAT_SOUND_PREFERENCE: ChatSoundPreference = "always"
export const DEFAULT_CHAT_SOUND_ID: ChatSoundId = "funk"

export function normalizeChatSoundPreference<T>(value: T): ChatSoundPreference {
  return isChatSoundPreference(value) ? value : DEFAULT_CHAT_SOUND_PREFERENCE
}

export function normalizeChatSoundId<T>(value: T): ChatSoundId {
  return isChatSoundId(value) ? value : DEFAULT_CHAT_SOUND_ID
}
