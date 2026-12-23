import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test"
import { type ComponentProps, act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import "#client/lib/testing/setupHappyDom.ts"
import { MemoryRouter } from "react-router-dom"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { EMPTY_CHAT_ACTIVITY, type SidebarChatRow, type SidebarData, type SidebarProjectGroup, type StackSummary } from "#shared/types.ts"
import { useKannaSidebarStore } from "#client/stores/kannaSidebarStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useSidebarSelectionStore } from "#client/stores/sidebarSelectionStore.ts"
import { useQuickSwitcherStore } from "#client/stores/quickSwitcherStore.ts"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { KannaSidebar } from "#client/app/KannaSidebar.tsx"
import { SHELL_TOP_BAND_CLASS } from "#client/lib/shellChrome.ts"
import { APP_NAME } from "#shared/branding.ts"

const STACKS_EMPTY_COPY = "Add your first stack"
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
      onCreateStack: async () => undefined,
      onEditStack: async () => undefined,
      onRemoveStack: async () => undefined,
      onCreateStackChat: async () => undefined,
      onListStackWorktrees: async () => [],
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
  test("a starred project is labelled Starred instead of trailing the Stacks section", async () => {
    const html = await renderSidebar({
      starredProjectGroups: [createGroup("alpha", 42)],
      projectGroups: [createGroup("beta")],
      stacks: [],
    })

    const stacksCopyIndex = html.indexOf(STACKS_EMPTY_COPY)
    const starredHeadingIndex = html.indexOf("Starred", html.indexOf(HEADING_TESTID))
    const alphaIndex = html.indexOf("alpha")

    expect(stacksCopyIndex).toBeGreaterThan(-1)
    expect(starredHeadingIndex).toBeGreaterThan(-1)
    expect(stacksCopyIndex).toBeLessThan(starredHeadingIndex)
    expect(starredHeadingIndex).toBeLessThan(alphaIndex)
  })

  test("unstarred projects are labelled Projects", async () => {
    const html = await renderSidebar({
      starredProjectGroups: [createGroup("alpha", 42)],
      projectGroups: [createGroup("beta")],
      stacks: [],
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
      stacks: [],
    })

    expect(html).toContain(HEADING_TESTID)
    expect(html.indexOf(HEADING_TESTID)).toBeLessThan(html.indexOf("beta"))
  })
})

describe("KannaSidebar Stacks Boards affordance", () => {
  test("renders a Stack row's actions menu without throwing", async () => {
    await expect(
      renderSidebar({
        starredProjectGroups: [],
        projectGroups: [],
        stacks: [
          {
            id: "stack-1",
            title: "Kanna + ccom",
            projectIds: [],
            memberCount: 0,
            createdAt: 0,
            updatedAt: 0,
          },
        ],
      })
    ).resolves.toContain("Kanna + ccom")
  })
})

