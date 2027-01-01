import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test"
import { type ComponentProps, act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { clickOn, mountView } from "#client/lib/testing/mountView.tsx"
import { MemoryRouter } from "react-router-dom"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { EMPTY_CHAT_ACTIVITY, type SidebarChatRow, type SidebarData, type SidebarProjectGroup } from "#shared/types.ts"
import { useKannaSidebarStore } from "#client/stores/kannaSidebarStore.ts"
import { useSidebarSelectionStore } from "#client/stores/sidebarSelectionStore.ts"
import { useQuickSwitcherStore } from "#client/stores/quickSwitcherStore.ts"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { KannaSidebar } from "#client/app/KannaSidebar.tsx"
import { APP_NAME } from "#shared/branding.ts"

const HEADING_TESTID = 'data-testid="sidebar-section-heading"'

function createGroup(groupKey: string, starredAt?: number): SidebarProjectGroup {
  return {
    groupKey,
    localPath: `/tmp/${groupKey}`,
    chats: [],
    previewChats: [],
    olderChats: [],
    defaultCollapsed: false,
    ...(starredAt === undefined ? {} : { starredAt }),
  }
}

type SidebarProps = ComponentProps<typeof KannaSidebar>

function sidebarProps(data: SidebarData, overrides: Partial<SidebarProps> = {}): SidebarProps {
  return {
    data,
    activeChatId: null,
    connectionStatus: "connected",
    open: true,
    collapsed: false,
    onClose: () => undefined,
    onCollapse: () => undefined,
    currentProjectId: null,
    keybindings: null,
    actions: {
      onCreateChat: async () => undefined,
      onForkChat: async () => undefined,
      onRenameChat: async () => undefined,
      onArchiveChat: async () => undefined,
      onOpenArchivedChat: async () => undefined,
      onDeleteChat: async () => undefined,
      onArchiveBulkChats: async () => undefined,
      onDeleteBulkChats: async () => true,
      onOpenAddProjectModal: () => undefined,
      onCopyPath: async () => undefined,
      onOpenExternalPath: async () => undefined,
      onHideProject: async () => undefined,
      onDeleteProject: async () => undefined,
      onToggleStar: async () => undefined,
      onTogglePinChat: async () => undefined,
      onSetProjectInstructions: async () => undefined,
      onReorderProjectGroups: async () => undefined,
    },
    editorLabel: "Cursor",
    updateSnapshot: null,
    ...overrides,
  }
}

beforeEach(() => {
  useKannaSidebarStore.getState().setRailView("projects")
})

async function renderSidebar(data: SidebarData) {
  const { html, cleanup } = await renderClientMarkup(createElement(
    MemoryRouter,
    null,
    createElement(TooltipProvider, null, createElement(KannaSidebar, sidebarProps(data)))
  ))
  await cleanup()
  return html
}

describe("KannaSidebar section headings", () => {
  test("a starred project is labelled Starred", async () => {
    const html = await renderSidebar({
      starredProjectGroups: [createGroup("alpha", 42)],
      projectGroups: [createGroup("beta")],
    })

    const starredHeadingIndex = html.indexOf("Starred", html.indexOf(HEADING_TESTID))
    const alphaIndex = html.indexOf("alpha")

    expect(starredHeadingIndex).toBeGreaterThan(-1)
    expect(starredHeadingIndex).toBeLessThan(alphaIndex)
  })

  test("unstarred projects are labelled Projects", async () => {
    const html = await renderSidebar({
      starredProjectGroups: [createGroup("alpha", 42)],
      projectGroups: [createGroup("beta")],
    })

    const projectsHeadingIndex = html.indexOf("Projects", html.indexOf(HEADING_TESTID))
    const betaIndex = html.indexOf("beta")

    expect(projectsHeadingIndex).toBeGreaterThan(-1)
    expect(projectsHeadingIndex).toBeLessThan(betaIndex)
    expect(html.indexOf("alpha")).toBeLessThan(projectsHeadingIndex)
  })

  test("the Projects heading still labels the list when nothing is starred", async () => {
    const html = await renderSidebar({
      starredProjectGroups: [],
      projectGroups: [createGroup("beta")],
    })

    expect(html).toContain(HEADING_TESTID)
    expect(html.indexOf(HEADING_TESTID)).toBeLessThan(html.indexOf("beta"))
  })
})

describe("KannaSidebar top chrome band", () => {
  test("the brand row shows the mark, the app name and the collapse control", async () => {
    const { container, cleanup } = await renderClientMarkup(createElement(
      MemoryRouter,
      null,
      createElement(TooltipProvider, null, createElement(KannaSidebar, sidebarProps({ starredProjectGroups: [], projectGroups: [] }))),
    ))
    try {
      const collapse = container.querySelector('button[aria-label="Collapse sidebar"]')
      const brand = collapse?.parentElement
      if (!brand) throw new Error("no brand row")
      expect(brand.textContent).toContain(APP_NAME)
      expect(brand.querySelector("svg.lucide-flower.text-logo")).not.toBeNull()
    } finally {
      await cleanup()
    }
  })
})

function chatRow(chatId: string): SidebarChatRow {
  return {
    _id: chatId,
    _creationTime: 1,
    chatId,
    title: `Chat ${chatId}`,
    status: "idle",
    unread: false,
    localPath: "/tmp/alpha",
    provider: "codex",
    activity: EMPTY_CHAT_ACTIVITY,
  }
}

function groupWithChats(chatIds: string[]): SidebarProjectGroup {
  const chats = chatIds.map(chatRow)
  return { ...createGroup("alpha"), chats, previewChats: chats }
}

function clickRow(container: HTMLElement, chatId: string, modifiers: MouseEventInit) {
  const button = container.querySelector(`[data-chat-id="${chatId}"] button`)
  if (!button) throw new Error(`no row button for ${chatId}`)
  act(() => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...modifiers }))
  })
}

