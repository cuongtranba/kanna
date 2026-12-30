import type { SpeechEngineReply, SpeechEngineRequest } from "#client/lib/voice/speechEngineProtocol.ts"

export interface SpeechEngineLink {
  send(request: SpeechEngineRequest): void
  stop(): void
}

export interface SpeechPort {
  isAvailable(): boolean
  locale(): string
  hasAsset(url: string): Promise<boolean>
  loadAsset(url: string, onProgress: (fraction: number | null) => void): Promise<ArrayBuffer>
  openMicrophone(onAudio: (pcm: Float32Array) => void): Promise<() => void>
  startEngine(onReply: (reply: SpeechEngineReply) => void, onCrash: (error: Error) => void): SpeechEngineLink
}
