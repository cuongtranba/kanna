import { afterEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter, useLocation } from "react-router-dom"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { RailPrimaryNav } from "#client/app/RailPrimaryNav.tsx"
import type { PluginSidebarItem } from "#client/plugins/contributionRegistry.ts"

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

  test("Inbox draws its name like every other destination, and with nothing unread no row in the rail is a filled slab", () => {
    const markup = render()
    expect(markup).toMatch(/<span class="min-w-0 flex-1 truncate">Inbox</)
    expect(markup).not.toContain("bg-primary")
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

  test("inside a project New session names that project and creates exactly one chat there; elsewhere it is New session, choose a project", async () => {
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
      expect(first.textContent).toBe("New session in kanna-app · alpha")
      await act(async () => first.click())
      expect(created).toEqual(["p-alpha"])
    } finally {
      await cleanup()
    }
    expect(render()).toContain("New session<span class=\"sr-only\">, choose a project</span>")
  })
})

const visitedPaths: string[] = []
const AUTOMATIONS_IS_CURRENT = /<button[^>]*aria-current="page"[^>]*>(?:(?!<\/button>).)*Automations/

function PathProbe() {
  const { pathname } = useLocation()
  visitedPaths.push(pathname)
  return null
}

describe("RailPrimaryNav Automations", () => {
  afterEach(() => {
    visitedPaths.length = 0
  })

  test("Automations is a destination like Projects: one click opens the Automations page, closes the drawer and opens no dialog", async () => {
    let closed = 0
    const { container, cleanup } = await renderClientMarkup(
      <MemoryRouter initialEntries={["/chat/c-7"]}>
        <RailPrimaryNav keybindings={null} pluginItems={NO_ITEMS} currentProject={null} onCreateChat={async () => {}} onClose={() => { closed += 1 }} dom={domAdapter} />
        <PathProbe />
      </MemoryRouter>,
    )
    try {
      const entry = [...container.querySelectorAll("button")].find((button) => button.textContent === "Automations")
      if (!entry) throw new Error("no Automations entry in the rail")
      expect(entry.getAttribute("aria-haspopup")).toBeNull()
      expect(entry.getAttribute("aria-expanded")).toBeNull()
      await act(async () => entry.click())
      expect(visitedPaths.at(-1)).toBe("/automations")
      expect(closed).toBe(1)
      expect(document.querySelector('[role="dialog"]')).toBeNull()
    } finally {
      await cleanup()
    }
  })

  test("the Automations row is marked current on each automation page and nowhere else", () => {
    for (const path of ["/automations", "/cron", "/webhooks", "/workflows/c-7"]) {
      expect(render(NO_ITEMS, path)).toMatch(AUTOMATIONS_IS_CURRENT)
    }
    expect(render(NO_ITEMS, "/projects")).not.toMatch(AUTOMATIONS_IS_CURRENT)
  })
})
