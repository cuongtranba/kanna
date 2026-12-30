import { runDetached } from "#client/lib/runDetached.ts"
import type { SpeechPort } from "#client/ports/speechPort.ts"
import type { SpeechEngineReply } from "#client/lib/voice/speechEngineProtocol.ts"

const ASSET_CACHE = "kanna-speech-assets"
const SPEECH_SAMPLE_RATE = 16000

const RESAMPLER_NAME = "kanna-speech-resampler"
const RESAMPLER_SOURCE = `class Resampler extends AudioWorkletProcessor {
  constructor() { super(); this.ratio = sampleRate / ${SPEECH_SAMPLE_RATE}; this.offset = 0; this.lastInput = 0; this.lastSmooth = 0; this.pending = [] }
  process(inputs) {
    const input = inputs[0][0]
    if (!input) return true
    const ratio = this.ratio, length = input.length, smooth = new Float32Array(length)
    for (let i = 0; i < length; i++) {
      const before = i > 0 ? input[i - 1] : this.lastInput, after = i + 1 < length ? input[i + 1] : input[i]
      smooth[i] = ratio >= 2 ? (before + input[i] + after) / 3 : input[i]
    }
    let offset = this.offset
    while (offset < length - 1) {
      const index = Math.floor(offset), fraction = offset - index, from = index < 0 ? this.lastSmooth : smooth[index]
      this.pending.push(from + (smooth[index + 1] - from) * fraction)
      offset += ratio
    }
    this.offset = offset - length
    this.lastInput = input[length - 1]
    this.lastSmooth = smooth[length - 1]
    if (this.pending.length >= 640) {
      const chunk = Float32Array.from(this.pending)
      this.pending = []
      this.port.postMessage(chunk, [chunk.buffer])
    }
    return true
  }
}
registerProcessor("${RESAMPLER_NAME}", Resampler)`

function isGzip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x1f && bytes[1] === 0x8b
}

async function unpack(packed: ArrayBuffer): Promise<ArrayBuffer> {
  if (!isGzip(new Uint8Array(packed, 0, Math.min(2, packed.byteLength)))) return packed
  return new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
}

async function download(url: string, onProgress: (fraction: number | null) => void): Promise<ArrayBuffer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`The speech model could not be downloaded (HTTP ${response.status})`)
  const total = Number(response.headers.get("content-length") ?? 0)
  const reader = response.body?.getReader()
  if (!reader) return response.arrayBuffer()
  const chunks: ArrayBuffer[] = []
  let received = 0
  onProgress(total > 0 ? 0 : null)
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value.slice().buffer)
    received += value.byteLength
    onProgress(total > 0 ? Math.min(1, received / total) : null)
  }
  return new Blob(chunks).arrayBuffer()
}

async function loadCached(url: string, onProgress: (fraction: number | null) => void): Promise<ArrayBuffer> {
  const cache = await caches.open(ASSET_CACHE)
  const cached = await cache.match(url)
  if (cached) return cached.arrayBuffer()
  const packed = await download(url, onProgress)
  await cache.put(url, new Response(packed, { headers: { "content-type": "application/octet-stream" } }))
  return packed
}

function microphoneError(error: Error): Error {
  if (error.name === "NotAllowedError") return new Error("Microphone access was denied. Allow it in the browser's site settings.")
  if (error.name === "NotFoundError") return new Error("No microphone was found.")
  return error
}

export const speechAdapter: SpeechPort = {
  isAvailable() {
    return typeof navigator !== "undefined"
      && typeof navigator.mediaDevices?.getUserMedia === "function"
      && typeof AudioWorkletNode !== "undefined"
      && typeof WebAssembly !== "undefined"
      && typeof DecompressionStream !== "undefined"
      && typeof caches !== "undefined"
  },
  locale() {
    return typeof navigator === "undefined" ? "en" : navigator.language
  },
  async hasAsset(url) {
    const cache = await caches.open(ASSET_CACHE)
    return (await cache.match(url)) !== undefined
  },
  async loadAsset(url, onProgress) {
    const isRemote = url.startsWith("https://")
    return unpack(await (isRemote ? loadCached(url, onProgress) : download(url, onProgress)))
  },
  async openMicrophone(onAudio) {
    const stream = await navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } })
      .catch((error: Error) => { throw microphoneError(error) })
    const context = new AudioContext()
    const close = () => {
      for (const track of stream.getTracks()) track.stop()
      runDetached("closing the speech audio context", context.close())
    }
    try {
      const moduleUrl = URL.createObjectURL(new Blob([RESAMPLER_SOURCE], { type: "text/javascript" }))
      await context.audioWorklet.addModule(moduleUrl).finally(() => URL.revokeObjectURL(moduleUrl))
      const node = new AudioWorkletNode(context, RESAMPLER_NAME)
      node.port.onmessage = (event: MessageEvent<Float32Array>) => onAudio(event.data)
      context.createMediaStreamSource(stream).connect(node)
      if (context.state === "suspended") await context.resume()
    } catch (error) {
      close()
      throw error
    }
    return close
  },
  startEngine(onReply, onCrash) {
    const worker = new Worker(new URL("../lib/voice/tinyasr.worker.ts", import.meta.url), { type: "module" })
    worker.addEventListener("message", ({ data }: MessageEvent<SpeechEngineReply>) => onReply(data))
    worker.addEventListener("error", () => onCrash(new Error("The speech engine stopped")))
    return {
      send: (request) => worker.postMessage(request),
      stop: () => worker.terminate(),
    }
  },
}
