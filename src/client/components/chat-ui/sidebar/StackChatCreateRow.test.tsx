import { describe, expect, test } from "vite-plus/test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { GitWorktree, StackSummary } from "#shared/types.ts"
import { StackChatCreateRow } from "#client/components/chat-ui/sidebar/StackChatCreateRow.tsx"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"

const noopAsync = async () => undefined

function makeWorktree(path: string, isPrimary = false): GitWorktree {
  return {
    path,
    branch: isPrimary ? "main" : "feat/branch",
    sha: "abc1234",
    isPrimary,
    isLocked: false,
  }
}

const STACK: StackSummary = {
  id: "stack-1",
  title: "My Stack",
  projectIds: ["p1", "p2"],
  memberCount: 2,
  createdAt: 0,
  updatedAt: 0,
}

const PROJECTS: Array<{ id: string; title: string; worktrees: GitWorktree[] }> = [
  {
    id: "p1",
    title: "Project Alpha",
    worktrees: [makeWorktree("/repos/alpha", true), makeWorktree("/repos/alpha-feat")],
  },
  {
    id: "p2",
    title: "Project Beta",
    worktrees: [makeWorktree("/repos/beta", true)],
  },
]

const ROW = createElement(StackChatCreateRow, {
  stack: STACK,
  projects: PROJECTS,
  onCreate: noopAsync,
  onCancel: () => undefined,
})

function renderRow(): string {
  return renderToStaticMarkup(ROW)
}

describe("StackChatCreateRow", () => {
  test("renders one row per stack member project", () => {
    const html = renderRow()
    expect(html).toContain("Project Alpha")
    expect(html).toContain("Project Beta")
  })

  test("each project row has a worktree select dropdown", () => {
    const html = renderRow()
    const selectCount = (html.match(/<select/g) ?? []).length
    expect(selectCount).toBeGreaterThanOrEqual(2)
  })

  test("each project row has a primary radio input", () => {
    const html = renderRow()
    expect(html).toContain('type="radio"')
    const radioCount = (html.match(/type="radio"/g) ?? []).length
    expect(radioCount).toBeGreaterThanOrEqual(2)
  })

  test("the first project is the primary by default", async () => {
    const { container, cleanup } = await renderClientMarkup(ROW)
    try {
      const primary = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter((radio) => radio.checked)
      expect(primary.map((radio) => radio.getAttribute("aria-label"))).toEqual(["Set Project Alpha as primary"])
    } finally {
      await cleanup()
    }
  })

  test("cancel button has type=button", () => {
    const html = renderRow()
    expect(html).toContain("Cancel")
    const cancelIndex = html.indexOf("Cancel")
    const beforeCancel = html.slice(0, cancelIndex)
    const lastButtonStart = beforeCancel.lastIndexOf("<button")
    const cancelButtonTag = html.slice(lastButtonStart, cancelIndex)
    expect(cancelButtonTag).toContain('type="button"')
  })

  test("single-project stack hides the Primary radio cluster", () => {
    const singleProjectStack: StackSummary = { ...STACK, projectIds: ["p1"], memberCount: 1 }
    const html = renderToStaticMarkup(
      createElement(StackChatCreateRow, {
        stack: singleProjectStack,
        projects: PROJECTS,
        onCreate: noopAsync,
        onCancel: () => undefined,
      })
    )
    expect(html).toContain("Project Alpha")
    expect(html).not.toContain('type="radio"')
    expect(html).not.toContain(">Primary<")
  })

  test("only a project with a single worktree has its select disabled", async () => {
    const { container, cleanup } = await renderClientMarkup(ROW)
    try {
      const selects = [...container.querySelectorAll("select")].map((select) => [select.getAttribute("aria-label"), select.disabled])
      expect(selects).toEqual([
        ["Worktree for Project Alpha", false],
        ["Worktree for Project Beta", true],
      ])
    } finally {
      await cleanup()
    }
  })

  test("default Create Chat button label is not the submitting variant", () => {
    const html = renderRow()
    expect(html).toContain("Create Chat")
    expect(html).not.toContain("Creating")
  })
})