let unmountSidebar: (() => void) | null = null

afterEach(() => {
  unmountSidebar?.()
  unmountSidebar = null
  useSidebarSelectionStore.getState().stopSelecting()
  useQuickSwitcherStore.getState().closeSwitcher()
})

describe("KannaSidebar modifier multi-select", () => {
  test("shift-click selects a range from the active chat, cmd-click adds one, and Archive receives the batch", async () => {
    const archived: string[][] = []
    const data: SidebarData = {
      starredProjectGroups: [],
      projectGroups: [groupWithChats(["A", "B", "C", "D"])],
    }
    const { container } = await mountView(createElement(KannaSidebar, sidebarProps(data, {
      activeChatId: "A",
      actions: {
        ...sidebarProps(data).actions,
        onArchiveBulkChats: async (chatIds) => {
          archived.push(chatIds)
        },
      },
    })))

    clickRow(container, "C", { shiftKey: true })
    expect(container.textContent).toContain("3 selected")

    clickRow(container, "D", { metaKey: true })
    expect(container.textContent).toContain("4 selected")

    const archive = [...container.querySelectorAll("button")].find((node) => node.textContent?.includes("Archive") && !node.closest("[data-chat-id]"))
    if (!archive) throw new Error("no bulk Archive button")
    await clickOn(archive)

    expect(archived).toEqual([["A", "B", "C", "D"]])
  })
})

function mountSidebar(data: SidebarData) {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  unmountSidebar = () => {
    act(() => {
      for (const node of container.querySelectorAll("*")) {
        for (const animation of node.getAnimations()) animation.finish()
      }
    })
    act(() => root.unmount())
    container.remove()
  }
  const show = (activeChatId: string | null) => act(() => {
    root.render(createElement(
      MemoryRouter,
      null,
      createElement(TooltipProvider, null, createElement(KannaSidebar, sidebarProps(data, { activeChatId }))),
    ))
  })
  return { container, show }
}

