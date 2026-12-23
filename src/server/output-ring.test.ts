import { describe, expect, test } from "vite-plus/test"
import { OutputRing } from "#server/output-ring.ts"

describe("OutputRing", () => {
  test("appends and returns full content under capacity", () => {
    const r = new OutputRing(100)
    r.append("hello ")
    r.append("world")
    expect(r.tail()).toBe("hello world")
  })

  test("drops oldest bytes once capacity exceeded", () => {
    const r = new OutputRing(5)
    r.append("abcdefgh")
    expect(r.tail()).toBe("defgh")
  })
})
