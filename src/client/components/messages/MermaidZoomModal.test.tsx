import { describe, expect, test } from "vite-plus/test"
import { clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { MermaidZoomModal } from "#client/components/messages/MermaidZoomModal.tsx"

describe("MermaidZoomModal", () => {
  test("renders the svg and a close control when open", async () => {
    let closed = false
    await mountElement(
      <MermaidZoomModal svg={'<svg data-mermaid="1">X</svg>'} onClose={() => { closed = true }} />
    )
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement
    expect(dialog).not.toBeNull()
    expect(dialog.getAttribute("aria-label")).toBe("Diagram zoom view")
    expect(dialog.innerHTML).toContain("data-mermaid")
    const close = document.querySelector('[aria-label="Close"]') as HTMLButtonElement
    expect(close).not.toBeNull()
    await clickOn(close)
    expect(closed).toBe(true)
  })

  test("zoom-in button increases scale (svg wrapper transform changes)", async () => {
    await mountElement(<MermaidZoomModal svg={'<svg data-mermaid="1">X</svg>'} onClose={() => {}} />)
    const stage = document.querySelector('[data-mermaid-stage]') as HTMLElement
    expect(stage).not.toBeNull()
    const before = stage.style.transform
    const zoomIn = document.querySelector('[aria-label="Zoom in"]') as HTMLButtonElement
    await clickOn(zoomIn)
    expect(stage.style.transform).not.toBe(before)
  })
})
