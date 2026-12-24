import { describe, expect, test } from "vite-plus/test"
import type { BusEnvelope } from "#shared/service-bus/envelope.ts"
import { createInMemoryServiceBus } from "#server/service-bus/in-memory-service-bus.ts"

function envelopeFor(subject: string): BusEnvelope {
  return {
    v: 1,
    id: `id-${subject}`,
    subject,
    ts: 1,
    source: { kind: "inbox" },
    direction: "internal",
    idempotencyKey: `key-${subject}`,
    payload: null,
  }
}

describe("in-memory service bus", () => {
  test("delivers an envelope only to subscribers whose pattern matches", () => {
    const bus = createInMemoryServiceBus()
    const chatSubjects: string[] = []
    const allSubjects: string[] = []
    const turnSubjects: string[] = []
    bus.subscribe("kanna.chat.*", (envelope) => chatSubjects.push(envelope.subject))
    bus.subscribe("kanna.>", (envelope) => allSubjects.push(envelope.subject))
    bus.subscribe("kanna.turn.*", (envelope) => turnSubjects.push(envelope.subject))

    bus.publish(envelopeFor("kanna.chat.created"))

    expect(chatSubjects).toEqual(["kanna.chat.created"])
    expect(allSubjects).toEqual(["kanna.chat.created"])
    expect(turnSubjects).toEqual([])
  })

  test("a throwing handler does not stop later handlers", () => {
    const bus = createInMemoryServiceBus()
    const received: string[] = []
    bus.subscribe("kanna.>", () => {
      throw new Error("boom")
    })
    bus.subscribe("kanna.>", () => received.push("handler"))

    expect(() => bus.publish(envelopeFor("kanna.chat.created"))).not.toThrow()

    expect(received).toEqual(["handler"])
  })

  test("unsubscribing from inside a handler is safe and takes effect for the next publish", () => {
    const bus = createInMemoryServiceBus()
    const received: string[] = []
    const stopFirst = bus.subscribe("kanna.>", () => {
      received.push("first")
      stopFirst()
    })
    bus.subscribe("kanna.>", () => received.push("second"))

    bus.publish(envelopeFor("kanna.chat.created"))
    bus.publish(envelopeFor("kanna.chat.renamed"))

    expect(received).toEqual(["first", "second", "second"])
  })

  test("an unsubscribed handler receives nothing", () => {
    const bus = createInMemoryServiceBus()
    const received: string[] = []
    const stopHandler = bus.subscribe("kanna.>", () => received.push("handler"))
    stopHandler()

    bus.publish(envelopeFor("kanna.chat.created"))

    expect(received).toEqual([])
  })
})