describe("KannaSidebar top chrome band", () => {
  test("the brand row is the prototype brand block: mark, app name and the collapse control, spaced by its own margins instead of the top-band height", async () => {
    const { container, cleanup } = await renderClientMarkup(createElement(
      MemoryRouter,
      null,
      createElement(TooltipProvider, null, createElement(KannaSidebar, sidebarProps({ starredProjectGroups: [], projectGroups: [], stacks: [] }))),
    ))
    try {
      const collapse = container.querySelector('button[aria-label="Collapse sidebar"]')
      const brand = collapse?.parentElement
      if (!brand) throw new Error("no brand row")
      expect(brand.textContent).toContain(APP_NAME)
      expect(brand.querySelector("svg.lucide-flower.text-logo")).not.toBeNull()
      expect(brand.className).toContain("mx-1.5 mb-[21px] mt-1")
      expect(brand.className).toContain("text-21 font-[650] leading-[1.45] tracking-[-0.8px]")
      expect(brand.className).not.toContain(SHELL_TOP_BAND_CLASS)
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
      stacks: [],
    }
    const container = document.createElement("div")
    document.body.appendChild(container)
    const root = createRoot(container)
    unmountSidebar = () => {
      act(() => root.unmount())
      container.remove()
    }
    await act(async () => {
      root.render(createElement(
        MemoryRouter,
        null,
        createElement(TooltipProvider, null, createElement(KannaSidebar, sidebarProps(data, {
          activeChatId: "A",
          actions: {
            ...sidebarProps(data).actions,
            onArchiveBulkChats: async (chatIds) => {
              archived.push(chatIds)
            },
          },
        })))
      ))
    })

    clickRow(container, "C", { shiftKey: true })
    expect(container.textContent).toContain("3 selected")

    clickRow(container, "D", { metaKey: true })
    expect(container.textContent).toContain("4 selected")

    const archive = [...container.querySelectorAll("button")].find((node) => node.textContent?.includes("Archive") && !node.closest("[data-chat-id]"))
    if (!archive) throw new Error("no bulk Archive button")
    await act(async () => {
      archive.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    })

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
    const { container, show } = mountSidebar({ starredProjectGroups: [], projectGroups: [collapsed], stacks: [] })
    show(null)
    expect(hasRow(container, "hidden-chat")).toBe(false)

    show("hidden-chat")

    expect(hasRow(container, "hidden-chat")).toBe(true)
  })

  test("opening a chat listed under Show more expands the project's older chats", () => {
    const { container, show } = mountSidebar({
      starredProjectGroups: [],
      projectGroups: [projectGroup("long-project", ["recent-chat"], ["old-chat"], false)],
      stacks: [],
    })
    show(null)
    expect(hasRow(container, "old-chat")).toBe(false)

    show("old-chat")

    expect(hasRow(container, "old-chat")).toBe(true)
  })

  test("opening a stack chat whose project is starred shows it under its stack", () => {
    const stackChat: SidebarChatRow = { ...chatRow("stack-chat"), stackId: "stack-1" }
    const { container, show } = mountSidebar({
      starredProjectGroups: [{ ...createGroup("alpha", 42), chats: [stackChat], previewChats: [stackChat] }],
      projectGroups: [createGroup("beta")],
      stacks: [{ id: "stack-1", title: "Alpha + beta", projectIds: ["alpha", "beta"], memberCount: 2, createdAt: 0, updatedAt: 0 }],
    })

    show("stack-chat")

    expect(hasRow(container, "stack-chat")).toBe(true)
  })
})

describe("KannaSidebar mobile project search", () => {
  test("in the drawer, the rail's Search item opens the project switcher and closes the drawer", () => {
    let closeCount = 0
    const data: SidebarData = { starredProjectGroups: [], projectGroups: [], stacks: [] }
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
      stacks: [],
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
    const byProject = [...container.querySelectorAll("button")].find((node) => node.textContent?.trim() === "By project")
    if (!byProject) throw new Error("no By project toggle")
    act(() => {
      byProject.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    })
    expect(container.innerHTML).toContain('data-testid="sidebar-section-heading"')
  })
})

interface Deferred {
  promise: Promise<void>
  resolve: () => void
  reject: (error: Error) => void
}

function deferred(): Deferred {
  let resolve: () => void = () => undefined
  let reject: (error: Error) => void = () => undefined
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const stackS1: StackSummary = { id: "s1", title: "Rail", projectIds: ["alpha", "gamma"], memberCount: 2, createdAt: 0, updatedAt: 0 }
const stackS2: StackSummary = { id: "s2", title: "Docs", projectIds: ["beta", "gamma"], memberCount: 2, createdAt: 0, updatedAt: 0 }

function stackData(stacks: StackSummary[] = [stackS1, stackS2]): SidebarData {
  return { starredProjectGroups: [], projectGroups: [createGroup("alpha"), createGroup("beta"), createGroup("gamma")], stacks }
}

function mountStackSidebar(onEditStack: SidebarProps["actions"]["onEditStack"]) {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  unmountSidebar = () => {
    act(() => root.unmount())
    container.remove()
  }
  const show = (data: SidebarData) => act(() => {
    root.render(createElement(
      MemoryRouter,
      null,
      createElement(TooltipProvider, null, createElement(KannaSidebar, sidebarProps(data, {
        actions: { ...sidebarProps(data).actions, onEditStack },
      }))),
    ))
  })
  show(stackData())
  return { container, show }
}

function stackForm(container: HTMLElement): HTMLFormElement | null {
  return container.querySelector<HTMLInputElement>('input[aria-label="Stack name"]')?.closest("form") ?? null
}

function chipPressed(container: HTMLElement): Record<string, string | null> {
  const form = stackForm(container)
  if (!form) throw new Error("no stack form")
  return Object.fromEntries([...form.querySelectorAll("button[aria-pressed]")].map((chip) => [chip.textContent ?? "", chip.getAttribute("aria-pressed")]))
}

function pressInForm(container: HTMLElement, label: string) {
  const form = stackForm(container)
  const button = form && [...form.querySelectorAll("button")].find((node) => node.textContent === label)
  if (!button) throw new Error(`no ${label} button in the stack form`)
  act(() => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
  })
}

