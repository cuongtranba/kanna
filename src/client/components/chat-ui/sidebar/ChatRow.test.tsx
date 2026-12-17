import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { EMPTY_CHAT_ACTIVITY } from "../../../../shared/types"
import { WorkspaceIcon } from "../../workspace/WorkspaceIcon"
import { ChatRow } from "./ChatRow"

const RUN_ICON = renderToStaticMarkup(<WorkspaceIcon name="run" className="size-4" />)
const DONE_ICON = renderToStaticMarkup(<WorkspaceIcon name="done" className="size-4" />)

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

  test("silent + live state: status label is in-flow, not absolute-positioned over BellOff", () => {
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
    const absoluteInset0Count = (html.match(/absolute\s+inset-0/g) ?? []).length
    expect(absoluteInset0Count).toBe(0)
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

    expect(html).toContain("Fork chat")
    expect(html).toContain("Archive chat")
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
