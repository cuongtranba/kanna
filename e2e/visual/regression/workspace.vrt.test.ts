import { expect, inject, test } from "vite-plus/test"
import { commands, page } from "vite-plus/test/browser"
import { mountVisualFrame } from "#e2e/visual/frame.ts"
import { isDialogState, VISUAL_CASES } from "#e2e/visual/matrix.ts"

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
    expect.soft(layout.unreachableControls).toEqual([])
    await expect(page.elementLocator(frame)).toMatchScreenshot(visualCase.name)
    expect(await commands.baselineSize(visualCase.name)).toEqual({ width: visualCase.width, height: visualCase.height })
  })
}

for (const visualCase of VISUAL_CASES.filter((c) => isDialogState(c.state))) {
  test(visualCase.state + " at " + String(visualCase.width) + "x" + String(visualCase.height) + " opens from the keyboard with a painted focus ring inside the topmost titled dialog, scrolled to its start, every action reachable by pointer and Tab, focus trapped both ways, and the app behind it out of reach", async () => {
    mountVisualFrame(visualCase)
    await commands.kannaShow(fixture, visualCase)
    const report = await commands.kannaDialog()
    expect(report).toEqual({ title: expect.any(String), scope: "dialog[" + String(report?.title) + "]", focusInside: true, focusVisible: true, focusRing: true, ringGaps: [], tabStrangers: [], restored: true, scrollTop: 0, insideViewport: true, tabStops: expect.any(Number), unreachableControls: [], tabEscapes: [], tabMissed: [], backgroundHits: [], backgroundFocusable: [], shellHidden: true })
    expect(report?.tabStops).toBeGreaterThan(1)
  })
}

for (const visualCase of VISUAL_CASES.filter((c) => c.state === "dialog-search" || c.state === "dialog-new-project")) {
  test(visualCase.state + " at " + String(visualCase.width) + "x" + String(visualCase.height) + " opens with focus in its text input, whose ring the probe reports on every side once a later layer covers it, and not when the cover sits over another control", async () => {
    mountVisualFrame(visualCase)
    await commands.kannaShow(fixture, visualCase)
    const report = await commands.kannaCoveredFocusRing()
    expect({ ...report, covered: report.covered.map((side) => side.replace(/ 0\/\d+$/, " none")) }).toEqual({ focused: "input", clean: [], covered: ["top none", "bottom none", "left none", "right none"], coveredElsewhere: [] })
  })
}
