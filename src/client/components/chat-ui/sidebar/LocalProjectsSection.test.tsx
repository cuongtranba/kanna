import { describe, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { ClientRect } from "@dnd-kit/core"
import { EMPTY_CHAT_ACTIVITY } from "#shared/types.ts"
import type { SidebarChatRow, SidebarProjectGroup } from "#shared/types.ts"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import {
  getProjectGroupReorderPreviewTargetId,
  LocalProjectsSection,
} from "#client/components/chat-ui/sidebar/LocalProjectsSection.tsx"

const nowMs = 1_000_000
const hourMs = 60 * 60 * 1_000
const HEADING_TESTID = 'data-testid="sidebar-section-heading"'

function createChat(chatId: string, lastMessageAt: number): SidebarChatRow {
  return {
    _id: chatId,
    _creationTime: 1,
    chatId,
    title: chatId,
    status: "idle",
    unread: false,
    localPath: "/tmp/project-a",
    provider: "codex",
    lastMessageAt,
    activity: EMPTY_CHAT_ACTIVITY,
  }
}

function renderSection(
  projectGroups: SidebarProjectGroup[],
  {
    expandedGroups = new Set<string>(),
    collapsedSections = new Set<string>(),
    onNewLocalChat,
    heading,
  }: {
    expandedGroups?: Set<string>
    collapsedSections?: Set<string>
    onNewLocalChat?: (localPath: string) => Promise<void>
    heading?: string
  } = {}
) {
  return renderToStaticMarkup(createElement(
    TooltipProvider,
    null,
    createElement(LocalProjectsSection, {
      projectGroups,
      heading,
      editorLabel: "Cursor",
      collapsedSections,
      expandedGroups,
      onToggleSection: () => undefined,
      onToggleExpandedGroup: () => undefined,
      renderChatRow: (chat: SidebarChatRow) => createElement("div", { key: chat.chatId }, chat.title),
      onNewLocalChat,
      isConnected: true,
    })
  ))
}

function createRect(top: number, height = 80): ClientRect {
  return {
    top,
    height,
    left: 0,
    width: 240,
    right: 240,
    bottom: top + height,
  }
}

describe("LocalProjectsSection", () => {
  test("places show less between the collapsed slice and remaining chats", () => {
    const projectGroups: SidebarProjectGroup[] = [{
      groupKey: "project-a",
      localPath: "/tmp/project-a",
      chats: [
        createChat("chat-1", nowMs - hourMs),
        createChat("chat-2", nowMs - 2 * hourMs),
        createChat("chat-3", nowMs - 25 * hourMs),
      ],
      previewChats: [
        createChat("chat-1", nowMs - hourMs),
        createChat("chat-2", nowMs - 2 * hourMs),
      ],
      olderChats: [createChat("chat-3", nowMs - 25 * hourMs)],
      defaultCollapsed: false,
    }]

    const html = renderSection(projectGroups, { expandedGroups: new Set(["project-a"]) })

    expect(html).toContain("Show less")
    expect(html.indexOf("chat-1")).toBeLessThan(html.indexOf("Show less"))
    expect(html.indexOf("Show less")).toBeLessThan(html.indexOf("chat-3"))
  })

  test("a collapsed group shows its preview chats and hides older ones behind Show more", () => {
    const projectGroups: SidebarProjectGroup[] = [{
      groupKey: "project-a",
      localPath: "/tmp/project-a",
      chats: Array.from({ length: 7 }, (_, index) => (
        createChat(`chat-${index + 1}`, nowMs - (25 + index) * hourMs)
      )),
      previewChats: Array.from({ length: 5 }, (_, index) => (
        createChat(`chat-${index + 1}`, nowMs - (25 + index) * hourMs)
      )),
      olderChats: Array.from({ length: 2 }, (_, index) => (
        createChat(`chat-${index + 6}`, nowMs - (30 + index) * hourMs)
      )),
      defaultCollapsed: true,
    }]

    const html = renderSection(projectGroups)

    expect(html).toContain("Show more")
    expect(html).toContain("chat-1")
    expect(html).toContain("chat-5")
    expect(html).not.toContain("chat-6")
    expect(html).not.toContain("chat-7")
  })

  test("shows a faux new chat row when an empty project is expanded", () => {
    const projectGroups: SidebarProjectGroup[] = [{
      groupKey: "project-a",
      localPath: "/tmp/project-a",
      chats: [],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
    }]

    const html = renderSection(projectGroups, {
      onNewLocalChat: async () => undefined,
    })

    expect(html).toContain(">New session</span>")
    expect(html).not.toContain("Show more")
  })

  test("hides the faux new chat row when the empty project is collapsed", () => {
    const projectGroups: SidebarProjectGroup[] = [{
      groupKey: "project-a",
      localPath: "/tmp/project-a",
      chats: [],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
    }]

    const html = renderSection(projectGroups, {
      collapsedSections: new Set(["project-a"]),
      onNewLocalChat: async () => undefined,
    })

    expect(html).not.toContain(">New session</span>")
  })

  test("labels the list with its own heading so it is not read as part of the section above", () => {
    const projectGroups: SidebarProjectGroup[] = [{
      groupKey: "project-a",
      localPath: "/tmp/project-a",
      chats: [],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
      starredAt: 42,
    }]

    const html = renderSection(projectGroups, { heading: "Starred" })

    expect(html).toContain(HEADING_TESTID)
    expect(html.indexOf(HEADING_TESTID)).toBeLessThan(html.indexOf("project-a"))
    expect(html.slice(html.indexOf(HEADING_TESTID))).toContain("Starred")
  })

  test("omits the heading when no heading is supplied", () => {
    const projectGroups: SidebarProjectGroup[] = [{
      groupKey: "project-a",
      localPath: "/tmp/project-a",
      chats: [],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
    }]

    const html = renderSection(projectGroups)

    expect(html).not.toContain(HEADING_TESTID)
  })

  test("omits the heading when the list is empty", () => {
    const html = renderSection([], { heading: "Starred" })

    expect(html).not.toContain(HEADING_TESTID)
  })

  test.each([
    { item: "Star project", starredAt: undefined, starred: true },
    { item: "Unstar project", starredAt: 42, starred: false },
  ])("choosing '$item' in a project's menu asks for starred=$starred", async ({ item, starredAt, starred }) => {
    const requests: Array<[string, boolean]> = []
    const { cleanup } = await renderForLoopCheck(createElement(
      TooltipProvider,
      null,
      createElement(LocalProjectsSection, {
        projectGroups: [{
          groupKey: "project-a",
          localPath: "/tmp/project-a",
          chats: [],
          previewChats: [],
          olderChats: [],
          defaultCollapsed: false,
          starredAt,
        }],
        editorLabel: "Cursor",
        collapsedSections: new Set<string>(),
        expandedGroups: new Set<string>(),
        onToggleSection: () => undefined,
        onToggleExpandedGroup: () => undefined,
        renderChatRow: () => null,
        onToggleStar: async (projectId: string, next: boolean) => { requests.push([projectId, next]) },
        onHideProject: async () => undefined,
        onCopyPath: async () => undefined,
        onOpenExternalPath: async () => undefined,
        isConnected: true,
      })
    ))
    try {
      await act(async () => {
        document.querySelector<HTMLElement>('[aria-label="Project options"]')?.click()
      })
      const choice = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((entry) => entry.textContent === item)
      await act(async () => {
        choice?.click()
      })
      expect(requests).toEqual([["project-a", starred]])
    } finally {
      await cleanup()
    }
  })

  test("starts the downward reorder preview when dragged top plus 20px crosses the target center", () => {
    const droppableRects = new Map([
      ["project-a", createRect(0)],
      ["project-b", createRect(80)],
      ["project-c", createRect(160)],
    ])

    expect(getProjectGroupReorderPreviewTargetId({
      activeId: "project-a",
      groupIds: ["project-a", "project-b", "project-c"],
      collisionRect: createRect(99),
      droppableRects,
    })).toBe("project-a")

    expect(getProjectGroupReorderPreviewTargetId({
      activeId: "project-a",
      groupIds: ["project-a", "project-b", "project-c"],
      collisionRect: createRect(100),
      droppableRects,
    })).toBe("project-b")
  })

  test("starts the upward reorder preview when dragged top plus 20px crosses the target center", () => {
    const droppableRects = new Map([
      ["project-a", createRect(0)],
      ["project-b", createRect(80)],
      ["project-c", createRect(160)],
    ])

    expect(getProjectGroupReorderPreviewTargetId({
      activeId: "project-c",
      groupIds: ["project-a", "project-b", "project-c"],
      collisionRect: createRect(101),
      droppableRects,
    })).toBe("project-c")

    expect(getProjectGroupReorderPreviewTargetId({
      activeId: "project-c",
      groupIds: ["project-a", "project-b", "project-c"],
      collisionRect: createRect(100),
      droppableRects,
    })).toBe("project-b")
  })
})
