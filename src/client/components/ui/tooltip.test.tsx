import { describe, expect, test } from "vite-plus/test"
import { formatHotkeyLabel } from "#client/components/ui/tooltip.tsx"

describe("formatHotkeyLabel", () => {
  test("renders hotkey labels in", () => {
    expect(formatHotkeyLabel("Cmd+J")).toBe("CMD+J")
    expect(formatHotkeyLabel("Ctrl+`")).toBe("CTRL+`")
  })
})
