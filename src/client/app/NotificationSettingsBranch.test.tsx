import { describe, expect, test } from "vite-plus/test"
import { shouldPreviewChatSoundChange } from "#client/app/NotificationSettingsBranch.tsx"

describe("shouldPreviewChatSoundChange", () => {
  test("previews only when the selected value actually changes", () => {
    expect(shouldPreviewChatSoundChange("always", "always")).toBe(false)
    expect(shouldPreviewChatSoundChange("always", "never")).toBe(true)
  })
})
