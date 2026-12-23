import { afterEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import type { LocalProjectSummary, SidebarChatRow, SidebarData } from "#shared/types.ts"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useQuickSwitcherStore } from "#client/stores/quickSwitcherStore.ts"
import { QuickSwitcher } from "#client/components/quick-switcher/QuickSwitcher.tsx"

function chat(chatId: string, title: string, lastMessageAt: number, stackId?: string): SidebarChatRow {
  return {
    _id: chatId,
    _creationTime: 0,
    chatId,
    title,
    status: "idle",
    unread: false,
    localPath: "/home/dev/kanna",
    provider: null,
    lastMessageAt,
    stackId,
    activity: {
      agents: 0,
      workflow: null,
      loop: null,
      backgroundTasks: 0,
      cron: null,
      awaitingAnswer: false,
      lastRunFailure: null,
    },
  }
}

const SIDEBAR: SidebarData = {
  starredProjectGroups: [],
  projectGroups: [
    {
      groupKey: "p-kanna",
      localPath: "/home/dev/kanna",
      defaultCollapsed: false,
      chats: [
        chat("c-new", "Newest session", 900),
        chat("c-old", "Older session", 100),
        chat("c-stack", "Stack worker", 950, "s1"),
      ],
      previewChats: [],
      olderChats: [],
    },
    {
      groupKey: "p-website",
      localPath: "/home/dev/website",
      defaultCollapsed: false,
      chats: [],
      previewChats: [],
      olderChats: [],
    },
  ],
  stacks: [{ id: "s1", title: "Platform stack", projectIds: ["p-kanna", "p-website"], memberCount: 2, createdAt: 0, updatedAt: 0 }],
}

const LOCAL_PROJECTS: LocalProjectSummary[] = [
  { localPath: "/home/dev/kanna", title: "kanna", source: "saved", chatCount: 2 },
  { localPath: "/home/dev/never-opened", title: "never-opened", source: "discovered", chatCount: 0 },
]

interface Harness {
  opened: string[]
  created: string[]
  openedPaths: string[]
  navigations: string[]
  cleanup: () => Promise<void>
  errors: string[]
  loopWarnings: string[]
}

async function mount(): Promise<Harness> {
  const opened: string[] = []
  const created: string[] = []
  const openedPaths: string[] = []
  const navigations: string[] = []

  act(() => {
    useKannaStateStore.getState().setSidebarData(SIDEBAR)
    useQuickSwitcherStore.getState().openSwitcher()
  })

  const rendered = await renderForLoopCheck(
    <QuickSwitcher
      homeDir="/home/dev"
      localProjects={LOCAL_PROJECTS}
      onOpenChat={(chatId) => opened.push(chatId)}
      onCreateChat={(projectId) => created.push(projectId)}
      onOpenProjectPath={(localPath) => openedPaths.push(localPath)}
      onNavigate={(path) => navigations.push(path)}
    />,
  )

  return {
    opened,
    created,
    openedPaths,
    navigations,
    errors: rendered.errors,
    loopWarnings: rendered.loopWarnings,
    cleanup: rendered.cleanup,
  }
}

function input(): HTMLInputElement {
  const element = document.querySelector('[role="combobox"]')
  if (!(element instanceof HTMLInputElement)) throw new Error("combobox input not found")
  return element
}

function optionLabels(): string[] {
  return [...document.querySelectorAll('[role="option"]')].map((node) => node.textContent ?? "")
}

function type(value: string) {
  const field = input()
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
    setter?.call(field, value)
    field.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

function press(key: string, init: KeyboardEventInit = {}) {
  act(() => {
    input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }))
  })
}

afterEach(() => {
  act(() => {
    useQuickSwitcherStore.getState().closeSwitcher()
  })
})

