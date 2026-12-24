import { expect, test } from "vite-plus/test"
import type { BusEnvelope } from "#shared/service-bus/envelope.ts"
import { describeEnvelope, describeMessageText } from "#shared/inbox/describe.ts"

function envelope(subject: string, payload: BusEnvelope["payload"]): BusEnvelope {
  return {
    v: 1,
    id: "e1",
    subject,
    ts: 1,
    source: { kind: "store", log: "turns" },
    direction: "internal",
    idempotencyKey: "k",
    payload,
  }
}

test("a failed turn reads as Turn failed with the error as its preview", () => {
  expect(describeEnvelope(envelope("kanna.turn.failed", { error: "boom" }))).toEqual({ title: "Turn failed", preview: "boom" })
})

test("a cron outcome names whether the run succeeded", () => {
  expect(describeEnvelope(envelope("kanna.cron.runOutcome", { ok: false })).title).toBe("Cron run failed")
  expect(describeEnvelope(envelope("kanna.cron.runOutcome", { ok: true })).title).toBe("Cron run ok")
})

test("an event without a fixed title reads as words from its subject, and an event with nothing to say has no preview", () => {
  expect(describeEnvelope(envelope("kanna.widget.added", {}))).toEqual({ title: "Widget added", preview: "" })
  expect(describeEnvelope(envelope("kanna.chat.planMode", {})).title).toBe("Chat plan mode")
  expect(describeEnvelope(envelope("kanna.transcript.user_prompt", {})).title).toBe("Transcript user prompt")
  expect(describeEnvelope(envelope("kanna.queue.enqueued", {})).title).toBe("Message queued")
})

test("a long preview is flattened and cut at 160 characters", () => {
  const { preview } = describeEnvelope(envelope("kanna.chat.created", { title: `a\n${"b".repeat(400)}` }))
  expect(preview.length).toBe(160)
  expect(preview.endsWith("…")).toBe(true)
})

test("an inbound payload previews as its text or its first readable field", () => {
  expect(describeMessageText("hello   world").preview).toBe("hello world")
  expect(describeMessageText({ name: "Ada", n: 1 }).preview).toBe("Ada")
  expect(describeMessageText({ n: 1 }).preview).toBe('{"n":1}')
})

test("full message text keeps its line breaks and is kept only when the preview loses something", () => {
  expect(describeMessageText("hello").text).toBeUndefined()
  expect(describeMessageText("line one\nline two").text).toBe("line one\nline two")
  expect(describeMessageText("x".repeat(5000)).text).toHaveLength(4000)
})
