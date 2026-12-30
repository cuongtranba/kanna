import { create, type StoreApi, type UseBoundStore } from "zustand"
import { persist } from "zustand/middleware"
import { toError } from "#shared/errors.ts"
import { isJsonObject } from "#shared/json.ts"
import { speechAdapter } from "#client/adapters/speech.adapter.ts"
import { asJsonValue } from "#client/lib/asJsonValue.ts"
import { nextSpeechLanguage, preferredSpeechLanguage, speechLanguage, type SpeechLanguageCode } from "#client/lib/voice/speechModels.ts"
import { createVoiceDictation, type DictationSink, type VoiceDictation } from "#client/lib/voice/voiceDictation.ts"
import type { VoiceStatus } from "#client/lib/voice/voiceStatus.ts"
import { localPersistStorage } from "#client/stores/localPersistStorage.ts"

type InsertText = (text: string) => void

export interface VoiceInputState extends VoiceStatus {
  readonly available: boolean
  readonly owner: string | null
  readonly language: SpeechLanguageCode
  toggle: (owner: string, insert: InsertText) => Promise<void>
  release: (owner: string) => Promise<void>
  acceptDownload: () => Promise<void>
  declineDownload: () => void
  switchLanguage: () => Promise<void>
}

const AT_REST = { phase: "idle", progress: null, partial: "" } as const

export function createVoiceInputStore(dictation: VoiceDictation): UseBoundStore<StoreApi<VoiceInputState>> {
  let insertText: InsertText | null = null

  return create<VoiceInputState>()(
    persist(
      (set, get) => {
        const sink: DictationSink = {
          progress: (progress) => set({ progress }),
          partial: (partial) => set({ partial }),
          commit: (text) => insertText?.(text),
          failed: (error) => set({ ...AT_REST, error: error.message }),
        }
        const start = async (owner: string) => {
          set({ ...AT_REST, owner, phase: "preparing", error: null })
          try {
            await dictation.start(get().language, sink)
            set({ phase: "listening", progress: null })
          } catch (error) {
            set({ ...AT_REST, error: toError(error).message })
          }
        }
        const begin = async (owner: string, insert: InsertText) => {
          insertText = insert
          try {
            if (await dictation.needsDownload(get().language)) set({ ...AT_REST, owner, phase: "consent", error: null })
            else await start(owner)
          } catch (error) {
            set({ ...AT_REST, owner, error: toError(error).message })
          }
        }
        const stop = async () => {
          set({ phase: "finishing" })
          try {
            await dictation.stop()
            set({ ...AT_REST, owner: null })
          } catch (error) {
            set({ ...AT_REST, error: toError(error).message })
          }
        }

        return {
          ...AT_REST,
          available: dictation.isAvailable(),
          owner: null,
          error: null,
          language: preferredSpeechLanguage(dictation.locale()),
          toggle: async (owner, insert) => {
            const { phase, owner: current } = get()
            if (phase === "idle") await begin(owner, insert)
            else if (phase === "listening" && current === owner) await stop()
          },
          release: async (owner) => {
            const { phase, owner: current } = get()
            if (current !== owner) return
            if (phase === "listening") await stop()
            else if (phase === "idle" || phase === "consent") set({ ...AT_REST, owner: null, error: null })
          },
          switchLanguage: async () => {
            const { phase, owner, language } = get()
            set({ language: nextSpeechLanguage(language) })
            if (phase !== "listening" || owner === null || insertText === null) return
            const insert = insertText
            await stop()
            await begin(owner, insert)
          },
          acceptDownload: async () => {
            const { phase, owner } = get()
            if (phase === "consent" && owner !== null) await start(owner)
          },
          declineDownload: () => {
            if (get().phase === "consent") set({ ...AT_REST, owner: null })
          },
        }
      },
      {
        name: "kanna-voice-input",
        storage: localPersistStorage(),
        version: 1,
        partialize: (state) => ({ language: state.language }),
        merge: (persisted, current) => {
          const saved = asJsonValue(persisted)
          const code = isJsonObject(saved) && typeof saved.language === "string" ? saved.language : null
          return code === null ? current : { ...current, language: speechLanguage(code).code }
        },
      },
    ),
  )
}

export const useVoiceInputStore = createVoiceInputStore(createVoiceDictation(speechAdapter))
