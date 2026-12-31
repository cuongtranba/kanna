import { errorMessage } from "#shared/errors.ts"
import type { SpeechEngineReply, SpeechEngineRequest } from "#client/lib/voice/speechEngineProtocol.ts"

type WasmFunction = (...args: number[]) => number

interface SpeechEngine {
  load(language: string, model: Uint8Array, vad: Uint8Array): void
  start(language: string): void
  push(pcm: Float32Array): string
  finish(): string
}

const ERROR_BYTES = 512
const LIBRARY_DEFAULT_BEAM = 0
const NO_EVENTS = "[]"

function isWasmFunction(value: WebAssembly.ExportValue | undefined): value is WasmFunction {
  return typeof value === "function"
}

function createSpeechEngine(binary: ArrayBuffer): SpeechEngine {
  const { exports } = new WebAssembly.Instance(new WebAssembly.Module(binary), {
    env: { now: () => performance.now() / 1000 },
  })
  const memory = exports.memory
  if (!(memory instanceof WebAssembly.Memory)) throw new Error("The speech engine exports no memory")
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  const models = new Map<string, number>()
  let session = 0

  const call = (name: string, ...args: number[]): number => {
    const fn = exports[name]
    if (!isWasmFunction(fn)) throw new Error(`The speech engine lacks ${name}`)
    return fn(...args)
  }
  const store = (bytes: Uint8Array): number => {
    const pointer = call("tinyasr_alloc", bytes.length)
    new Uint8Array(memory.buffer).set(bytes, pointer)
    return pointer
  }
  const release = (pointer: number, length: number) => {
    call("tinyasr_dealloc", pointer, length)
  }
  const textAt = (pointer: number): string => {
    if (pointer === 0) return ""
    const bytes = new Uint8Array(memory.buffer)
    let end = pointer
    while ((bytes[end] ?? 0) !== 0) end += 1
    return decoder.decode(bytes.slice(pointer, end))
  }
  const createOrThrow = (create: (errorPointer: number) => number, fallback: string): number => {
    const errorPointer = call("tinyasr_alloc", ERROR_BYTES)
    new Uint8Array(memory.buffer)[errorPointer] = 0
    const created = create(errorPointer)
    const reason = textAt(errorPointer)
    release(errorPointer, ERROR_BYTES)
    if (created === 0) throw new Error(reason || fallback)
    return created
  }
  const finish = (): string => {
    if (session === 0) return NO_EVENTS
    const events = textAt(call("tinyasr_session_finish", session))
    call("tinyasr_session_free", session)
    session = 0
    return events || NO_EVENTS
  }

  return {
    load(language, model, vad) {
      if (models.has(language)) return
      const modelPointer = store(model)
      const vadPointer = store(vad)
      try {
        models.set(language, createOrThrow(
          (errorPointer) => call("tinyasr_load", modelPointer, model.length, vadPointer, vad.length, errorPointer, ERROR_BYTES),
          "The speech model could not be loaded",
        ))
      } finally {
        release(modelPointer, model.length)
        release(vadPointer, vad.length)
      }
    },
    start(language) {
      finish()
      const model = models.get(language)
      if (model === undefined) throw new Error(`No speech model is loaded for ${language}`)
      const code = encoder.encode(`${language}\0`)
      const codePointer = store(code)
      try {
        session = createOrThrow(
          (errorPointer) => call("tinyasr_session_new", model, codePointer, call("tinyasr_clock"), LIBRARY_DEFAULT_BEAM, 0, errorPointer, ERROR_BYTES),
          "Speech recognition could not start",
        )
      } finally {
        release(codePointer, code.length)
      }
    },
    push(pcm) {
      if (session === 0) return NO_EVENTS
      const byteLength = pcm.length * Float32Array.BYTES_PER_ELEMENT
      const pointer = call("tinyasr_alloc", byteLength)
      new Float32Array(memory.buffer, pointer, pcm.length).set(pcm)
      const events = textAt(call("tinyasr_session_push", session, pointer, pcm.length))
      release(pointer, byteLength)
      return events || NO_EVENTS
    },
    finish,
  }
}

let engine: SpeechEngine | null = null

function answer(request: SpeechEngineRequest): SpeechEngineReply | null {
  if (request.type === "load") {
    engine ??= createSpeechEngine(request.engine)
    engine.load(request.language, new Uint8Array(request.model), new Uint8Array(request.vad))
    return { type: "loaded" }
  }
  if (engine === null) throw new Error("The speech engine is not loaded")
  if (request.type === "start") {
    engine.start(request.language)
    return null
  }
  if (request.type === "audio") {
    const events = engine.push(request.pcm)
    return events === NO_EVENTS ? null : { type: "events", events }
  }
  return { type: "finished", events: engine.finish() }
}

self.addEventListener("message", ({ data }: MessageEvent<SpeechEngineRequest>) => {
  const reply = (message: SpeechEngineReply) => self.postMessage(message)
  try {
    const message = answer(data)
    if (message) reply(message)
  } catch (error) {
    reply({ type: "error", message: errorMessage(error) })
  }
})
