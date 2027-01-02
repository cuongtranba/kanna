import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { mountElement } from "#client/lib/testing/mountView.tsx"
import { EMPTY_CHAT_ACTIVITY, type SidebarChatRow, type SidebarData, type SidebarProjectGroup } from "#shared/types.ts"
import { buildSessionIndex } from "#client/lib/sessionIndex.ts"
import { WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"
import { ChatRow } from "#client/components/chat-ui/sidebar/ChatRow.tsx"

function iconDrawing(name: WorkspaceIconName): string {
  return renderToStaticMarkup(<WorkspaceIcon name={name} />).replace(/^<svg[^>]*>/, "")
}

const RUN_ICON = iconDrawing("run")
const DONE_ICON = iconDrawing("done")

const baseChat = {
  _id: "chat-row-1",
  _creationTime: 1,
  chatId: "chat-1",
  title: "Test chat",
  status: "idle" as const,
  unread: false,
  localPath: "/tmp/project",
  provider: "codex" as const,
  lastMessageAt: 0,
  activity: EMPTY_CHAT_ACTIVITY,
}

describe("ChatRow", () => {
  test("renders the relative age label by default", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={baseChat}
        activeChatId={null}
        nowMs={60_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )

    expect(html).toContain(">1m<")
    expect(html).toContain(DONE_ICON)
  })

  test("marks a pinned chat with an accessible Pinned label", () => {
    const render = (pinnedAt?: number) => renderToStaticMarkup(
      <ChatRow
        chat={{ ...baseChat, ...(pinnedAt === undefined ? {} : { pinnedAt }) }}
        activeChatId={null}
        nowMs={60_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )

    expect(render(5_000)).toContain('aria-label="Pinned"')
    expect(render()).not.toContain('aria-label="Pinned"')
  })

  test("a pinned chat that is running shows the running icon instead of the pin", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={{ ...baseChat, status: "running", pinnedAt: 5_000 }}
        activeChatId={null}
        nowMs={60_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )

    expect(html).toContain(RUN_ICON)
    expect(html).toContain('aria-label="Pinned, Running"')
  })

  test("falls back to the chat creation time for the age label", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={{ ...baseChat, _creationTime: 30_000, lastMessageAt: undefined }}
        activeChatId={null}
        nowMs={60_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )

    expect(html).toContain(">30s<")
  })

  test("prefers lastMessageAt over creation time for the age label", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={{ ...baseChat, _creationTime: 59_000, lastMessageAt: 0 }}
        activeChatId={null}
        nowMs={60_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )

    expect(html).toContain(">1m<")
    expect(html).not.toContain(">1s<")
  })

  test("renders the shortcut hint when the modifier is held", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={baseChat}
        activeChatId={null}
        nowMs={60_000}
        shortcutHint="1"
        showShortcutHint
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )

    expect(html).toContain(">1<")
    expect(html).toContain("<kbd")
    expect(html).not.toContain(">1m<")
  })

  test("live running state shows full word label with elapsed time", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={{ ...baseChat, status: "running", stateEnteredAt: 0 }}
        activeChatId={null}
        nowMs={12_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )
    expect(html).toContain("Running")
    expect(html).toContain("0:12")
  })

  test("idle chat with a running background agent shows the agent count instead of the age", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={{ ...baseChat, activity: { ...EMPTY_CHAT_ACTIVITY, agents: 1 } }}
        activeChatId={null}
        nowMs={60_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )
    expect(html).toContain(">1 agent<")
    expect(html).not.toContain(">1m<")
    expect(html).toContain(RUN_ICON)
    expect(html).not.toContain(DONE_ICON)
  })

  test("a silenced running chat shows both its status and the Silenced icon", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={{ ...baseChat, status: "running", stateEnteredAt: 0 }}
        activeChatId={null}
        nowMs={12_000}
        silent
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )
    expect(html).toContain("Running")
    expect(html).toContain('aria-label="Silenced"')
  })

  test("live waiting_for_user state shows Waiting label", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={{ ...baseChat, status: "waiting_for_user", stateEnteredAt: 0 }}
        activeChatId={null}
        nowMs={30_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )
    expect(html).toContain("Needs you")
    expect(html).toContain("0:30")
  })

  test("renders a fork action next to the archive action when the chat can fork", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={{ ...baseChat, canFork: true }}
        activeChatId={null}
        nowMs={60_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )

    expect(html).toContain("Fork session")
    expect(html).toContain("Archive session")
  })

  test("renders BellOff aria-label when silent is true", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={baseChat}
        activeChatId={null}
        nowMs={60_000}
        silent
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )

    expect(html).toContain("aria-label=\"Silenced\"")
  })

  test("does not render silent indicator when silent is false", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={baseChat}
        activeChatId={null}
        nowMs={60_000}
        silent={false}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
      />
    )

    expect(html).not.toContain("aria-label=\"Silenced\"")
  })
})

