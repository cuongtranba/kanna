import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { mountElement } from "#client/lib/testing/mountView.tsx"
import type { DomPort } from "#client/ports/domPort.ts"
import { makeFakeDomPort } from "#client/adapters/testing/makeFakePorts.ts"
import type { DrawerVisual } from "#client/app/drawerVisual.ts"
import { useSidebarSwipeGesture } from "#client/app/sidebarSwipeGesture.ts"
import { railDrawerWidth } from "#client/lib/shellChrome.ts"


const VIEWPORT_WIDTH = 390

function trackAfter(dx: number): string {
  return `track:${(dx / railDrawerWidth(VIEWPORT_WIDTH)).toFixed(2)}`
}

type TouchHandlers = Partial<Record<string, (event: TouchEvent) => void>>

interface Harness {
  calls: string[]
  touch(points: Array<{ x: number; t: number }>): void
  cancelAfter(points: Array<{ x: number; t: number }>): void
  finishSettle(): Promise<void>
}

async function mountGesture(sidebarOpen: boolean): Promise<Harness> {
  const calls: string[] = []
  const handlers: TouchHandlers = {}
  let resolveSettle: (() => void) | null = null

  const dom: DomPort = {
    ...makeFakeDomPort(),
    getInnerWidth: () => VIEWPORT_WIDTH,
    addWindowListenerWithOptions: (type, handler) => {
      handlers[type] = handler as (event: TouchEvent) => void
      return () => { delete handlers[type] }
    },
  }

  const visual: DrawerVisual = {
    track: (progress) => { calls.push(`track:${progress.toFixed(2)}`) },
    settle: (target) => {
      calls.push(`settle:${target}`)
      return new Promise<void>((resolve) => { resolveSettle = resolve })
    },
    present: async (target) => { calls.push(`present:${target}`) },
    release: () => { calls.push("release") },
  }

  function Probe() {
    useSidebarSwipeGesture({
      sidebarOpen,
      onOpen: () => { calls.push("onOpen") },
      onClose: () => { calls.push("onClose") },
      visual,
      ports: { dom },
    })
    return null
  }

  await mountElement(<Probe />)

  const fire = (type: string, x: number, t: number, changed = false) => {
    const point = { clientX: x, clientY: 0 }
    const event = {
      timeStamp: t,
      cancelable: true,
      preventDefault: () => { },
      target: null,
      touches: changed ? [] : [point],
      changedTouches: [point],
    }
    act(() => { handlers[type]?.(event as unknown as TouchEvent) })
  }

  return {
    calls,
    touch(points) {
      const [first, ...rest] = points
      fire("touchstart", first.x, first.t)
      for (const point of rest.slice(0, -1)) fire("touchmove", point.x, point.t)
      const last = rest.at(-1) ?? first
      if (rest.length > 0) fire("touchmove", last.x, last.t)
      fire("touchend", last.x, last.t, true)
    },
    cancelAfter(points) {
      const [first, ...rest] = points
      fire("touchstart", first.x, first.t)
      for (const point of rest) fire("touchmove", point.x, point.t)
      fire("touchcancel", rest.at(-1)?.x ?? first.x, rest.at(-1)?.t ?? first.t, true)
    },
    async finishSettle() {
      resolveSettle?.()
      await Promise.resolve()
      await Promise.resolve()
    },
  }
}

describe("the drawer under a finger", () => {
  test("a committed open hands over to React BEFORE the settle releases the class", async () => {
    const harness = await mountGesture(false)
    harness.touch([{ x: 10, t: 0 }, { x: 120, t: 60 }, { x: 200, t: 120 }])

    expect(harness.calls).toContain(trackAfter(190))
    expect(harness.calls).toContain("track:0.59")
    const openIndex = harness.calls.indexOf("onOpen")
    const settleIndex = harness.calls.indexOf("settle:1")
    expect(openIndex).toBeGreaterThanOrEqual(0)
    expect(settleIndex).toBeGreaterThan(openIndex)
  })

  test("a committed close hands the closed state to React before the drawer slides out, so it takes no tap or focus on the way", async () => {
    const harness = await mountGesture(true)
    harness.touch([{ x: 300, t: 0 }, { x: 200, t: 60 }, { x: 100, t: 120 }])

    const closeIndex = harness.calls.indexOf("onClose")
    const settleIndex = harness.calls.indexOf("settle:0")
    expect(closeIndex).toBeGreaterThanOrEqual(0)
    expect(settleIndex).toBeGreaterThan(closeIndex)

    await harness.finishSettle()
    expect(harness.calls.filter((call) => call === "onClose")).toHaveLength(1)
  })

  test("a drag too short to commit springs back to where it was", async () => {
    const harness = await mountGesture(false)
    harness.touch([{ x: 10, t: 0 }, { x: 50, t: 80 }])

    expect(harness.calls).toContain(trackAfter(40))
    expect(harness.calls).toContain("track:0.13")
    expect(harness.calls).toContain("settle:0")
    expect(harness.calls).not.toContain("onOpen")
  })

  test("a cancelled gesture releases the visual and opens nothing", async () => {
    const harness = await mountGesture(false)
    harness.cancelAfter([{ x: 10, t: 0 }, { x: 200, t: 60 }])

    expect(harness.calls).toContain("release")
    expect(harness.calls).not.toContain("onOpen")
    expect(harness.calls.some((call) => call.startsWith("settle"))).toBe(false)
  })
})
