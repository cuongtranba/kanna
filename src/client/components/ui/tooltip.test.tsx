import { describe, expect, test } from "vite-plus/test"
import {
  HOTKEY_TOOLTIP_CONTENT_CLASSNAME,
  formatHotkeyLabel,
} from "#client/components/ui/tooltip.tsx"

describe("formatHotkeyLabel", () => {
  test("renders hotkey labels in", () => {
    expect(formatHotkeyLabel("Cmd+J")).toBe("CMD+J")
    expect(formatHotkeyLabel("Ctrl+`")).toBe("CTRL+`")
  })
})

describe("HOTKEY_TOOLTIP_CONTENT_CLASSNAME", () => {
  test("includes expected styling hooks", () => {
    expect(HOTKEY_TOOLTIP_CONTENT_CLASSNAME).toContain("border-border")
    expect(HOTKEY_TOOLTIP_CONTENT_CLASSNAME).toContain("bg-card")
  })
})
