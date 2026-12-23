import { describe, expect, test } from "vite-plus/test"
import { buildTabPresentationContext } from "#client/app/ChatPage/tabPresentationContext.ts"
import { describeTab } from "#client/components/panes/tabPresentation.ts"
import type { ProjectTerminalLayout } from "#client/stores/terminalLayoutStore.ts"
import type { BoardSummary, BoardViewSnapshot } from "#shared/boards/types.ts"
import type { SidebarChatRow, SidebarData, SidebarProjectGroup } from "#shared/types.ts"


function chat(chatId: string, title: string, extra: Partial<SidebarChatRow> = {}): SidebarChatRow {
  return { chatId, title, status: "idle", unread: false, ...extra } as SidebarChatRow
}

function group(groupKey: string, rows: Partial<SidebarProjectGroup>): SidebarProjectGroup {
  return {
    groupKey,
    localPath: `/repo/${groupKey}`,
    chats: [],
    previewChats: [],
    olderChats: [],
    defaultCollapsed: false,
    ...rows,
  } as SidebarProjectGroup
}

function sidebar(groups: Partial<SidebarData>): SidebarData {
  return { starredProjectGroups: [], projectGroups: [], stacks: [], ...groups } as SidebarData
}

function terminals(ids: [string, string][]): ProjectTerminalLayout {
  return {
    isVisible: true,
    mainSizes: [68, 32],
    nextTerminalIndex: ids.length,
    terminals: ids.map(([id, title]) => ({ id, title, size: 100 })),
  }
}

function board(id: string, title: string): BoardSummary {
  return { id, title, description: null, columnCount: 0, cardCount: 0, updatedAt: 0 }
}

function boardView(id: string, title: string): BoardViewSnapshot {
  return {
    board: {
      id,
      title,
      ownerKind: "project",
      ownerId: "p",
      description: null,
      templateId: null,
      cardFields: [],
      createdAt: 0,
      updatedAt: 0,
      archivedAt: null,
    },
    columns: [],
    counts: {},
    cards: {},
    cursors: {},
    chatLinksByCard: {},
    newSince: null,
  }
}

describe("buildTabPresentationContext", () => {
  test("titles a board tab from the boards snapshot", () => {
    const context = buildTabPresentationContext({
      terminalProjects: {},
      sidebarData: sidebar({}),
      boardsByOwner: { "project:proj-1": [board("board-1", "Sprint")] },
    })

    expect(describeTab({ kind: "board", boardId: "board-1" }, context).label).toBe("Sprint")
  })

  test("titles a board from its own view when the list was never loaded", () => {
    const context = buildTabPresentationContext({
      terminalProjects: {},
      sidebarData: sidebar({}),
      boardsByOwner: {},
      boardViews: { "board-1": boardView("board-1", "Sprint") },
    })

    expect(describeTab({ kind: "board", boardId: "board-1" }, context).label).toBe("Sprint")
  })

  test("a renamed board in the list wins over a stale view", () => {
    const context = buildTabPresentationContext({
      terminalProjects: {},
      sidebarData: sidebar({}),
      boardsByOwner: { "project:p": [board("board-1", "Renamed")] },
      boardViews: { "board-1": boardView("board-1", "Old name") },
    })

    expect(context.boardTitles?.["board-1"]).toBe("Renamed")
  })

  test("finds a board owned by any owner, not just one", () => {
    const context = buildTabPresentationContext({
      terminalProjects: {},
      sidebarData: sidebar({}),
      boardsByOwner: {
        "project:proj-1": [board("board-1", "Sprint")],
        "stack:stack-9": [board("board-2", "Bug triage")],
      },
    })

    expect(context.boardTitles?.["board-2"]).toBe("Bug triage")
  })

  test("an unknown board keeps the fallback rather than inventing a title", () => {
    const context = buildTabPresentationContext({
      terminalProjects: {},
      sidebarData: sidebar({}),
      boardsByOwner: {},
    })

    expect(describeTab({ kind: "board", boardId: "board-gone" }, context).label).toBe("Board")
  })

  test("titles chats from every group and every row bucket", () => {
    const context = buildTabPresentationContext({
      terminalProjects: {},
      sidebarData: sidebar({
        starredProjectGroups: [group("a", { chats: [chat("chat-1", "Starred")] })],
        projectGroups: [
          group("b", {
            previewChats: [chat("chat-2", "Preview")],
            olderChats: [chat("chat-3", "Older")],
          }),
        ],
      }),
      boardsByOwner: {},
    })

    expect(context.chatTitles).toEqual({ "chat-1": "Starred", "chat-2": "Preview", "chat-3": "Older" })
  })

  test("carries the live chat facts a tab draws its dot from", () => {
    const context = buildTabPresentationContext({
      terminalProjects: {},
      sidebarData: sidebar({
        projectGroups: [
          group("b", {
            chats: [chat("chat-1", "Busy", { status: "running", sessionState: "active" })],
          }),
        ],
      }),
      boardsByOwner: {},
    })

    const tab = describeTab({ kind: "chat", chatId: "chat-1" }, context)
    expect(tab.indicator?.tone).toBe("warning")
    expect(tab.pinned).toBe(true)
    expect(tab.sessionBadge?.kind).toBe("filled")
  })

  test("two projects' terminals with the same name are told apart by their project, and a unique name stays as it is", () => {
    const context = buildTabPresentationContext({
      terminalProjects: {
        alpha: terminals([["term-1", "Terminal A"], ["term-2", "Terminal B"]]),
        beta: terminals([["term-3", "Terminal A"]]),
      },
      sidebarData: sidebar({ projectGroups: [group("alpha", { localPath: "/work/alpha/kanna-app" }), group("beta", { localPath: "/work/beta/kanna-app" })] }),
      boardsByOwner: {},
    })

    expect([
      describeTab({ kind: "terminal", terminalId: "term-1" }, context).label,
      describeTab({ kind: "terminal", terminalId: "term-2" }, context).label,
      describeTab({ kind: "terminal", terminalId: "term-3" }, context).label,
    ]).toEqual(["Terminal A · kanna-app · alpha", "Terminal B", "Terminal A · kanna-app · beta"])
  })

  test("titles terminals from every project, not only the active one", () => {
    const context = buildTabPresentationContext({
      terminalProjects: {
        "proj-1": terminals([["term-1", "shell"]]),
        "proj-2": terminals([["term-2", "logs"]]),
      },
      sidebarData: sidebar({}),
      boardsByOwner: {},
    })

    expect(context.terminalTitles).toEqual({ "term-1": "shell", "term-2": "logs" })
  })
})
