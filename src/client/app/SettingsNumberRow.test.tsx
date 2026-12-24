import { describe, expect, test } from "vite-plus/test"
import { mountElement } from "#client/lib/testing/mountView.tsx"
import { SettingsNumberRow } from "#client/app/SettingsNumberRow.tsx"

function noop() {}

describe("SettingsNumberRow", () => {
  test("the number field is named after its row, so a screen reader does not announce a bare spin button", async () => {
    const view = await mountElement(
      <SettingsNumberRow title="Terminal scrollback" description="Lines kept per terminal" min={0} step={100} value="1000" onValueChange={noop} onCommit={noop} hint="1,000 lines" />,
    )
    try {
      expect(view.container.querySelector("input")?.getAttribute("aria-label")).toBe("Terminal scrollback")
    } finally {
      view.unmount()
    }
  })
})
