import { describe, expect, test } from "vite-plus/test"
import { revealDelays } from "#client/components/ui/motion-reveal.tsx"
import { STAGGER_LIMIT, staggerDelay } from "#client/lib/motion/index.ts"

describe("cascade delays", () => {
  const step = 26

  test("closing folds back towards the header", () => {
    const count = 4
    const exitDelays = [0, 1, 2, 3].map((index) => revealDelays({ index, count, step }).exit)
    expect(exitDelays).toEqual([78, 52, 26, 0])
  })

  test("a long list never queues a wave past the cap", () => {
    const capped = staggerDelay(STAGGER_LIMIT - 1, step)
    expect(staggerDelay(199, step)).toBe(capped)
    expect(capped).toBeLessThan(200)
  })
})
