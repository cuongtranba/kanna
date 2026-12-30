import { create, type StoreApi, type UseBoundStore } from "zustand"
import { persist, type PersistStorage } from "zustand/middleware"
import { toError } from "#shared/errors.ts"
import { isJsonObject } from "#shared/json.ts"
import { speechAdapter } from "#client/adapters/speech.adapter.ts"
import { asJsonValue } from "#client/lib/asJsonValue.ts"
import { findSpeechLanguage, SPEECH_LANGUAGES, type SpeechLanguageCode } from "#client/lib/voice/speechModels.ts"
import { createVoiceDictation, type DictationSink, type VoiceDictation } from "#client/lib/voice/voiceDictation.ts"
import type { VoiceLanguageChoice, VoiceStatus } from "#client/lib/voice/voiceStatus.ts"
import { localPersistStorage } from "#client/stores/localPersistStorage.ts"

type InsertText = (text: string) => void

interface SavedVoiceInput {
  language: string | null
}

export interface VoiceInputState extends VoiceStatus {
  readonly available: boolean
  readonly owner: string | null
  readonly language: SpeechLanguageCode | null
  readonly choices: readonly VoiceLanguageChoice[]
  toggle: (owner: string, insert: InsertText) => Promise<void>
  release: (owner: string) => Promise<void>
  chooseLanguage: (language: SpeechLanguageCode) => Promise<void>
  dismissChoice: () => void
  changeLanguage: () => Promise<void>
}

const AT_REST = { phase: "idle", progress: null, partial: "", choices: [] } as const

export function createVoiceInputStore(
  dictation: VoiceDictation,
  storage: PersistStorage<SavedVoiceInput> | undefined = localPersistStorage<SavedVoiceInput>(),
): UseBoundStore<StoreApi<VoiceInputState>> {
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
        const start = async (owner: string, language: SpeechLanguageCode) => {
          set({ ...AT_REST, owner, language, phase: "preparing", error: null })
          try {
            await dictation.start(language, sink)
            set({ phase: "listening", progress: null })
          } catch (error) {
            set({ ...AT_REST, error: toError(error).message })
          }
        }
        const ask = async (owner: string) => {
          try {
            const choices = await Promise.all(
              SPEECH_LANGUAGES.map(async ({ code }) => ({ code, needsDownload: await dictation.needsDownload(code) })),
            )
            set({ ...AT_REST, owner, phase: "choosing", choices, error: null })
          } catch (error) {
            set({ ...AT_REST, owner, error: toError(error).message })
          }
        }
        const begin = async (owner: string) => {
          const { language } = get()
          try {
            if (language === null || (await dictation.needsDownload(language))) await ask(owner)
            else await start(owner, language)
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
          language: null,
          toggle: async (owner, insert) => {
            const { phase, owner: current } = get()
            if (phase === "idle") {
              insertText = insert
              await begin(owner)
            } else if (phase === "listening" && current === owner) await stop()
          },
          release: async (owner) => {
            const { phase, owner: current } = get()
            if (current !== owner) return
            if (phase === "listening") await stop()
            else if (phase === "idle" || phase === "choosing") set({ ...AT_REST, owner: null, error: null })
          },
          chooseLanguage: async (language) => {
            const { phase, owner } = get()
            if (phase === "choosing" && owner !== null) await start(owner, language)
          },
          dismissChoice: () => {
            if (get().phase === "choosing") set({ ...AT_REST, owner: null })
          },
          changeLanguage: async () => {
            const { phase, owner } = get()
            if (owner === null || (phase !== "listening" && phase !== "idle")) return
            if (phase === "listening") await stop()
            await ask(owner)
          },
        }
      },
      {
        name: "kanna-voice-language",
        storage,
        version: 1,
        partialize: (state) => ({ language: state.language }),
        merge: (persisted, current) => {
          const saved = asJsonValue(persisted)
          const code = isJsonObject(saved) && typeof saved.language === "string" ? saved.language : ""
          return { ...current, language: findSpeechLanguage(code)?.code ?? null }
        },
      },
    ),
  )
}

export const useVoiceInputStore = createVoiceInputStore(createVoiceDictation(speechAdapter))
