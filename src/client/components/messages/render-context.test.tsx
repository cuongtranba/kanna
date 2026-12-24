import { describe, expect, test } from "vite-plus/test"
import { mountElement } from "#client/lib/testing/mountView.tsx"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { TranscriptRenderOptionsProvider, useTranscriptRenderOptions } from "#client/components/messages/render-context.tsx"

const STABLE_OPTIONS = { askUserQuestionSurface: "footer" } as const

function Probe({ seen }: { seen: unknown[] }) {
  const options = useTranscriptRenderOptions()
  seen.push(options)
  return <span>{options.askUserQuestionSurface}</span>
}

describe("TranscriptRenderOptionsProvider", () => {
  test("defaults askUserQuestionSurface to inline", async () => {
    const seen: unknown[] = []
    const { container } = await mountElement(<Probe seen={seen} />)

    expect(container.textContent).toBe("inline")
  })

  test("publishes a referentially stable value when `value` is stable", async () => {
    const seen: unknown[] = []
    const tree = () => (
      <TranscriptRenderOptionsProvider value={STABLE_OPTIONS}>
        <Probe seen={seen} />
      </TranscriptRenderOptionsProvider>
    )

    const { render } = await mountElement(tree())
    await render(tree())

    expect(seen.length).toBeGreaterThanOrEqual(2)
    expect(seen[seen.length - 1]).toBe(seen[0])
  })

  test("mounts without triggering a render loop", async () => {
    const result = await renderForLoopCheck(
      <TranscriptRenderOptionsProvider value={STABLE_OPTIONS}>
        <Probe seen={[]} />
      </TranscriptRenderOptionsProvider>,
    )
    try {
      expect(result.loopWarnings).toHaveLength(0)
      expect(result.thrown).toBeNull()
    } finally {
      await result.cleanup()
    }
  })
})