function projectGroup(groupKey: string, previewIds: string[], olderIds: string[], defaultCollapsed: boolean): SidebarProjectGroup {
  const previewChats = previewIds.map(chatRow)
  const olderChats = olderIds.map(chatRow)
  return { ...createGroup(groupKey), chats: [...previewChats, ...olderChats], previewChats, olderChats, defaultCollapsed }
}

const hasRow = (container: HTMLElement, chatId: string) => container.querySelector(`[data-chat-id="${chatId}"]`) !== null

describe("KannaSidebar reveals the active chat", () => {
  test("opening a chat whose project is collapsed expands that project", () => {
    const collapsed = projectGroup("collapsed-project", ["hidden-chat"], [], true)
    useKannaSidebarStore.getState().reconcileSidebarGroups([collapsed])
    const { container, show } = mountSidebar({ starredProjectGroups: [], projectGroups: [collapsed] })
    show(null)
    expect(hasRow(container, "hidden-chat")).toBe(false)

    show("hidden-chat")

    expect(hasRow(container, "hidden-chat")).toBe(true)
  })

  test("opening a chat listed under Show more expands the project's older chats", () => {
    const { container, show } = mountSidebar({
      starredProjectGroups: [],
      projectGroups: [projectGroup("long-project", ["recent-chat"], ["old-chat"], false)],
    })
    show(null)
    expect(hasRow(container, "old-chat")).toBe(false)

    show("old-chat")

    expect(hasRow(container, "old-chat")).toBe(true)
  })
})

describe("KannaSidebar focus on load", () => {
  test("the docked rail leaves keyboard focus where it was instead of pulling it onto its first control", () => {
    useViewportStore.getState().syncViewport(1440, 900)
    const { container, show } = mountSidebar({ starredProjectGroups: [], projectGroups: [] })
    const unmountRail = unmountSidebar
    unmountSidebar = () => {
      unmountRail?.()
      useViewportStore.setState(useViewportStore.getInitialState())
    }

    show(null)

    expect(container.querySelector('button[aria-label="Collapse sidebar"]')).not.toBeNull()
    expect(container.contains(document.activeElement)).toBe(false)
  })
})

describe("KannaSidebar mobile project search", () => {
  test("in the drawer, the rail's Search item opens the project switcher and closes the drawer", () => {
    let closeCount = 0
    const data: SidebarData = { starredProjectGroups: [], projectGroups: [] }
    useViewportStore.getState().syncViewport(390, 844)
    const container = document.createElement("div")
    document.body.appendChild(container)
    const root = createRoot(container)
    unmountSidebar = () => {
      act(() => root.unmount())
      container.remove()
      useViewportStore.setState(useViewportStore.getInitialState())
    }
    act(() => {
      root.render(createElement(
        MemoryRouter,
        null,
        createElement(TooltipProvider, null, createElement(KannaSidebar, sidebarProps(data, {
          onClose: () => {
            closeCount += 1
          },
        }))),
      ))
    })

    const search = [...container.querySelectorAll('nav[aria-label="Workspace"] button')].find((button) => button.textContent?.startsWith("Search"))
    if (!search) throw new Error("no Search item in the rail")
    expect(container.querySelector('button[aria-label="Close sidebar"]')).not.toBeNull()
    act(() => {
      search.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    })

    expect(useQuickSwitcherStore.getState().open).toBe(true)
    expect(closeCount).toBe(1)
  })
})

