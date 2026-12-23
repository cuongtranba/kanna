import { afterEach, describe, expect, test } from "vite-plus/test"
import { createGroup, createPane, createTab, type PaneLayout } from "#client/lib/paneTree/index.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { SplitContainer } from "#client/components/panes/SplitContainer.tsx"

const term = (id: string) => createTab({ kind: "terminal", terminalId: id }, 0)

const split: PaneLayout = {
  root: createGroup("g1", "horizontal", [
    createPane("pa", [term("a")]),
    createPane("pb", [term("b")]),
  ]),
  focusedPaneId: "pa",
}

function render(layout: PaneLayout) {
  return renderClientMarkup(
    <SplitContainer
      layout={layout}
      renderPane={(pane) => (
        <div data-testid={`content-${pane.id}`}>{pane.tabs.map((t) => t.tabId).join(",")}</div>
      )}
      onFocusPane={() => undefined}
      onResizeGroup={() => undefined}
    />,
  )
}

afterEach(() => {
  useViewportStore.setState({ width: 0, height: 0 })
})

describe("SplitContainer on a phone", () => {
  test("collapses a split into a single pane below the md breakpoint", async () => {
    useViewportStore.setState({ width: 500, height: 900 })

    const { html, cleanup } = await render(split)
    await cleanup()

    expect(html).toContain('data-pane-mobile="true"')
    expect(html).not.toContain("data-separator")
  })

  test("carries every tab into that pane so none becomes unreachable", async () => {
    useViewportStore.setState({ width: 500, height: 900 })

    const { html, cleanup } = await render(split)
    await cleanup()

    expect(html).toContain(`${term("a").tabId},${term("b").tabId}`)
  })

  test("renders the full tree at and above the md breakpoint", async () => {
    useViewportStore.setState({ width: 768, height: 900 })

    const { html, cleanup } = await render(split)
    await cleanup()

    expect(html).not.toContain('data-pane-mobile="true"')
    expect(html).toContain("content-pa")
    expect(html).toContain("content-pb")
  })

  test("gives tablets and landscape phones a draggable divider", async () => {
    for (const width of [1024, 844]) {
      useViewportStore.setState({ width, height: 600 })

      const { html, cleanup } = await render(split)
      await cleanup()

      expect(html).not.toContain('data-pane-mobile="true"')
      expect(html).toContain("data-separator")
      expect(html).toContain("pointer-coarse:w-5")
    }
  })

  test("renders the tree when the viewport has not been measured yet", async () => {
    useViewportStore.setState({ width: 0, height: 0 })

    const { html, cleanup } = await render(split)
    await cleanup()

    expect(html).not.toContain('data-pane-mobile="true"')
  })
})