describe("QuickSwitcher", () => {
  test("filtering to a project and pressing Enter lists that project's sessions", async () => {
    const harness = await mount()
    try {
      type("website")
      expect(optionLabels().some((label) => label.includes("website"))).toBe(true)

      type("kanna")
      press("Enter")

      const labels = optionLabels()
      expect(labels.some((label) => label.includes("Newest session"))).toBe(true)
      expect(labels.some((label) => label.includes("New session in kanna"))).toBe(true)
    } finally {
      await harness.cleanup()
    }
  })

  test("a session belonging to a stack is never offered", async () => {
    const harness = await mount()
    try {
      type("kanna")
      press("Enter")
      expect(optionLabels().some((label) => label.includes("Stack worker"))).toBe(false)
    } finally {
      await harness.cleanup()
    }
  })

  test("Enter on the default highlight opens the most recent session", async () => {
    const harness = await mount()
    try {
      type("kanna")
      press("Enter")
      press("Enter")
      expect(harness.opened).toEqual(["c-new"])
      expect(harness.created).toEqual([])
    } finally {
      await harness.cleanup()
    }
  })

  test("arrowing down and pressing Enter opens the second session", async () => {
    const harness = await mount()
    try {
      type("kanna")
      press("Enter")
      press("ArrowDown")
      press("Enter")
      expect(harness.opened).toEqual(["c-old"])
    } finally {
      await harness.cleanup()
    }
  })

  test("Cmd+Enter on a project starts a new chat without opening a session", async () => {
    const harness = await mount()
    try {
      type("kanna")
      press("Enter", { metaKey: true })
      expect(harness.created).toEqual(["p-kanna"])
      expect(harness.opened).toEqual([])
    } finally {
      await harness.cleanup()
    }
  })

  test("a project with no sessions starts a new chat directly", async () => {
    const harness = await mount()
    try {
      type("website")
      press("Enter")
      expect(harness.created).toEqual(["p-website"])
    } finally {
      await harness.cleanup()
    }
  })

  test("finds an indexed project that has never been opened", async () => {
    const harness = await mount()
    try {
      type("never")
      expect(optionLabels().some((label) => label.includes("never-opened"))).toBe(true)
    } finally {
      await harness.cleanup()
    }
  })

  test("Enter on a never-opened project opens it by path rather than by project id", async () => {
    const harness = await mount()
    try {
      type("never")
      press("Enter")
      expect(harness.openedPaths).toEqual(["/home/dev/never-opened"])
      expect(harness.created).toEqual([])
    } finally {
      await harness.cleanup()
    }
  })

  test("a project present in both sources is listed once", async () => {
    const harness = await mount()
    try {
      type("kanna")
      expect(optionLabels().filter((label) => label.includes("kanna")).length).toBe(1)
    } finally {
      await harness.cleanup()
    }
  })

  test("Backspace on an empty session query returns to the project list", async () => {
    const harness = await mount()
    try {
      type("kanna")
      press("Enter")
      expect(optionLabels().some((label) => label.includes("Newest session"))).toBe(true)

      press("Backspace")
      expect(optionLabels().some((label) => label.includes("website"))).toBe(true)
    } finally {
      await harness.cleanup()
    }
  })

  test("choosing a session closes the switcher so it cannot fire twice", async () => {
    const harness = await mount()
    try {
      type("kanna")
      press("Enter")
      press("Enter")
      expect(useQuickSwitcherStore.getState().open).toBe(false)
    } finally {
      await harness.cleanup()
    }
  })

  test("typing a session title finds it without choosing a project first, and Enter opens it", async () => {
    const harness = await mount()
    try {
      type("older")
      press("Enter")
      expect(harness.opened).toEqual(["c-old"])
      expect(harness.created).toEqual([])
    } finally {
      await harness.cleanup()
    }
  })

  test("a stack session is found by its title and labelled with its stack rather than a project", async () => {
    const harness = await mount()
    try {
      type("stack worker")
      const first = optionLabels()[0] ?? ""
      expect(first).toContain("Stack worker")
      expect(first).toContain("Platform stack")
      press("Enter")
      expect(harness.opened).toEqual(["c-stack"])
    } finally {
      await harness.cleanup()
    }
  })

  test("choosing a stack by name opens the stack's own page", async () => {
    const harness = await mount()
    try {
      type("platform stack")
      const index = optionLabels().findIndex((label) => label.includes("Platform stack") && !label.includes("Stack worker"))
      expect(index).toBeGreaterThan(-1)
      for (let step = 0; step < index; step += 1) press("ArrowDown")
      press("Enter")
      expect(harness.navigations).toEqual(["/stacks/s1"])
    } finally {
      await harness.cleanup()
    }
  })

  test("an empty query lists recent sessions newest first, ahead of projects", async () => {
    const harness = await mount()
    try {
      const labels = optionLabels()
      expect(labels[0]).toContain("Stack worker")
      expect(labels[1]).toContain("Newest session")
      expect(labels[2]).toContain("Older session")
    } finally {
      await harness.cleanup()
    }
  })

  test("Enter pressed during an IME composition selects nothing", async () => {
    const harness = await mount()
    try {
      type("older")
      press("Enter", { isComposing: true })
      expect(harness.opened).toEqual([])
      expect(useQuickSwitcherStore.getState().open).toBe(true)
    } finally {
      await harness.cleanup()
    }
  })

  test("renders without a React loop warning or a Radix accessibility error", async () => {
    const harness = await mount()
    try {
      expect(harness.loopWarnings).toEqual([])
      expect(harness.errors).toEqual([])
    } finally {
      await harness.cleanup()
    }
  })
})