function replaceAlphaWithBeta(container: HTMLElement) {
  pressInForm(container, "alpha")
  pressInForm(container, "beta")
}

describe("KannaSidebar stack edit saves", () => {
  test("a save the server refuses keeps the form open with the chosen members and the reason, and Save retries the same edit", async () => {
    const calls: Array<{ stackId: string; projectIds: readonly string[]; baseProjectIds: readonly string[] }> = []
    const replies = [deferred(), deferred()]
    const { container } = mountStackSidebar(async (stackId, draft) => {
      calls.push({ stackId, projectIds: draft.projectIds, baseProjectIds: draft.baseProjectIds })
      await replies[calls.length - 1]?.promise
    })
    act(() => useKannaSidebarStore.getState().openStackEditPanel("s1"))
    replaceAlphaWithBeta(container)

    pressInForm(container, "Save")
    await act(async () => replies[0]?.reject(new Error("beta (/tmp/beta) was hidden after this form opened. Deselect it, or reopen its folder, and save again.")))

    expect(container.querySelector('[role="alert"]')?.textContent).toContain("was hidden after this form opened")
    expect(chipPressed(container)).toMatchObject({ alpha: "false", beta: "true", gamma: "true" })

    pressInForm(container, "Save")
    await act(async () => replies[1]?.resolve())

    expect(calls).toEqual([
      { stackId: "s1", projectIds: ["gamma", "beta"], baseProjectIds: ["alpha", "gamma"] },
      { stackId: "s1", projectIds: ["gamma", "beta"], baseProjectIds: ["alpha", "gamma"] },
    ])
    expect(stackForm(container)).toBeNull()
  })

  test("Save pressed twice while the first save is in flight sends one edit", async () => {
    let sent = 0
    const reply = deferred()
    const { container } = mountStackSidebar(async () => {
      sent += 1
      await reply.promise
    })
    act(() => useKannaSidebarStore.getState().openStackEditPanel("s1"))
    replaceAlphaWithBeta(container)

    pressInForm(container, "Save")
    pressInForm(container, "Save")
    await act(async () => reply.resolve())

    expect(sent).toBe(1)
  })

  test("a sidebar refresh while the form is open keeps the draft and the name, instructions and members it was opened with", async () => {
    const bases: Array<{ title: string; instructions: string; projectIds: readonly string[] }> = []
    const { container, show } = mountStackSidebar(async (_stackId, draft) => {
      bases.push({ title: draft.baseTitle, instructions: draft.baseInstructions, projectIds: draft.baseProjectIds })
    })
    act(() => useKannaSidebarStore.getState().openStackEditPanel("s1"))
    replaceAlphaWithBeta(container)

    show(stackData([{ ...stackS1, title: "Rail (renamed elsewhere)", instructions: "api first", projectIds: ["alpha", "gamma", "beta"], memberCount: 3 }, stackS2]))

    expect(chipPressed(container)).toMatchObject({ alpha: "false", beta: "true", gamma: "true" })
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Stack name"]')?.value).toBe("Rail")
    pressInForm(container, "Save")
    await act(async () => undefined)
    expect(bases).toEqual([{ title: "Rail", instructions: "", projectIds: ["alpha", "gamma"] }])
  })

  test("switching to another stack while a save is in flight shows that stack's own members, and the late failure neither closes it nor lands in it", async () => {
    const reply = deferred()
    const { container } = mountStackSidebar(async () => {
      await reply.promise
    })
    act(() => useKannaSidebarStore.getState().openStackEditPanel("s1"))
    replaceAlphaWithBeta(container)
    pressInForm(container, "Save")

    act(() => useKannaSidebarStore.getState().openStackEditPanel("s2"))
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Stack name"]')?.value).toBe("Docs")
    expect(chipPressed(container)).toMatchObject({ alpha: "false", beta: "true", gamma: "true" })

    await act(async () => reply.reject(new Error("This stack was deleted after this form opened. Cancel to close the form.")))

    expect(stackForm(container)).not.toBeNull()
    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect(useKannaStateStore.getState().commandError).toContain("This stack was deleted")
    act(() => useKannaSidebarStore.getState().closeStackPanel())
    useKannaStateStore.getState().setCommandError(null)
  })
})
