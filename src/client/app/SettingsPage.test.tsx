import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { RefreshCw } from "lucide-react"
import { getKeybindingsSubtitle, resolveSettingsSectionId, settingsNavGroups } from "#client/app/SettingsPage.tsx"
import { SettingsHeaderButton } from "#client/components/ui/settings-header-button.tsx"

describe("resolveSettingsSectionId", () => {
  test("accepts known settings sections", () => {
    expect(resolveSettingsSectionId("general")).toBe("general")
    expect(resolveSettingsSectionId("providers")).toBe("providers")
    expect(resolveSettingsSectionId("changelog")).toBe("changelog")
    expect(resolveSettingsSectionId("keybindings")).toBe("keybindings")
    expect(resolveSettingsSectionId("skills")).toBe("skills")
    expect(resolveSettingsSectionId("subagents")).toBe("subagents")
  })

  test("rejects unknown settings sections", () => {
    expect(resolveSettingsSectionId("page-1")).toBeNull()
    expect(resolveSettingsSectionId("page-2")).toBeNull()
    expect(resolveSettingsSectionId("page-3")).toBeNull()
    expect(resolveSettingsSectionId("nope")).toBeNull()
    expect(resolveSettingsSectionId(undefined)).toBeNull()
  })
})

describe("settingsNavGroups", () => {
  test("groups every section under Workspace, Agents, Authoring, Extensions and Connections in that order", () => {
    expect(settingsNavGroups(true).map((group) => [group.label, group.items.map((item) => item.id)])).toEqual([
      ["Workspace", ["general", "keybindings", "changelog"]],
      ["Agents", ["providers", "models", "subagents"]],
      ["Authoring", ["skills", "snippets", "instructions"]],
      ["Extensions", ["plugins", "kanna-plugins"]],
      ["Connections", ["chatgpt", "mcp-servers", "mcp-sources", "remote-mcp", "service-bus", "beacons"]],
    ])
  })

  test("every grouped section still resolves at its existing URL", () => {
    const ids = settingsNavGroups(true).flatMap((group) => group.items.map((item) => item.id))
    expect(ids).toHaveLength(17)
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
    expect(html).toContain("gap-1.5")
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