const SHARED_TITLE = "Fix the release script"

function sameTitledChat(chatId: string, localPath: string): SidebarChatRow {
  return { ...baseChat, _id: chatId, chatId, title: SHARED_TITLE, localPath }
}

function projectGroup(groupKey: string, localPath: string, chatId: string): SidebarProjectGroup {
  return { groupKey, localPath, chats: [sameTitledChat(chatId, localPath)], previewChats: [], olderChats: [], defaultCollapsed: false }
}

const SAME_NAMED_PROJECTS: SidebarData = {
  starredProjectGroups: [],
  projectGroups: [
    projectGroup("p-work", "/home/fixture/work/kanna", "chat-work"),
    projectGroup("p-personal", "/home/fixture/personal/kanna", "chat-personal"),
  ],
}

function accessibleName(node: Node): string {
  if (!(node instanceof Element)) return node.textContent ?? ""
  if (node.getAttribute("aria-hidden") === "true") return ""
  const label = node.getAttribute("aria-label")
  if (label) return label
  return [...node.childNodes].map(accessibleName).join("")
}

async function renderRailRows(data: SidebarData): Promise<HTMLElement> {
  const index = buildSessionIndex(data)
  const view = await mountElement(
    <>
      {index.sessions.map((entry) => (
        <ChatRow
          key={entry.chatId}
          chat={entry.row}
          activeChatId={null}
          nowMs={60_000}
          onSelectChat={() => undefined}
          onRenameChat={async () => undefined}
          onOpenInFinder={async () => undefined}
          onForkChat={async () => undefined}
          onArchiveChat={async () => undefined}
          onTogglePin={async () => undefined}
          onDeleteChat={async () => undefined}
          ownerLabel={entry.owner.label}
          ownerVisible
        />
      ))}
    </>,
  )
  return view.container
}

function rowButton(container: HTMLElement, chatId: string): HTMLButtonElement {
  const button = container.querySelector(`[data-chat-id="${chatId}"] button:not([aria-label])`)
  if (!(button instanceof HTMLButtonElement)) throw new Error(`no row button for ${chatId}`)
  return button
}

describe("ChatRow owner label", () => {
  test("same-titled sessions in same-named projects under different parents show distinct visible owner paths", async () => {
    const container = await renderRailRows(SAME_NAMED_PROJECTS)
    const visible = (chatId: string) => {
      const owner = rowButton(container, chatId).querySelector("[data-row-owner]")
      if (!(owner instanceof HTMLElement)) throw new Error(`no visible owner for ${chatId}`)
      expect(owner.closest(".sr-only")).toBeNull()
      return owner.textContent?.trim() ?? ""
    }
    expect(rowButton(container, "chat-work").querySelector("[data-flip-title]")?.textContent).toBe(SHARED_TITLE)
    expect(rowButton(container, "chat-personal").querySelector("[data-flip-title]")?.textContent).toBe(SHARED_TITLE)
    expect(visible("chat-work")).toBe("kanna · work")
    expect(visible("chat-personal")).toBe("kanna · personal")
  })

  test("each row's accessible name differs and carries its owner label exactly once", async () => {
    const container = await renderRailRows(SAME_NAMED_PROJECTS)
    const work = accessibleName(rowButton(container, "chat-work"))
    const personal = accessibleName(rowButton(container, "chat-personal"))
    expect(work).not.toBe(personal)
    expect(work.split("kanna · work")).toHaveLength(2)
    expect(personal.split("kanna · personal")).toHaveLength(2)
    expect(work).toContain(SHARED_TITLE)
    expect(personal).toContain(SHARED_TITLE)
  })

  test("a row whose title is not shared keeps its owner label out of view but in its name", () => {
    const html = renderToStaticMarkup(
      <ChatRow
        chat={baseChat}
        activeChatId={null}
        nowMs={60_000}
        onSelectChat={() => undefined}
        onRenameChat={async () => undefined}
        onOpenInFinder={async () => undefined}
        onForkChat={async () => undefined}
        onArchiveChat={async () => undefined}
        onTogglePin={async () => undefined}
        onDeleteChat={async () => undefined}
        ownerLabel="kanna · work"
      />,
    )
    expect(html).not.toContain("data-row-owner")
    expect(html).toContain('<span class="sr-only"> kanna · work</span>')
  })
})
