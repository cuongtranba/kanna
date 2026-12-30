import { speechLanguage, type SpeechLanguageCode } from "#client/lib/voice/speechModels.ts"

export type VoicePhase = "idle" | "choosing" | "preparing" | "listening" | "finishing"

export interface VoiceStatus {
  readonly phase: VoicePhase
  readonly progress: number | null
  readonly partial: string
  readonly error: string | null
}

export interface VoiceLanguageChoice {
  readonly code: SpeechLanguageCode
  readonly needsDownload: boolean
}

const PARTIAL_TAIL_CHARACTERS = 80

export const VOICE_CHOICE_QUESTION = "Which language will you speak?"
export const VOICE_CHOICE_EXPLANATION =
  "Each speech model understands one language, so speech in another language comes out wrong. The Tiếng Việt model also understands English words inside a Vietnamese sentence. The model is downloaded once and runs in this browser: your audio never leaves this device."

export function voiceButtonLabel(listening: boolean, language: SpeechLanguageCode | null): string {
  if (listening) return "Stop dictation"
  return language === null ? "Dictate" : `Dictate in ${speechLanguage(language).label}`
}

export function voiceChoiceLabel({ code, needsDownload }: VoiceLanguageChoice): string {
  const language = speechLanguage(code)
  return needsDownload ? `${language.label} · ${language.downloadMegabytes} MB` : language.label
}

export function voiceStatusLabel({ phase, progress, partial, error }: VoiceStatus, language: SpeechLanguageCode): string {
  if (error !== null) return error
  const label = speechLanguage(language).label
  if (phase === "preparing") {
    return progress === null ? `Preparing the ${label} speech model…` : `Downloading the ${label} speech model… ${Math.round(progress * 100)}%`
  }
  if (phase === "finishing") return "Finishing…"
  if (partial.length === 0) return `Listening for ${label}…`
  return partial.length > PARTIAL_TAIL_CHARACTERS ? `…${partial.slice(-PARTIAL_TAIL_CHARACTERS)}` : partial
}