function sidebarWith(chats: SidebarChatRow[], archivedChats: SidebarChatRow[] = []): SidebarData {
  const [kanna, website] = SIDEBAR.projectGroups
  if (!kanna || !website) throw new Error("fixture needs both projects")
  return { ...SIDEBAR, projectGroups: [{ ...kanna, chats, archivedChats }, website] }
}

function updateSidebar(data: SidebarData) {
  act(() => {
    useKannaStateStore.getState().setSidebarData(data)
  })
}

function activeLabel(): string | null {
  const id = input().getAttribute("aria-activedescendant")
  return id ? document.getElementById(id)?.textContent ?? null : null
}

function failed(row: SidebarChatRow, lastMessageAt: number): SidebarChatRow {
  return { ...row, status: "failed", lastMessageAt }
}

const NEWEST = chat("c-new", "Newest session", 900)
const OLDER = chat("c-old", "Older session", 100)
const STACK = chat("c-stack", "Stack worker", 950, "s1")

describe("QuickSwitcher keeps the highlighted result through live updates", () => {
  test("a session that streams to the top keeps the highlight on the session that was chosen", async () => {
    const harness = await mount()
    try {
      press("ArrowDown")
      expect(activeLabel()).toContain("Newest session")
      updateSidebar(sidebarWith([NEWEST, { ...OLDER, lastMessageAt: 2_000 }, STACK]))
      expect(activeLabel()).toContain("Newest session")
      press("Enter")
      expect(harness.opened).toEqual(["c-new"])
    } finally {
      await harness.cleanup()
    }
  })

  test("when the highlighted session disappears Enter does nothing until an arrow key picks a visible row", async () => {
    const harness = await mount()
    try {
      press("ArrowDown")
      updateSidebar(sidebarWith([OLDER, STACK]))
      expect(input().getAttribute("aria-activedescendant")).toBeNull()
      press("Enter")
      expect(harness.opened).toEqual([])
      press("ArrowDown")
      expect(activeLabel()).toContain("Older session")
      press("Enter")
      expect(harness.opened).toEqual(["c-old"])
    } finally {
      await harness.cleanup()
    }
  })

  test("the first match of a typed query stays the Enter target while sessions stream and an IME composition ends", async () => {
    const harness = await mount()
    try {
      type("session")
      expect(activeLabel()).toContain("Older session")
      press("Enter", { isComposing: true })
      updateSidebar(sidebarWith([{ ...NEWEST, title: "Session plan", lastMessageAt: 3_000 }, OLDER, STACK]))
      expect(optionLabels()[0]).toContain("Session plan")
      press("Enter")
      expect(harness.opened).toEqual(["c-old"])
    } finally {
      await harness.cleanup()
    }
  })

  test("a highlighted session that fails and jumps to the top is still the one Enter opens", async () => {
    const harness = await mount()
    try {
      press("ArrowDown")
      press("ArrowDown")
      expect(activeLabel()).toContain("Older session")
      updateSidebar(sidebarWith([NEWEST, failed(OLDER, 5_000), STACK]))
      expect(activeLabel()).toContain("Older session")
      press("Enter")
      expect(harness.opened).toEqual(["c-old"])
    } finally {
      await harness.cleanup()
    }
  })

  test("an archived result keeps its highlight when another session is archived ahead of it", async () => {
    const archivedA = chat("c-arch-a", "Archived alpha", 500)
    const archivedB = chat("c-arch-b", "Archived beta", 400)
    updateSidebar(sidebarWith([NEWEST, OLDER, STACK], [archivedA, archivedB]))
    const harness = await mount()
    try {
      updateSidebar(sidebarWith([NEWEST, OLDER, STACK], [archivedA, archivedB]))
      act(() => {
        useQuickSwitcherStore.getState().toggleArchivedScope()
      })
      press("ArrowDown")
      expect(activeLabel()).toContain("Archived beta")
      updateSidebar(sidebarWith([OLDER, STACK], [{ ...NEWEST, lastMessageAt: 9_000 }, archivedA, archivedB]))
      expect(activeLabel()).toContain("Archived beta")
    } finally {
      await harness.cleanup()
    }
  })

  test("inside a project, a reordered session list keeps the highlighted session", async () => {
    const harness = await mount()
    try {
      type("kanna")
      press("Enter")
      press("ArrowDown")
      expect(activeLabel()).toContain("Older session")
      updateSidebar(sidebarWith([NEWEST, { ...OLDER, lastMessageAt: 4_000 }, STACK]))
      expect(activeLabel()).toContain("Older session")
      press("Enter")
      expect(harness.opened).toEqual(["c-old"])
    } finally {
      await harness.cleanup()
    }
  })
})
