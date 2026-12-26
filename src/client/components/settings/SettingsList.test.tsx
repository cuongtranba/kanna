import { describe, expect, test } from "vite-plus/test"
import { mountElement } from "#client/lib/testing/mountView.tsx"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"

describe("SettingsRow", () => {
  test("names and describes its control with the row's title and description", async () => {
    const view = await mountElement(
      <SettingsRow title="Theme" description="Choose between light, dark, or system appearance">
        <button type="button">Light</button>
      </SettingsRow>,
    )
    try {
      const group = view.container.querySelector('[role="group"]')
      const text = (attribute: string) => document.getElementById(group?.getAttribute(attribute) ?? "")?.textContent
      expect(group?.querySelector("button")?.textContent).toBe("Light")
      expect(text("aria-labelledby")).toBe("Theme")
      expect(text("aria-describedby")).toBe("Choose between light, dark, or system appearance")
    } finally {
      view.unmount()
    }
  })
})
