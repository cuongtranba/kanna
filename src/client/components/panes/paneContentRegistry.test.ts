import { describe, expect, test } from "vite-plus/test"
import { createPane } from "#client/lib/paneTree/index.ts"
import { renderPaneContent, type PaneContentRegistry } from "#client/components/panes/paneContentRegistry.ts"

const pane = createPane("p1")

const registry: PaneContentRegistry = {
  chat: (t, _p, focused) => `chat-${t.chatId}-${String(focused)}`,
  board: () => null,
  page: () => null,
  changes: (_t, _p, _focused) => "changes",
  terminal: (t, _p, _focused) => `terminal-${t.terminalId}`,
}

describe("renderPaneContent", () => {
  test("dispatches to the chat renderer for a chat target", () => {
    expect(renderPaneContent(registry, { kind: "chat", chatId: "c1" }, pane, true, true)).toBe("chat-c1-true")
    expect(renderPaneContent(registry, { kind: "chat", chatId: "c2" }, pane, false, true)).toBe("chat-c2-false")
  })

  test("dispatches to the changes renderer", () => {
    expect(renderPaneContent(registry, { kind: "changes" }, pane, false, true)).toBe("changes")
  })

  test("dispatches to the terminal renderer and passes terminalId", () => {
    expect(
      renderPaneContent(registry, { kind: "terminal", terminalId: "t1" }, pane, false, true),
    ).toBe("terminal-t1")
    expect(
      renderPaneContent(registry, { kind: "terminal", terminalId: "other" }, pane, false, true),
    ).toBe("terminal-other")
  })

  test("passes the pane to the renderer", () => {
    const seenIds: string[] = []
    const reg: PaneContentRegistry = {
      chat: (_t, p, _f) => { seenIds.push(p.id); return null },
      board: () => null,
      page: () => null,
      changes: (_t, p, _f) => { seenIds.push(p.id); return null },
      terminal: (_t, p, _f) => { seenIds.push(p.id); return null },
    }
    renderPaneContent(reg, { kind: "chat", chatId: "c1" }, pane, false, true)
    renderPaneContent(reg, { kind: "changes" }, pane, false, true)
    renderPaneContent(reg, { kind: "terminal", terminalId: "x" }, pane, false, true)
    expect(seenIds).toEqual(["p1", "p1", "p1"])
  })
})
