import { describe, expect, test } from "vite-plus/test"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "#client/components/ui/dialog.tsx"
import { StateMarkLabel } from "#client/components/ui/state-mark.tsx"

describe("shared interaction design contract", () => {
  test("buttons use explicit motion, editorial radii, and coarse-pointer hit areas", async () => {
    const rendered = await renderForLoopCheck(<Button>Continue</Button>)
    try {
      const button = document.querySelector("button")
      expect(button?.className).toContain("transition-[colors,transform]")
      expect(button?.className).not.toContain("transition-all")
      expect(button?.className).toContain("active:scale-[0.955]")
      expect(button?.className).toContain("motion-reduce:active:scale-100")
      expect(button?.className).toContain("disabled:active:scale-100")
      expect(button?.className).toContain("rounded-[9px]")
      expect(button?.className).toContain("max-md:min-h-11")
    } finally {
      await rendered.cleanup()
    }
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

  test("status labels use sentence case label typography without pulsing", async () => {
    const rendered = await renderForLoopCheck(<StateMarkLabel tone="attention" label="Running" />)
    try {
      const pill = document.querySelector("span")
      expect(pill?.className).toContain("text-xs")
      expect(pill?.className).not.toContain("uppercase")
      expect(document.querySelector(".animate-pulse")).toBeNull()
    } finally {
      await rendered.cleanup()
    }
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
