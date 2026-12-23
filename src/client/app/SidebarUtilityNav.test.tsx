import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import { SidebarUtilityNav, isUtilityRoute } from "#client/app/SidebarUtilityNav.tsx"

describe("SidebarUtilityNav", () => {
  test("renders Settings and the connection status", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SidebarUtilityNav onClose={() => {}} connectionStatus="connected" />
      </MemoryRouter>,
    )
    expect(html).toContain("Settings")
    expect(html).toContain("Connected")
  })
})

describe("isUtilityRoute", () => {
  test("covers Home, Projects, Automations and every utility section", () => {
    for (const path of ["/", "/projects", "/automations", "/settings/general", "/workflows/chat-1", "/cron", "/webhooks", "/inbox/thread-1", "/plugins/hello/main"]) {
      expect(isUtilityRoute(path)).toBe(true)
    }
  })

  test("does not treat chat or board pages as utility pages", () => {
    expect(isUtilityRoute("/chat/chat-1")).toBe(false)
    expect(isUtilityRoute("/boards/project-1")).toBe(false)
  })
})
