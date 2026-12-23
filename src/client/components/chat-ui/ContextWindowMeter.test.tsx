import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { ContextWindowSnapshot } from "#client/lib/contextWindow.ts"
import { ContextWindowMeter } from "#client/components/chat-ui/ContextWindowMeter.tsx"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"

function snapshot(partial: Partial<ContextWindowSnapshot>): ContextWindowSnapshot {
  return {
    usedTokens: 0,
    compactsAutomatically: false,
    limitTokens: null,
    compactsAtLimit: false,
    remainingTokens: null,
    usedPercentage: null,
    remainingPercentage: null,
    updatedAt: new Date(0).toISOString(),
    ...partial,
  }
}

describe("ContextWindowMeter", () => {
  test("renders percentage label inside the visible circle", () => {
    const html = renderToStaticMarkup(
      <ContextWindowMeter usage={snapshot({ usedTokens: 50_000, maxTokens: 200_000, limitTokens: 200_000, usedPercentage: 25 })} />,
    )
    expect(html).toContain(">25<")
    expect(html).toContain("aria-label=\"Context window 25% used\"")
  })

  test("labels the auto-compact window as the limit and shows the model window when the meter is tapped", async () => {
    const { container, cleanup } = await renderClientMarkup(
      <ContextWindowMeter
        usage={snapshot({
          usedTokens: 200_000,
          maxTokens: 1_000_000,
          autoCompactThreshold: 400_000,
          limitTokens: 400_000,
          compactsAtLimit: true,
          usedPercentage: 50,
        })}
      />,
    )
    try {
      const meter = container.querySelector<HTMLButtonElement>('button[aria-label="Auto-compact window 50% used"]')
      expect(meter?.textContent).toBe("50")

      await act(async () => { meter?.click() })

      const details = document.querySelector('[role="dialog"]')?.textContent
      expect(details).toContain("200k/400k auto-compact")
      expect(details).toContain("1m context window")
    } finally {
      await cleanup()
    }
  })

  test("a fractional share is named with the same rounded figure the circle shows, so the name never contradicts the visible number", () => {
    const html = renderToStaticMarkup(
      <ContextWindowMeter usage={snapshot({ usedTokens: 1_200, maxTokens: 200_000, limitTokens: 200_000, usedPercentage: 0.6 })} />,
    )
    expect(html).toContain(">1<")
    expect(html).toContain('aria-label="Context window 1% used"')
  })
})
