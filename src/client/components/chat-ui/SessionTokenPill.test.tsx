import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { SessionTotals } from "#client/lib/contextWindow.ts"
import { SessionTokenPill } from "#client/components/chat-ui/SessionTokenPill.tsx"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"

function renderPill(node: React.ReactNode): string {
  return renderToStaticMarkup(<>{node}</>)
}

function totals(partial: Partial<SessionTotals>): SessionTotals {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    costUsd: 0,
    cacheHitPercentage: null,
    ...partial,
  }
}

describe("SessionTokenPill", () => {
  test("returns nothing when totals is null", () => {
    const html = renderPill(<SessionTokenPill totals={null} />)
    expect(html).toBe("")
  })

  test("renders cost when costUsd > 0", () => {
    const html = renderPill(
      <SessionTokenPill
        totals={totals({ inputTokens: 10_000, outputTokens: 2_000, costUsd: 0.42 })}
      />,
    )
    expect(html).toContain("$0.42")
  })

  test("omits cost stat when costUsd is 0", () => {
    const html = renderPill(
      <SessionTokenPill
        totals={totals({ inputTokens: 10_000, outputTokens: 2_000, costUsd: 0 })}
      />,
    )
    expect(html).not.toContain("$")
  })

  test("renders cache hit percentage when cacheHitPercentage is non-null", () => {
    const html = renderPill(
      <SessionTokenPill
        totals={totals({ inputTokens: 30_000, outputTokens: 8_000, cachedTokens: 270_000, cacheHitPercentage: 90 })}
      />,
    )
    expect(html).toContain("90%")
    expect(html).toContain("cache")
  })

  test("omits cache stat when cacheHitPercentage is null", () => {
    const html = renderPill(
      <SessionTokenPill
        totals={totals({ outputTokens: 1234 })}
      />,
    )
    expect(html).toContain("1.2k")
    expect(html).not.toContain("cache")
  })

  test("tapping the pill opens the token, cache and cost breakdown", async () => {
    const { container, cleanup } = await renderClientMarkup(
      <SessionTokenPill
        totals={totals({ inputTokens: 30_000, outputTokens: 8_000, cachedTokens: 270_000, cacheHitPercentage: 90, costUsd: 0.42 })}
      />,
    )
    try {
      await act(async () => { container.querySelector("button")?.click() })

      expect(document.querySelector('[role="dialog"]')?.textContent).toBe("Input30kOutput8kCache read270kCache hit90%Cost$0.42")
    } finally {
      await cleanup()
    }
  })

  test("its accessible name is the text it shows, after a Session tokens prefix, so the name never contradicts what is visible", () => {
    const html = renderPill(<SessionTokenPill totals={totals({ inputTokens: 1_200, outputTokens: 40, cachedTokens: 0, cacheHitPercentage: 0 })} />)
    expect(html).not.toContain("aria-label=")
    expect(html.replace(/<[^>]+>/g, "")).toBe("Session tokens: 1.2k tokens (1.2k in, 40 out, 0% cache)")
  })
})
