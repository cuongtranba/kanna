import { speechLanguage, type SpeechLanguageCode } from "#client/lib/voice/speechModels.ts"

export type VoicePhase = "idle" | "consent" | "preparing" | "listening" | "finishing"

export interface VoiceStatus {
  readonly phase: VoicePhase
  readonly progress: number | null
  readonly partial: string
  readonly error: string | null
}

const PARTIAL_TAIL_CHARACTERS = 80

export function voiceConsentText(code: SpeechLanguageCode): string {
  const language = speechLanguage(code)
  return `Voice input needs a one-time ${language.downloadMegabytes} MB download of the ${language.label} speech model. It runs in this browser, so your audio never leaves this device.`
}

export function voiceStatusLabel({ phase, progress, partial, error }: VoiceStatus): string {
  if (error !== null) return error
  if (phase === "preparing") {
    return progress === null ? "Preparing the speech model…" : `Downloading the speech model… ${Math.round(progress * 100)}%`
  }
  if (phase === "finishing") return "Finishing…"
  if (partial.length === 0) return "Listening…"
  return partial.length > PARTIAL_TAIL_CHARACTERS ? `…${partial.slice(-PARTIAL_TAIL_CHARACTERS)}` : partial
}
