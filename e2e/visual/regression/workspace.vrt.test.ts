import { expect, inject, test } from "vite-plus/test"
import { commands, page } from "vite-plus/test/browser"
import { mountVisualFrame } from "../frame"
import { VISUAL_CASES } from "../matrix"

const fixture = inject("kannaVisual")

for (const visualCase of VISUAL_CASES) {
  test(visualCase.state + " at " + String(visualCase.width) + "x" + String(visualCase.height) + " fills the viewport without horizontal overflow, clipped or covered controls, overlapping text or icons, and matches its reviewed baseline pixel for pixel", async () => {
    const frame = mountVisualFrame(visualCase)
    const layout = await commands.kannaShow(fixture, visualCase)
    expect(layout.viewport).toEqual({ width: visualCase.width, height: visualCase.height, dpr: 1 })
    expect.soft(layout.horizontalOverflow).toBeNull()
    expect.soft(layout.offscreenControls).toEqual([])
    expect.soft(layout.clippedControls).toEqual([])
    expect.soft(layout.coveredControls).toEqual([])
    expect.soft(layout.overlappingContent).toEqual([])
    await expect(page.elementLocator(frame)).toMatchScreenshot(visualCase.name)
    expect(await commands.baselineSize(visualCase.name)).toEqual({ width: visualCase.width, height: visualCase.height })
  })
}
