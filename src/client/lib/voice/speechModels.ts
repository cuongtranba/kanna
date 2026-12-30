const MODEL_REVISION = "0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239"
const MODEL_BASE = `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${MODEL_REVISION}/models`

export const SPEECH_ENGINE_URL = "/tinyasr/tinyasr.wasm"
export const SPEECH_VAD_URL = `${MODEL_BASE}/silero_vad.onnx.gz`

export const SPEECH_LANGUAGES = [
  { code: "vi", label: "Tiếng Việt", downloadMegabytes: 35, modelUrl: `${MODEL_BASE}/vi.tzf.gz` },
  { code: "en", label: "English", downloadMegabytes: 32, modelUrl: `${MODEL_BASE}/en-ru-uk.tzf.gz` },
] as const

export type SpeechLanguage = (typeof SPEECH_LANGUAGES)[number]
export type SpeechLanguageCode = SpeechLanguage["code"]

export function findSpeechLanguage(code: string): SpeechLanguage | null {
  return SPEECH_LANGUAGES.find((language) => language.code === code) ?? null
}

export function speechLanguage(code: SpeechLanguageCode): SpeechLanguage {
  return findSpeechLanguage(code) ?? SPEECH_LANGUAGES[0]
}
