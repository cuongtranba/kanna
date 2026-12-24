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
  it.each([
    ["getTextContent returns /<name> with no space of its own", { commandName: "clear", read: (node: SlashCommandNode): string | boolean => node.getTextContent(), expected: "/clear" }],
    ["$isSlashCommandNode returns true", { commandName: "help", read: (node: SlashCommandNode): string | boolean => $isSlashCommandNode(node), expected: true }],
  ])("%s", (_title, { commandName, read, expected }) => {
    const editor = buildEditor()
    let result: string | boolean = "UNSET"

    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const para = $createParagraphNode()
        const node = $createSlashCommandNode({ commandName })
        para.append(node)
        root.append(para)
        result = read(node)
      },
      { discrete: true },
    )

    expect(result).toBe(expected)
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
})
