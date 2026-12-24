import { describe, expect, test } from "vite-plus/test"
import { fallbackPathAfterClose, pluginPagePath, projectPath, resolvePageRoute } from "#client/lib/paneTree/pageTabs.ts"
import { createDefaultLayout, createPane, createTab } from "#client/lib/paneTree/tree.ts"
import type { PaneLayout, PaneTabTarget } from "#client/lib/paneTree/types.ts"

function layoutOf(targets: PaneTabTarget[], focusedIndex: number | null): PaneLayout {
  const tabs = targets.map((target) => createTab(target, 0))
  const focused = focusedIndex === null ? null : (tabs[focusedIndex]?.tabId ?? null)
  return { root: createPane("main", tabs, focused), focusedPaneId: "main" }
}

const chat = (chatId: string): PaneTabTarget => ({ kind: "chat", chatId })
const settings: PaneTabTarget = { kind: "page", page: "settings", path: "/settings/models" }
const cron: PaneTabTarget = { kind: "page", page: "cron", path: "/cron" }

describe("resolvePageRoute", () => {
  test("maps every page URL to its kind and params", () => {
    expect(resolvePageRoute("/")).toEqual({ page: "projects", params: {} })
    expect(resolvePageRoute("/settings/models")).toEqual({ page: "settings", params: { sectionId: "models" } })
    expect(resolvePageRoute("/cron")).toEqual({ page: "cron", params: {} })
    expect(resolvePageRoute("/workflows/c1")).toEqual({ page: "workflows", params: { chatId: "c1" } })
    expect(resolvePageRoute("/boards/p1")).toEqual({ page: "boards", params: { projectId: "p1" } })
    expect(resolvePageRoute("/inbox")).toEqual({ page: "inbox", params: {} })
    expect(resolvePageRoute("/inbox/t1")).toEqual({ page: "inbox", params: { threadId: "t1" } })
  })

  test("maps a plugin page to its plugin and surface", () => {
    expect(pluginPagePath("hello", "main")).toBe("/plugins/hello/main")
    expect(resolvePageRoute(pluginPagePath("hello", "main"))).toEqual({
      page: "plugin",
      params: { pluginId: "hello", surfaceId: "main" },
    })
    expect(resolvePageRoute("/plugins/hello")).toBeNull()
  })

  test("a project page and each of its sections resolve to the project", () => {
    expect(resolvePageRoute("/projects")).toEqual({ page: "directory", params: {} })
    expect(resolvePageRoute(projectPath("p1"))).toEqual({ page: "project", params: { projectId: "p1" } })
    expect(resolvePageRoute(projectPath("p1", "changes"))).toEqual({ page: "project", params: { projectId: "p1", section: "changes" } })
    expect(resolvePageRoute("/")).toEqual({ page: "projects", params: {} })
  })

  test("a stack page or stack boards address saved before stacks were removed opens no page", () => {
    expect(resolvePageRoute("/stacks/s1")).toBeNull()
    expect(resolvePageRoute("/boards/stack/s1")).toBeNull()
  })

  test("leaves chat and single-board routes to their own tab kinds", () => {
    expect(resolvePageRoute("/chat/c1")).toBeNull()
    expect(resolvePageRoute("/boards/p1/b1")).toBeNull()
  })
})

describe("fallbackPathAfterClose", () => {
  test("goes to the focused tab, whether a chat or a page", () => {
    expect(fallbackPathAfterClose(layoutOf([chat("a"), settings], 0))).toBe("/chat/a")
    expect(fallbackPathAfterClose(layoutOf([chat("a"), settings], 1))).toBe("/settings/models")
  })

  test("prefers any chat over any page when the focused tab has no URL", () => {
    const terminal: PaneTabTarget = { kind: "terminal", terminalId: "t1" }
    expect(fallbackPathAfterClose(layoutOf([cron, terminal, chat("b")], 1))).toBe("/chat/b")
    expect(fallbackPathAfterClose(layoutOf([terminal, cron], 0))).toBe("/cron")
  })

  test("returns home when nothing navigable remains", () => {
    expect(fallbackPathAfterClose(createDefaultLayout())).toBe("/")
  })
})
