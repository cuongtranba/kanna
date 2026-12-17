import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import { renderClientMarkup } from "../lib/testing/renderClientMarkup"
import { useInboxStore } from "../stores/inboxStore"
import { domAdapter } from "../adapters/dom.adapter"
import { RailPrimaryNav } from "./RailPrimaryNav"
import type { PluginSidebarItem } from "../plugins/contributionRegistry"

const NO_ITEMS: readonly PluginSidebarItem[] = []

function nav(items: readonly PluginSidebarItem[] = NO_ITEMS) {
  return (
    <RailPrimaryNav
      keybindings={null}
      pluginItems={items}
      currentProject={null}
      onCreateChat={async () => {}}
      onClose={() => {}}
      dom={domAdapter}
    />
  )
}

function render(items: readonly PluginSidebarItem[] = NO_ITEMS, path = "/") {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{nav(items)}</MemoryRouter>)
}

describe("RailPrimaryNav", () => {
  test("shows the unread count beside Inbox and nothing when everything is read", async () => {
    expect(render()).not.toContain("Inbox, ")
    useInboxStore.setState({ unreadCount: 120 })
    try {
      const { container, cleanup } = await renderClientMarkup(<MemoryRouter>{nav()}</MemoryRouter>)
      try {
        const inbox = [...container.querySelectorAll("button")].find((button) => button.textContent?.startsWith("Inbox"))
        expect(inbox?.textContent).toContain("Inbox, 120 unread")
        expect(inbox?.textContent).toContain("99+")
      } finally {
        await cleanup()
      }
    } finally {
      useInboxStore.setState(useInboxStore.getInitialState())
    }
  })

  test("contributes nothing when no plugin supplied a sidebar item", () => {
    expect(render()).not.toContain("plugin-sidebar-items")
  })

  test("a plugin's sidebar item sits beside the built-in destinations and is marked while its page is open", () => {
    const items: readonly PluginSidebarItem[] = [
      { pluginId: "hello", id: "main", title: "Hello", icon: "LayoutDashboard", surface: "main" },
    ]
    const idle = render(items)
    expect(idle).toContain("Hello")
    expect(idle).toContain("Automations")
    expect(idle).not.toMatch(/data-testid="plugin-sidebar-item:hello:main"[^>]*\sdisabled=""/)
    expect(idle).not.toMatch(/plugin-sidebar-item:hello:main"[^>]*aria-current="page"/)
    expect(idle).not.toMatch(/plugin-sidebar-item:hello:main"[^>]*bg-selected font-\[550\]/)
    const open = render(items, "/plugins/hello/main")
    expect(open).toMatch(/plugin-sidebar-item:hello:main"[^>]*aria-current="page"/)
    expect(open).toMatch(/plugin-sidebar-item:hello:main"[^>]*bg-selected font-\[550\]/)
  })

  test("inside a project the create-now action is named Create empty session in that project and creates exactly one chat there; elsewhere it is New session, choose a project", async () => {
    const created: string[] = []
    const inProject = (
      <MemoryRouter>
        <RailPrimaryNav
          keybindings={null}
          pluginItems={NO_ITEMS}
          currentProject={{ id: "p-alpha", label: "kanna-app · alpha" }}
          onCreateChat={async (projectId) => { created.push(projectId) }}
          onClose={() => {}}
          dom={domAdapter}
        />
      </MemoryRouter>
    )
    const { container, cleanup } = await renderClientMarkup(inProject)
    try {
      const first = container.querySelector('nav[aria-label="Workspace"] button')
      if (!(first instanceof HTMLButtonElement)) throw new Error("no create button")
      expect(first.textContent).toBe("Create empty session in kanna-app · alpha")
      await act(async () => first.click())
      expect(created).toEqual(["p-alpha"])
    } finally {
      await cleanup()
    }
    expect(render()).toContain("New session<span class=\"sr-only\">, choose a project</span>")
  })
})
