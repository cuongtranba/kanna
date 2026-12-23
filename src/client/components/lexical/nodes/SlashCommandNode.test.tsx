import { describe, expect, it } from "vite-plus/test"
import { createHeadlessEditor } from "@lexical/headless"
import { $createParagraphNode, $getRoot } from "lexical"
import {
  $createSlashCommandNode,
  $isSlashCommandNode,
  SlashCommandNode,
  type SerializedSlashCommandNode,
} from "#client/components/lexical/nodes/SlashCommandNode.tsx"

function buildEditor() {
  return createHeadlessEditor({
    namespace: "test",
    nodes: [SlashCommandNode],
    onError: (e: Error) => {
      throw e
    },
  })
}

describe("SlashCommandNode", () => {
  it("getTextContent returns /<name> with no space of its own", () => {
    const editor = buildEditor()
    let textContent = ""

    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const para = $createParagraphNode()
        const node = $createSlashCommandNode({
          commandName: "clear",
        })
        para.append(node)
        root.append(para)
        textContent = node.getTextContent()
      },
      { discrete: true },
    )

    expect(textContent).toBe("/clear")
  })

  it("$isSlashCommandNode returns true", () => {
    const editor = buildEditor()
    let isCmd = false

    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const para = $createParagraphNode()
        const node = $createSlashCommandNode({
          commandName: "help",
        })
        para.append(node)
        root.append(para)
        isCmd = $isSlashCommandNode(node)
      },
      { discrete: true },
    )

    expect(isCmd).toBe(true)
  })

  it("exportJSON / importJSON round-trip", () => {
    const editor = buildEditor()
    let serialized: SerializedSlashCommandNode | null = null
    let roundTripped: SerializedSlashCommandNode | null = null

    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const para = $createParagraphNode()
        const node = $createSlashCommandNode({
          commandName: "exit",
        })
        para.append(node)
        root.append(para)
        serialized = node.exportJSON() as SerializedSlashCommandNode
        const restored = SlashCommandNode.importJSON(serialized)
        roundTripped = restored.exportJSON() as SerializedSlashCommandNode
      },
      { discrete: true },
    )

    expect(serialized).not.toBeNull()
    expect(serialized!.type).toBe("kanna-slash-command")
    expect(serialized!.commandName).toBe("exit")
    expect(serialized!.version).toBe(1)

    expect(roundTripped!.commandName).toBe(serialized!.commandName)
  })

  it("getType returns kanna-slash-command", () => {
    expect(SlashCommandNode.getType()).toBe("kanna-slash-command")
  })
})
