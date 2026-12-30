import type { SpeechEngineLink, SpeechPort } from "#client/ports/speechPort.ts"
import type { SpeechEngineReply } from "#client/lib/voice/speechEngineProtocol.ts"
import { SPEECH_ENGINE_URL, SPEECH_VAD_URL, speechLanguage, type SpeechLanguageCode } from "#client/lib/voice/speechModels.ts"
import { parseSpeechEvents, wordsToText } from "#client/lib/voice/speechTranscript.ts"

export interface DictationSink {
  progress(fraction: number | null): void
  partial(text: string): void
  commit(text: string): void
  failed(error: Error): void
}

export interface VoiceDictation {
  isAvailable(): boolean
  locale(): string
  needsDownload(language: SpeechLanguageCode): Promise<boolean>
  start(language: SpeechLanguageCode, sink: DictationSink): Promise<void>
  stop(): Promise<void>
}

interface Waiting {
  resolve: () => void
  reject: (error: Error) => void
}

const ignoreProgress = () => {}

export function createVoiceDictation(port: SpeechPort): VoiceDictation {
  const loaded = new Set<SpeechLanguageCode>()
  let engine: SpeechEngineLink | null = null
  let waiting: Waiting | null = null
  let sink: DictationSink | null = null
  let closeMicrophone: (() => void) | null = null

  const releaseMicrophone = () => {
    closeMicrophone?.()
    closeMicrophone = null
  }
  const deliver = (events: string) => {
    for (const event of parseSpeechEvents(events)) {
      const text = wordsToText(event.words)
      if (event.type === "partial") {
        sink?.partial(text)
      } else if (text.length > 0) {
        sink?.commit(text)
        sink?.partial("")
      }
    }
  }
  const settle = (error: Error | null) => {
    const settled = waiting
    waiting = null
    if (error === null) settled?.resolve()
    else if (settled) settled.reject(error)
    else sink?.failed(error)
  }
  const breakDown = (error: Error) => {
    releaseMicrophone()
    engine?.stop()
    engine = null
    loaded.clear()
    settle(error)
    sink = null
  }
  const onReply = (reply: SpeechEngineReply) => {
    if (reply.type === "error") {
      breakDown(new Error(reply.message))
      return
    }
    if (reply.type !== "loaded") deliver(reply.events)
    if (reply.type !== "events") settle(null)
  }
  const nextReply = () => new Promise<void>((resolve, reject) => {
    waiting = { resolve, reject }
  })
  const load = async (language: SpeechLanguageCode, link: SpeechEngineLink, onProgress: DictationSink["progress"]) => {
    if (loaded.has(language)) return
    const [binary, model, vad] = await Promise.all([
      port.loadAsset(SPEECH_ENGINE_URL, ignoreProgress),
      port.loadAsset(speechLanguage(language).modelUrl, onProgress),
      port.loadAsset(SPEECH_VAD_URL, ignoreProgress),
    ])
    const ready = nextReply()
    link.send({ type: "load", language, engine: binary, model, vad })
    await ready
    loaded.add(language)
  }

  return {
    isAvailable: () => port.isAvailable(),
    locale: () => port.locale(),
    needsDownload: async (language) => !loaded.has(language) && !(await port.hasAsset(speechLanguage(language).modelUrl)),
    async start(language, target) {
      const link = engine ?? port.startEngine(onReply, breakDown)
      engine = link
      await load(language, link, target.progress)
      sink = target
      link.send({ type: "start", language })
      try {
        closeMicrophone = await port.openMicrophone((pcm) => link.send({ type: "audio", pcm }))
      } catch (error) {
        sink = null
        link.send({ type: "finish" })
        throw error
      }
    },
    async stop() {
      releaseMicrophone()
      if (engine === null || sink === null) return
      const finished = nextReply()
      engine.send({ type: "finish" })
      await finished
      sink = null
    },
  }
}
