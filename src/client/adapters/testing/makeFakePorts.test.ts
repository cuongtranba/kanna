import { describe, expect, test } from "vite-plus/test"
import { makeFakeHttpPort, makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"


describe("makeFakeHttpPort", () => {
  test("getJson throws when no route matches", async () => {
    const http = makeFakeHttpPort()
    await expect(http.getJson("/api/missing")).rejects.toThrow("No GET route registered")
  })
})


describe("makeFakeTimerPort", () => {
  test("setTimeout registers a callback", () => {
    const timer = makeFakeTimerPort()
    let called = false
    timer.setTimeout(() => { called = true }, 100)
    expect(called).toBe(false)
    timer.flushTimeouts()
    expect(called).toBe(true)
  })

  test("clearTimeout prevents the callback from firing", () => {
    const timer = makeFakeTimerPort()
    let called = false
    const id = timer.setTimeout(() => { called = true }, 100)
    timer.clearTimeout(id)
    timer.flushTimeouts()
    expect(called).toBe(false)
  })

  test("setInterval registers a callback flushed on demand", () => {
    const timer = makeFakeTimerPort()
    let count = 0
    timer.setInterval(() => { count++ }, 50)
    timer.flushIntervals()
    timer.flushIntervals()
    expect(count).toBe(2)
  })

  test("clearInterval stops the interval", () => {
    const timer = makeFakeTimerPort()
    let count = 0
    const id = timer.setInterval(() => { count++ }, 50)
    timer.clearInterval(id)
    timer.flushIntervals()
    expect(count).toBe(0)
  })
})
