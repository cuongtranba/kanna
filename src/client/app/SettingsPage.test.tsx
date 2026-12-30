import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { RefreshCw } from "lucide-react"
import { getKeybindingsSubtitle } from "#client/app/SettingsPage.tsx"
import { resolveSettingsSectionId, settingsNavGroups } from "#client/app/settingsSections.ts"
import { SettingsHeaderButton } from "#client/components/ui/settings-header-button.tsx"

describe("resolveSettingsSectionId", () => {
  test("rejects unknown settings sections", () => {
    expect(resolveSettingsSectionId("nope")).toBeNull()
    expect(resolveSettingsSectionId(undefined)).toBeNull()
  })
})

describe("settingsNavGroups", () => {
  test("groups every section under Workspace, Agents, Authoring, Extensions and Connections in that order", () => {
    expect(settingsNavGroups(true).map((group) => [group.label, group.items.map((item) => item.id)])).toEqual([
      ["Workspace", ["general", "notifications", "keybindings", "changelog"]],
      ["Agents", ["providers", "models", "subagents", "run-environments", "memory"]],
      ["Authoring", ["skills", "snippets", "instructions"]],
      ["Extensions", ["plugins", "kanna-plugins"]],
      ["Connections", ["mcp-servers", "mcp-sources", "remote-mcp", "beacons"]],
    ])
  })

  test("every grouped section still resolves at its existing URL", () => {
    const ids = settingsNavGroups(true).flatMap((group) => group.items.map((item) => item.id))
    expect(ids).toHaveLength(18)
    for (const id of ids) expect(resolveSettingsSectionId(id)).toBe(id)
  })

  test("hides Kanna plugins when plugins are off without dropping the Extensions group", () => {
    const extensions = settingsNavGroups(false).find((group) => group.label === "Extensions")
    expect(extensions?.items.map((item) => item.id)).toEqual(["plugins"])
  })
})

describe("getKeybindingsSubtitle", () => {
  test("renders the active keybindings path", () => {
    expect(getKeybindingsSubtitle("~/.kanna-dev/keybindings.json")).toBe(
      "Edit global app shortcuts stored in ~/.kanna-dev/keybindings.json."
    )
  })
})

describe("SettingsHeaderButton", () => {
  test("renders shared header button content and icon", () => {
    const html = renderToStaticMarkup(
      <SettingsHeaderButton icon={<RefreshCw className="size-3.5" />}>
        Check for updates
      </SettingsHeaderButton>
    )

    expect(html).toContain("Check for updates")
    expect(html).toContain("lucide-refresh-cw")
  })

  test("supports the default variant for the update action", () => {
    const html = renderToStaticMarkup(
      <SettingsHeaderButton variant="default" >
        Update
      </SettingsHeaderButton>
    )

    expect(html).toContain("Update")
    expect(html).toContain("bg-primary")
  })
})
