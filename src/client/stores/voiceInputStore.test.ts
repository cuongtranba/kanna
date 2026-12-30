import { expect, test } from "vite-plus/test"
import { createFakeSpeechPort } from "#client/adapters/testing/fakeSpeechPort.ts"
import { createVoiceDictation } from "#client/lib/voice/voiceDictation.ts"
import { createVoiceInputStore } from "#client/stores/voiceInputStore.ts"

test("toggling starts listening, inserts what was said, and toggling again returns to rest", async () => {
  const port = createFakeSpeechPort(["chạy", "test"])
  const store = createVoiceInputStore(createVoiceDictation(port))
  const inserted: string[] = []
  const insert = (text: string) => inserted.push(text)

  await store.getState().toggle("chat-1", insert)
  await store.getState().acceptDownload()
  expect(store.getState()).toMatchObject({ phase: "listening", owner: "chat-1", language: "vi" })

  await store.getState().toggle("chat-1", insert)
  expect(store.getState()).toMatchObject({ phase: "idle", owner: null, error: null })
  expect(inserted).toEqual(["chạy test"])
})

test("another composer cannot take over a recording in progress", async () => {
  const port = createFakeSpeechPort()
  const store = createVoiceInputStore(createVoiceDictation(port))

  await store.getState().toggle("chat-1", () => {})
  await store.getState().acceptDownload()
  await store.getState().toggle("chat-2", () => {})

  expect(store.getState()).toMatchObject({ phase: "listening", owner: "chat-1" })
})

test("a refused microphone shows its reason on the composer that asked", async () => {
  const port = createFakeSpeechPort()
  port.microphone.deniedWith = new Error("Microphone access was denied.")
  const store = createVoiceInputStore(createVoiceDictation(port))

  await store.getState().toggle("chat-1", () => {})
  await store.getState().acceptDownload()

  expect(store.getState()).toMatchObject({ phase: "idle", owner: "chat-1", error: "Microphone access was denied." })
})

test("switching language while listening restarts the recording in the new language", async () => {
  const port = createFakeSpeechPort()
  const store = createVoiceInputStore(createVoiceDictation(port))

  await store.getState().toggle("chat-1", () => {})
  await store.getState().acceptDownload()
  await store.getState().switchLanguage()
  await store.getState().acceptDownload()

  expect(store.getState()).toMatchObject({ phase: "listening", owner: "chat-1", language: "en" })
  expect(port.microphone.isOpen).toBe(true)
})

test("leaving the composer stops its recording", async () => {
  const port = createFakeSpeechPort()
  const store = createVoiceInputStore(createVoiceDictation(port))

  await store.getState().toggle("chat-1", () => {})
  await store.getState().acceptDownload()
  await store.getState().release("chat-1")

  expect(store.getState()).toMatchObject({ phase: "idle", owner: null })
  expect(port.microphone.isOpen).toBe(false)
})

test("the first use asks before downloading the model and a refusal downloads nothing", async () => {
  const port = createFakeSpeechPort()
  const store = createVoiceInputStore(createVoiceDictation(port))

  await store.getState().toggle("chat-1", () => {})
  expect(store.getState()).toMatchObject({ phase: "consent", owner: "chat-1" })

  store.getState().declineDownload()
  expect(store.getState()).toMatchObject({ phase: "idle", owner: null })
  expect(port.downloads).toEqual([])
})

test("once the model is downloaded the next recording starts without asking", async () => {
  const port = createFakeSpeechPort()
  const first = createVoiceInputStore(createVoiceDictation(port))
  await first.getState().toggle("chat-1", () => {})
  await first.getState().acceptDownload()
  await first.getState().toggle("chat-1", () => {})

  const afterReload = createVoiceInputStore(createVoiceDictation(port))
  await afterReload.getState().toggle("chat-1", () => {})

  expect(afterReload.getState()).toMatchObject({ phase: "listening", owner: "chat-1" })
})
