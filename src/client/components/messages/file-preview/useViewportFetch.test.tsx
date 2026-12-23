import "#client/lib/testing/setupHappyDom.ts"
import { describe, expect, test, beforeEach, afterEach } from "vite-plus/test"
import { useRef, act } from "react"
import { createRoot } from "react-dom/client"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { useViewportFetch, __clearViewportFetchCacheForTests, type ViewportFetchResult } from "#client/components/messages/file-preview/useViewportFetch.ts"

type IOEntry = Partial<IntersectionObserverEntry> & { isIntersecting: boolean; target: Element }
let observerCallbacks: Array<(entries: IOEntry[]) => void> = []

beforeEach(() => {
  __clearViewportFetchCacheForTests()
  observerCallbacks = []
  ;(globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver =
    class FakeIO {
      callback: (entries: IOEntry[]) => void
      constructor(cb: (entries: IOEntry[]) => void) {
        this.callback = cb
        observerCallbacks.push(cb)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
})

afterEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver
})

type Fetcher = () => Promise<string>
type Fetched = ViewportFetchResult<string>

const fetchHello: Fetcher = async () => "hello"

function Harness({ cacheKey = "k1", fetcher = fetchHello, probe }: { cacheKey?: string; fetcher?: Fetcher; probe: (state: Fetched) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  probe(useViewportFetch({ ref, enabled: true, fetcher, cacheKey }))
  return <div ref={ref} />
}

async function mountHarness(run: (harness: {
  states: Fetched[]
  render: (cacheKey: string, fetcher: Fetcher) => Promise<void>
  scrollIntoView: () => Promise<void>
}) => Promise<void>) {
  const states: Fetched[] = []
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await run({
      states,
      render: (cacheKey, fetcher) => act(async () => {
        root.render(<Harness cacheKey={cacheKey} fetcher={fetcher} probe={(state) => states.push(state)} />)
      }),
      scrollIntoView: () => act(async () => {
        observerCallbacks.at(-1)?.([{ isIntersecting: true, target: container }])
      }),
    })
  } finally {
    await act(async () => { root.unmount() })
    container.remove()
  }
}

describe("useViewportFetch", () => {
  test("starts idle before intersection", async () => {
    const states: Fetched[] = []
    const result = await renderForLoopCheck(<Harness probe={(state) => states.push(state)} />)
    expect(result.loopWarnings).toEqual([])
    expect(states[0]?.state).toBe("idle")
    await result.cleanup()
  })

  test("returns the same object when a re-render changes nothing", async () => {
    await mountHarness(async ({ states, render }) => {
      await render("k1", fetchHello)
      await render("k1", fetchHello)
      expect(states).toHaveLength(2)
      expect(states[1]).toBe(states[0])
    })
  })

  test("loads once in view, and drops the loaded data when cacheKey switches to an uncached key", async () => {
    await mountHarness(async ({ states, render, scrollIntoView }) => {
      await render("k1", async () => "payload-k1")
      await scrollIntoView()
      expect(states.at(-1)).toEqual({ state: "ready", data: "payload-k1", error: null })

      await render("k2", async () => "payload-k2")
      expect(states.at(-1)).toEqual({ state: "idle", data: null, error: null })
    })
  })

  test("reports a failed fetch as an error", async () => {
    await mountHarness(async ({ states, render, scrollIntoView }) => {
      const failure = new Error("offline")
      await render("k1", async () => { throw failure })
      await scrollIntoView()
      expect(states.at(-1)).toEqual({ state: "error", data: null, error: failure })
    })
  })
})
