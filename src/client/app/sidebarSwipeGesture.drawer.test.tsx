import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { createRoot } from "react-dom/client"
import type { DomPort } from "#client/ports/domPort.ts"
import { makeFakeDomPort } from "#client/lib/testing/fakePorts.ts"
import type { DrawerVisual } from "#client/app/drawerVisual.ts"
import { useSidebarSwipeGesture } from "#client/app/sidebarSwipeGesture.ts"
import { RAIL_DRAWER_WIDTH_PX } from "#client/lib/shellChrome.ts"


const VIEWPORT_WIDTH = 390

function trackAfter(dx: number): string {
  return `track:${(dx / RAIL_DRAWER_WIDTH_PX).toFixed(2)}`
}

type TouchHandlers = Partial<Record<string, (event: TouchEvent) => void>>

interface Harness {
  calls: string[]
  touch(points: Array<{ x: number; t: number }>): void
  cancelAfter(points: Array<{ x: number; t: number }>): void
  finishSettle(): Promise<void>
  cleanup(): Promise<void>
}

function mountGesture(sidebarOpen: boolean): Harness {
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

  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)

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

  act(() => { root.render(<Probe />) })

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
    async cleanup() {
      await act(async () => { root.unmount() })
      container.remove()
    },
  }
}

describe("the drawer under a finger", () => {
  test("a committed open hands over to React BEFORE the settle releases the class", async () => {
    const harness = mountGesture(false)
    harness.touch([{ x: 10, t: 0 }, { x: 120, t: 60 }, { x: 200, t: 120 }])

    expect(harness.calls).toContain(trackAfter(190))
    expect(harness.calls).toContain("track:0.76")
    const openIndex = harness.calls.indexOf("onOpen")
    const settleIndex = harness.calls.indexOf("settle:1")
    expect(openIndex).toBeGreaterThanOrEqual(0)
    expect(settleIndex).toBeGreaterThan(openIndex)
    await harness.cleanup()
  })

  test("a committed close hands the closed state to React before the drawer slides out, so it takes no tap or focus on the way", async () => {
    const harness = mountGesture(true)
    harness.touch([{ x: 300, t: 0 }, { x: 200, t: 60 }, { x: 100, t: 120 }])

    const closeIndex = harness.calls.indexOf("onClose")
    const settleIndex = harness.calls.indexOf("settle:0")
    expect(closeIndex).toBeGreaterThanOrEqual(0)
    expect(settleIndex).toBeGreaterThan(closeIndex)

    await harness.finishSettle()
    expect(harness.calls.filter((call) => call === "onClose")).toHaveLength(1)
    await harness.cleanup()
  })

  test("a drag too short to commit springs back to where it was", async () => {
    const harness = mountGesture(false)
    harness.touch([{ x: 10, t: 0 }, { x: 50, t: 80 }])

    expect(harness.calls).toContain(trackAfter(40))
    expect(harness.calls).toContain("track:0.16")
    expect(harness.calls).toContain("settle:0")
    expect(harness.calls).not.toContain("onOpen")
    await harness.cleanup()
  })

  test("a cancelled gesture releases the visual and opens nothing", async () => {
    const harness = mountGesture(false)
    harness.cancelAfter([{ x: 10, t: 0 }, { x: 200, t: 60 }])

    expect(harness.calls).toContain("release")
    expect(harness.calls).not.toContain("onOpen")
    expect(harness.calls.some((call) => call.startsWith("settle"))).toBe(false)
    await harness.cleanup()
  })
})
