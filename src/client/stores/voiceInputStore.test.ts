import { expect, test } from "vite-plus/test"
import { createJSONStorage } from "zustand/middleware"
import { createFakeSpeechPort } from "#client/adapters/testing/fakeSpeechPort.ts"
import { createVoiceDictation } from "#client/lib/voice/voiceDictation.ts"
import { createVoiceInputStore } from "#client/stores/voiceInputStore.ts"

function freshStore(port = createFakeSpeechPort()) {
  const saved = new Map<string, string>()
  const storage = createJSONStorage<{ language: string | null }>(() => ({
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  }))
  const open = () => createVoiceInputStore(createVoiceDictation(port), storage)
  return { port, open, store: open() }
}

test("the first use asks which language will be spoken and downloads nothing until one is picked", async () => {
  const { port, store } = freshStore()

  await store.getState().toggle("chat-1", () => {})

  expect(store.getState()).toMatchObject({ phase: "choosing", owner: "chat-1", language: null })
  expect(store.getState().choices).toEqual([
    { code: "vi", needsDownload: true },
    { code: "en", needsDownload: true },
  ])
  expect(port.downloads).toEqual([])
})

test("dismissing the language question downloads nothing and leaves no language chosen", async () => {
  const { port, store } = freshStore()

  await store.getState().toggle("chat-1", () => {})
  store.getState().dismissChoice()

  expect(store.getState()).toMatchObject({ phase: "idle", owner: null, language: null })
  expect(port.downloads).toEqual([])
})

test("picking a language starts listening in it, inserts what was said, and toggling again returns to rest", async () => {
  const { store } = freshStore(createFakeSpeechPort(["chạy", "test"]))
  const inserted: string[] = []
  const insert = (text: string) => inserted.push(text)

  await store.getState().toggle("chat-1", insert)
  await store.getState().chooseLanguage("vi")
  expect(store.getState()).toMatchObject({ phase: "listening", owner: "chat-1", language: "vi" })

  await store.getState().toggle("chat-1", insert)
  expect(store.getState()).toMatchObject({ phase: "idle", owner: null, error: null })
  expect(inserted).toEqual(["chạy test"])
})

test("once a language is picked and downloaded the next recording starts without asking, also after a reload", async () => {
  const { open, store } = freshStore()
  await store.getState().toggle("chat-1", () => {})
  await store.getState().chooseLanguage("vi")
  await store.getState().toggle("chat-1", () => {})

  await store.getState().toggle("chat-1", () => {})
  expect(store.getState()).toMatchObject({ phase: "listening", language: "vi" })
  await store.getState().toggle("chat-1", () => {})

  const afterReload = open()
  await afterReload.getState().toggle("chat-1", () => {})
  expect(afterReload.getState()).toMatchObject({ phase: "listening", owner: "chat-1", language: "vi" })
})

test("changing language while listening stops the recording and asks again, marking what is already downloaded", async () => {
  const { port, store } = freshStore()
  await store.getState().toggle("chat-1", () => {})
  await store.getState().chooseLanguage("vi")

  await store.getState().changeLanguage()

  expect(store.getState()).toMatchObject({ phase: "choosing", owner: "chat-1", language: "vi" })
  expect(store.getState().choices).toEqual([
    { code: "vi", needsDownload: false },
    { code: "en", needsDownload: true },
  ])
  expect(port.microphone.isOpen).toBe(false)

  await store.getState().chooseLanguage("en")
  expect(store.getState()).toMatchObject({ phase: "listening", owner: "chat-1", language: "en" })
  expect(port.microphone.isOpen).toBe(true)
})

test("another composer cannot take over a recording in progress", async () => {
  const { store } = freshStore()

  await store.getState().toggle("chat-1", () => {})
  await store.getState().chooseLanguage("vi")
  await store.getState().toggle("chat-2", () => {})

  expect(store.getState()).toMatchObject({ phase: "listening", owner: "chat-1" })
})

test("a refused microphone shows its reason on the composer that asked", async () => {
  const port = createFakeSpeechPort()
  port.microphone.deniedWith = new Error("Microphone access was denied.")
  const { store } = freshStore(port)

  await store.getState().toggle("chat-1", () => {})
  await store.getState().chooseLanguage("vi")

  expect(store.getState()).toMatchObject({ phase: "idle", owner: "chat-1", error: "Microphone access was denied." })
})

test("leaving the composer stops its recording", async () => {
  const { port, store } = freshStore()

  await store.getState().toggle("chat-1", () => {})
  await store.getState().chooseLanguage("vi")
  await store.getState().release("chat-1")

  expect(store.getState()).toMatchObject({ phase: "idle", owner: null })
  expect(port.microphone.isOpen).toBe(false)
})
