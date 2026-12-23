import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "#client/components/ui/dialog.tsx"
import { StateMarkLabel } from "#client/components/ui/state-mark.tsx"

describe("shared interaction design contract", () => {
  test.each(["default", "sm", "icon", "icon-sm"] as const)("a %s button is at least 44px tall on a phone", (size) => {
    expect(renderToStaticMarkup(<Button size={size}>Continue</Button>)).toContain("max-md:min-h-11")
  })

  test("a pressed button does not move for a reader who asked for reduced motion", () => {
    const html = renderToStaticMarkup(<Button>Continue</Button>)
    expect(html).toContain("motion-reduce:transition-none")
    expect(html).toContain("motion-reduce:active:scale-100")
  })

  test("a pending button is disabled and announces it is busy", async () => {
    const rendered = await renderForLoopCheck(<Button pending>Save</Button>)
    try {
      const button = document.querySelector("button")
      expect(button?.disabled).toBe(true)
      expect(button?.getAttribute("aria-busy")).toBe("true")
      expect(button?.textContent).toBe("Save")
    } finally {
      await rendered.cleanup()
    }
  })

  test("destructive buttons use the tested filled token pair", async () => {
    const rendered = await renderForLoopCheck(<Button variant="destructive">Delete</Button>)
    try {
      const button = document.querySelector("button")
      expect(button?.className).toContain("bg-destructive-filled")
      expect(button?.className).toContain("text-destructive-filled-foreground")
    } finally {
      await rendered.cleanup()
    }
  })

  test("a status label is static and never set in all caps", () => {
    const html = renderToStaticMarkup(<StateMarkLabel tone="active" label="Running" />)
    expect(html).toContain("Running")
    expect(html).not.toMatch(/\b(?:uppercase|animate)\b/)
  })

  test("dialog close controls meet the mobile touch-target contract", async () => {
    const rendered = await renderForLoopCheck(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Configure this view.</DialogDescription>
        </DialogContent>
      </Dialog>,
    )
    try {
      const close = [...document.querySelectorAll("button")].find((button) => button.textContent === "Close")
      expect(close?.className).toContain("max-md:after:h-11")
      expect(close?.className).toContain("max-md:after:min-w-11")
      expect(document.querySelector(".kanna-dialog-content")?.className).toContain("rounded-[18px]")
    } finally {
      await rendered.cleanup()
    }
  })
})
