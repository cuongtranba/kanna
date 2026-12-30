import { expect, test } from "vite-plus/test"
import { parseSpeechEvents, wordsToText } from "#client/lib/voice/speechTranscript.ts"

test("joins committed words with spaces and keeps punctuation attached", () => {
  const events = parseSpeechEvents(JSON.stringify([
    { type: "commit", words: [{ text: "Xin", start: 0, end: 0.2 }, { text: "chào", start: 0.2, end: 0.5 }, { text: ".", start: 0.5, end: 0.5, join: true }] },
  ]))
  expect(events.map((event) => [event.type, wordsToText(event.words)])).toEqual([["commit", "Xin chào."]])
})

test("reads a partial as its open words followed by its tail", () => {
  const events = parseSpeechEvents(JSON.stringify([
    { type: "partial", open: [{ text: "sửa" }], tail: [{ text: "lỗi" }] },
    { type: "eou", at: 1.2, p: 0.9 },
  ]))
  expect(events.map((event) => [event.type, wordsToText(event.words)])).toEqual([["partial", "sửa lỗi"]])
})

test("reads engine output that is not an event list as no events", () => {
  expect(parseSpeechEvents("")).toEqual([])
  expect(parseSpeechEvents("{\"type\":\"commit\"}")).toEqual([])
})