describe("KannaSidebar session rail", () => {
  function railData(): SidebarData {
    const pinned: SidebarChatRow = { ...chatRow("pinned"), title: "Pinned work", pinnedAt: 5, lastMessageAt: 1 }
    const alphaRecent: SidebarChatRow = { ...chatRow("alpha-recent"), lastMessageAt: 50 }
    const betaRecent: SidebarChatRow = { ...chatRow("beta-recent"), title: "Spacing work", localPath: "/tmp/beta", lastMessageAt: 90 }
    return {
      starredProjectGroups: [],
      projectGroups: [
        { ...createGroup("alpha"), chats: [pinned, alphaRecent], previewChats: [pinned, alphaRecent] },
        { ...createGroup("beta"), chats: [betaRecent], previewChats: [betaRecent] },
      ],
    }
  }

  test("lists pinned sessions, then recent sessions from every project, each exactly once", () => {
    useKannaSidebarStore.getState().setRailView("sessions")
    const { container, show } = mountSidebar(railData())
    show(null)
    const ids = [...container.querySelectorAll("[data-chat-id]")].map((node) => node.getAttribute("data-chat-id"))
    expect(ids).toEqual(["pinned", "beta-recent", "alpha-recent"])
    expect(container.textContent).toContain("Pinned")
    expect(container.textContent).toContain("Recent")
  })

  test("a recent row names the project that owns it", () => {
    useKannaSidebarStore.getState().setRailView("sessions")
    const { container, show } = mountSidebar(railData())
    show(null)
    expect(container.querySelector('[data-chat-id="beta-recent"]')?.textContent).toContain("beta")
  })

  test("the rail's destinations come in the documented order", () => {
    useKannaSidebarStore.getState().setRailView("sessions")
    const { container, show } = mountSidebar(railData())
    show(null)
    const nav = container.querySelector('nav[aria-label="Workspace"]')
    if (!nav) throw new Error("no workspace nav")
    const labels = [...nav.querySelectorAll("a, button")].map((node) => node.getAttribute("aria-label") ?? node.textContent?.trim() ?? "")
    const order = ["New session", "Search", "Home", "Inbox", "Projects", "Automations"].map((label) => labels.findIndex((text) => text.startsWith(label)))
    expect(order.every((index) => index >= 0)).toBe(true)
    expect([...order].sort((left, right) => left - right)).toEqual(order)
  })

  test("By project brings back the project-grouped list, and Sessions returns to the rail", () => {
    useKannaSidebarStore.getState().setRailView("sessions")
    const { container, show } = mountSidebar(railData())
    show(null)
    expect(container.innerHTML).not.toContain('data-testid="sidebar-section-heading"')
    const pressView = (label: string) => {
      const toggle = [...container.querySelectorAll("button")].find((node) => node.textContent?.trim() === label)
      if (!toggle) throw new Error(`no ${label} toggle`)
      act(() => {
        toggle.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
      })
    }
    pressView("By project")
    expect(container.innerHTML).toContain('data-testid="sidebar-section-heading"')
    pressView("Sessions")
    expect(container.innerHTML).not.toContain('data-testid="sidebar-section-heading"')
  })

  test("Collapse all is an icon control beside the view switch, only in By project, and folds every project in one press", () => {
    useKannaSidebarStore.getState().setRailView("sessions")
    const data: SidebarData = { starredProjectGroups: [], projectGroups: [projectGroup("fold-project", ["fold-chat"], [], false)] }
    useKannaSidebarStore.getState().reconcileSidebarGroups(data.projectGroups)
    const { container, show } = mountSidebar(data)
    show(null)
    const fold = (label: string) => container.querySelector(`button[aria-label="${label}"]`)
    expect(fold("Collapse all")).toBeNull()
    act(() => {
      useKannaSidebarStore.getState().setRailView("projects")
    })
    const collapse = fold("Collapse all")
    if (!collapse) throw new Error("no Collapse all control")
    expect(collapse.textContent).toBe("")
    expect(collapse.parentElement?.querySelector('[aria-label="Sidebar view"]')).not.toBeNull()
    const folded = () => useKannaSidebarStore.getState().collapsedSections.has("fold-project")
    expect(folded()).toBe(false)
    act(() => {
      collapse.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    })
    expect(folded()).toBe(true)
    expect(fold("Expand all")).not.toBeNull()
  })
})
