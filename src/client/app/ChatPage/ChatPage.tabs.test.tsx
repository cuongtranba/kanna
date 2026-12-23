
import { describe, expect, test } from "vite-plus/test"
import type { PaneLeaf, PaneTabTarget } from "#client/lib/paneTree/index.ts"
import { describeTab } from "#client/components/panes/tabPresentation.ts"
import {
  renderPaneContent,
  type PaneContentRegistry,
} from "#client/components/panes/paneContentRegistry.ts"

const CHAT_A = "chat-aaa"
const CHAT_B = "chat-bbb"

describe("ChatPage session-tabs", () => {
  test("two chat tabs render two different transcripts", () => {
    const rendered: string[] = []
    const registry: PaneContentRegistry = {
      chat: (target) => {
        rendered.push(`transcript:${target.chatId}`)
        return null
      },
      board: () => null,
      page: () => null,
      changes: () => null,
      terminal: () => null,
    }

    const pane: PaneLeaf = { kind: "pane", id: "p", tabs: [], focusedTabId: null }
    const targetA: PaneTabTarget = { kind: "chat", chatId: CHAT_A }
    const targetB: PaneTabTarget = { kind: "chat", chatId: CHAT_B }

    renderPaneContent(registry, targetA, pane, true, true)
    renderPaneContent(registry, targetB, pane, false, true)

    expect(rendered).toEqual([`transcript:${CHAT_A}`, `transcript:${CHAT_B}`])
    expect(rendered[0]).not.toBe(rendered[1])

    const titles = { [CHAT_A]: "First chat", [CHAT_B]: "Second chat" }
    expect(describeTab(targetA, { chatTitles: titles }).label).toBe("First chat")
    expect(describeTab(targetB, { chatTitles: titles }).label).toBe("Second chat")
  })
})
