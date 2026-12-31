import { expect, test } from "vite-plus/test"
import { createFakeSpeechPort } from "#client/adapters/testing/fakeSpeechPort.ts"
import { createVoiceDictation, type DictationSink } from "#client/lib/voice/voiceDictation.ts"

function recordingSink() {
  const heard = { commits: [] as string[], partials: [] as string[], failures: [] as string[] }
  const sink: DictationSink = {
    progress: () => {},
    partial: (text) => heard.partials.push(text),
    commit: (text) => heard.commits.push(text),
    failed: (error) => heard.failures.push(error.message),
  }
  return { heard, sink }
}

test("streams microphone audio to the engine and delivers committed words", async () => {
  const port = createFakeSpeechPort()
  const dictation = createVoiceDictation(port)
  const { heard, sink } = recordingSink()

  await dictation.start("vi", sink)
  port.speak(new Float32Array(640))
  port.hear({ type: "events", events: JSON.stringify([{ type: "partial", open: [{ text: "xin" }], tail: [] }]) })
  port.hear({ type: "events", events: JSON.stringify([{ type: "commit", words: [{ text: "Xin" }, { text: "chào." }] }]) })

  expect(port.requests).toEqual(["load", "start", "audio"])
  expect(heard.partials).toEqual(["xin", ""])
  expect(heard.commits).toEqual(["Xin chào."])
})

test("stopping closes the microphone and delivers the words the engine still held", async () => {
  const port = createFakeSpeechPort(["sửa", "lỗi"])
  const dictation = createVoiceDictation(port)
  const { heard, sink } = recordingSink()

  await dictation.start("vi", sink)
  await dictation.stop()

  expect(port.microphone.isOpen).toBe(false)
  expect(heard.commits).toEqual(["sửa lỗi"])
})

test("a second recording in the same language downloads nothing again", async () => {
  const port = createFakeSpeechPort()
  const dictation = createVoiceDictation(port)
  const { sink } = recordingSink()

  await dictation.start("vi", sink)
  await dictation.stop()
  const downloadsAfterFirst = port.downloads.length
  await dictation.start("vi", sink)

  expect(downloadsAfterFirst).toBe(3)
  expect(port.downloads.length).toBe(3)
})

test("a refused microphone fails the start and leaves no session behind", async () => {
  const port = createFakeSpeechPort()
  port.microphone.deniedWith = new Error("Microphone access was denied.")
  const dictation = createVoiceDictation(port)
  const { heard, sink } = recordingSink()

  await expect(dictation.start("vi", sink)).rejects.toThrow("Microphone access was denied.")
  await dictation.stop()

  expect(port.microphone.isOpen).toBe(false)
  expect(heard.commits).toEqual([])
})

test("an engine failure mid-recording closes the microphone and reports it", async () => {
  const port = createFakeSpeechPort()
  const dictation = createVoiceDictation(port)
  const { heard, sink } = recordingSink()

  await dictation.start("vi", sink)
  port.hear({ type: "error", message: "out of memory" })

  expect(port.microphone.isOpen).toBe(false)
  expect(heard.failures).toEqual(["out of memory"])
})
