import type { SpeechPort } from "#client/ports/speechPort.ts"
import type { SpeechEngineReply, SpeechEngineRequest } from "#client/lib/voice/speechEngineProtocol.ts"

export interface FakeSpeechPort extends SpeechPort {
  readonly downloads: string[]
  readonly requests: SpeechEngineRequest["type"][]
  readonly microphone: { isOpen: boolean; deniedWith: Error | null }
  speak(pcm: Float32Array): void
  hear(reply: SpeechEngineReply): void
}

export function createFakeSpeechPort(finalWords: readonly string[] = []): FakeSpeechPort {
  const downloads: string[] = []
  const requests: SpeechEngineRequest["type"][] = []
  const microphone: FakeSpeechPort["microphone"] = { isOpen: false, deniedWith: null }
  let onAudio: ((pcm: Float32Array) => void) | null = null
  let reply: ((reply: SpeechEngineReply) => void) | null = null
  const commit = JSON.stringify([{ type: "commit", words: finalWords.map((text) => ({ text })) }])

  return {
    downloads,
    requests,
    microphone,
    speak: (pcm) => onAudio?.(pcm),
    hear: (message) => reply?.(message),
    isAvailable: () => true,
    locale: () => "vi-VN",
    hasAsset: async (url) => downloads.includes(url),
    async loadAsset(url, onProgress) {
      downloads.push(url)
      onProgress(1)
      return new ArrayBuffer(4)
    },
    async openMicrophone(listener) {
      if (microphone.deniedWith) throw microphone.deniedWith
      onAudio = listener
      microphone.isOpen = true
      return () => {
        microphone.isOpen = false
        onAudio = null
      }
    },
    startEngine(onReply) {
      reply = onReply
      return {
        send(request) {
          requests.push(request.type)
          if (request.type === "load") queueMicrotask(() => onReply({ type: "loaded" }))
          if (request.type === "finish") queueMicrotask(() => onReply({ type: "finished", events: commit }))
        },
        stop() {
          reply = null
        },
      }
    },
  }
}
