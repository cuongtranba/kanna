import { expect, inject, test } from "vite-plus/test"
import { commands, page } from "vite-plus/test/browser"
import { mountVisualFrame } from "#e2e/visual/frame.ts"
import { PARITY_CASES } from "#e2e/visual/matrix.ts"

const fixture = inject("kannaVisual")
const referenceUrl = inject("kannaReferenceUrl")

for (const visualCase of PARITY_CASES) {
  test(visualCase.state + " at " + String(visualCase.width) + "x" + String(visualCase.height) + " renders pixel for pixel like the reference prototype", async () => {
    const frame = mountVisualFrame(visualCase)
    expect(await commands.referenceShow(referenceUrl, visualCase)).toEqual({ width: visualCase.width, height: visualCase.height })
    await page.screenshot({ element: frame, path: "__reference__/" + visualCase.name + ".png", save: true })
    await commands.kannaShow(fixture, visualCase)
    await expect(page.elementLocator(frame)).toMatchScreenshot(visualCase.name)
  })
}
