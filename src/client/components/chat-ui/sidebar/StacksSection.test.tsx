import { describe, expect, test } from "vite-plus/test"
import React, { act, createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { StackSummary, SidebarChatRow } from "#shared/types.ts"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { StacksSection } from "#client/components/chat-ui/sidebar/StacksSection.tsx"

function makeStack(id: string, title: string, memberCount: number, projectIds: string[] = []): StackSummary {
  return {
    id,
    title,
    projectIds,
    memberCount,
    createdAt: 1_000_000,
    updatedAt: 1_000_000,
  }
}

interface SectionOptions {
  expandedStackIds?: Set<string>
  onStartChat?: (stackId: string) => Promise<void>
  renderChatCreate?: (stack: StackSummary) => React.ReactNode
  onOpenBoards?: (stackId: string) => void
  onDeleteStack?: (stackId: string) => void
}

function sectionElement(
  stacks: StackSummary[],
  projects: Array<{ id: string; title: string }>,
  opts: SectionOptions = {}
) {
  const { expandedStackIds = new Set<string>(), onStartChat, renderChatCreate, onOpenBoards, onDeleteStack } = opts
  return createElement(
    TooltipProvider,
    null,
    createElement(StacksSection, {
      stacks,
      projects,
      expandedStackIds,
      onToggleExpanded: () => undefined,
      onOpenCreatePanel: () => undefined,
      onOpenStackMenu: () => undefined,
      onOpenBoards,
      onDeleteStack,
      onStartChat,
      renderChatCreate,
      chats: [] as SidebarChatRow[],
    })
  )
}

function renderSection(
  stacks: StackSummary[],
  projects: Array<{ id: string; title: string }>,
  opts: SectionOptions = {}
): string {
  return renderToStaticMarkup(sectionElement(stacks, projects, opts))
}

function parse(html: string): HTMLElement {
  const container = document.createElement("div")
  container.innerHTML = html
  return container
}

describe("StacksSection", () => {
  test("renders empty state copy when stacks list is empty", () => {
    const html = renderSection([], [{ id: "p1", title: "Project A" }, { id: "p2", title: "Project B" }])
    expect(html).toContain("A stack groups projects so one chat can read and write across them")
  })

  test("renders one row per stack with title and member-count badge", () => {
    const stacks = [
      makeStack("s1", "Alpha Stack", 2),
      makeStack("s2", "Beta Stack", 3),
    ]
    const projects = [{ id: "p1", title: "Project A" }, { id: "p2", title: "Project B" }]
    const html = renderSection(stacks, projects, { onDeleteStack: () => undefined })
    const rows = [...parse(html).querySelectorAll('[role="button"][aria-expanded]')]
    expect(rows.map((row) => row.parentElement?.textContent)).toEqual(["Alpha Stack2", "Beta Stack3"])
  })

  test("a stack row shows its member project names only while it is expanded", () => {
    const stacks = [
      makeStack("s1", "My Stack", 2, ["p1", "p2"]),
    ]
    const projects = [
      { id: "p1", title: "Project Alpha" },
      { id: "p2", title: "Project Beta" },
    ]
    const html = renderSection(stacks, projects, { expandedStackIds: new Set(["s1"]) })
    expect(html).toContain("Project Alpha")
    expect(html).toContain("Project Beta")

    const collapsed = renderSection(stacks, projects)
    expect(collapsed).toContain("My Stack")
    expect(collapsed).not.toContain("Project Alpha")
    expect(collapsed).not.toContain("Project Beta")
  })

  test("stack row has role=button and tabIndex=0 for keyboard navigation", () => {
    const stacks = [makeStack("s1", "My Stack", 1)]
    const projects = [{ id: "p1", title: "Project A" }, { id: "p2", title: "Project B" }]
    const html = renderSection(stacks, projects)
    expect(html).toContain('role="button"')
    expect(html).toContain("tabindex")
  })

  test("New stack is disabled until there are 2 projects to group", () => {
    const newStackDisabled = (projects: Array<{ id: string; title: string }>) =>
      parse(renderSection([], projects)).querySelector<HTMLButtonElement>('button[aria-label="New stack"]')?.disabled

    expect(newStackDisabled([{ id: "p1", title: "Only Project" }])).toBe(true)
    expect(newStackDisabled([{ id: "p1", title: "Project A" }, { id: "p2", title: "Project B" }])).toBe(false)
  })

  test("each stack row has a menu button for stack actions", () => {
    const stacks = [makeStack("s1", "My Stack", 2)]
    const projects = [{ id: "p1", title: "Project A" }, { id: "p2", title: "Project B" }]
    const html = renderSection(stacks, projects)
    expect(html).toContain('aria-label="Stack actions"')
  })

  test.each([
    { door: "actions button", open: () => document.querySelector<HTMLElement>('[aria-label="Stack actions"]')?.click() },
    {
      door: "right-click menu",
      open: () => document.querySelector('[role="button"][aria-expanded]')
        ?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 1, clientY: 1 })),
    },
  ])("choosing Boards from a stack's $door opens that stack's boards", async ({ open }) => {
    const opened: string[] = []
    const { cleanup } = await renderForLoopCheck(sectionElement([makeStack("s1", "My Stack", 2)], [], {
      onDeleteStack: () => undefined,
      onOpenBoards: (stackId) => { opened.push(stackId) },
    }))
    try {
      await act(async () => {
        open()
      })
      const boards = [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menu"] button')]
        .find((entry) => entry.textContent === "Boards")
      await act(async () => {
        boards?.click()
      })
      expect(opened).toEqual(["s1"])
    } finally {
      await cleanup()
    }
  })

  test("expanded stack with onStartChat shows '+ New chat' button", () => {
    const stacks = [makeStack("s1", "My Stack", 2, ["p1", "p2"])]
    const projects = [{ id: "p1", title: "Project A" }, { id: "p2", title: "Project B" }]
    const html = renderSection(stacks, projects, {
      expandedStackIds: new Set(["s1"]),
      onStartChat: async () => undefined,
    })
    expect(html).toContain("New chat")
  })

  test("renderChatCreate slot output appears under expanded stack", () => {
    const stacks = [makeStack("s1", "My Stack", 2, ["p1", "p2"])]
    const projects = [{ id: "p1", title: "Project A" }, { id: "p2", title: "Project B" }]
    const html = renderSection(stacks, projects, {
      expandedStackIds: new Set(["s1"]),
      onStartChat: async () => undefined,
      renderChatCreate: () => createElement("div", { "data-testid": "chat-create-slot" }, "FORM"),
    })
    expect(html).toContain("chat-create-slot")
    expect(html).toContain("FORM")
  })

  test("no '+ New chat' button when onStartChat is undefined", () => {
    const stacks = [makeStack("s1", "My Stack", 2, ["p1", "p2"])]
    const projects = [{ id: "p1", title: "Project A" }, { id: "p2", title: "Project B" }]
    const html = renderSection(stacks, projects, { expandedStackIds: new Set(["s1"]) })
    expect(html).not.toContain("New chat")
  })

  test("renders star asterism separator between adjacent stacks but not above the first", () => {
    const stacks = [
      makeStack("s1", "Alpha", 1),
      makeStack("s2", "Beta", 1),
      makeStack("s3", "Gamma", 1),
    ]
    const projects = [{ id: "p1", title: "P1" }, { id: "p2", title: "P2" }]
    const html = renderSection(stacks, projects)
    const separatorCount = (html.match(/data-testid="stack-separator"/g) ?? []).length
    expect(separatorCount).toBe(2)
    expect(html).toContain("✦ ✦ ✦")
    expect(html).toContain('aria-hidden="true"')
  })

  test("no separator rendered when only one stack exists", () => {
    const stacks = [makeStack("s1", "Solo", 1)]
    const projects = [{ id: "p1", title: "P1" }, { id: "p2", title: "P2" }]
    const html = renderSection(stacks, projects)
    expect(html).not.toContain('data-testid="stack-separator"')
  })
})

describe("StacksSection — activity rollup", () => {
  test("renders the rollup label when the stack is busy", () => {
    const stack: StackSummary = {
      ...makeStack("s1", "API + Web", 2),
      activity: {
        activeChats: 2,
        agents: 3,
        loops: 1,
        workflows: 0,
        backgroundTasks: 0,
        awaitingAnswer: 0,
        failing: 0,
      },
    }
    const html = renderSection([stack], [])
    expect(html).toContain("3 agents, 1 loop")
  })

  test("renders no indicator when the stack is idle", () => {
    const html = renderSection([makeStack("s1", "API + Web", 2)], [])
    expect(html).toContain("API + Web")
    expect(html).not.toContain("agent")
  })
})
