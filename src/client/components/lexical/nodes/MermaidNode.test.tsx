import { describe, expect, it } from "vite-plus/test"
import { createHeadlessEditor } from "@lexical/headless"
import { $getRoot, $createParagraphNode, type LexicalNode } from "lexical"
import {
  MermaidNode,
  $createMermaidNode,
  $isMermaidNode,
  type SerializedMermaidNode,
} from "#client/components/lexical/nodes/MermaidNode.tsx"

function notALexicalNode(value: unknown): LexicalNode {
  return value as LexicalNode
}

function buildEditor() {
  return createHeadlessEditor({
    namespace: "test",
    nodes: [MermaidNode],
    onError: (e: Error) => {
      throw e
    },
  })
}

describe("MermaidNode", () => {
  it.each([
    ["isInline() returns false (block-level)", { source: "graph LR\nA-->B", read: (node: MermaidNode): string | boolean => node.isInline(), expected: false }],
    ["getTextContent() returns the source string", { source: "graph TD\nA --> B", read: (node: MermaidNode): string | boolean => node.getTextContent(), expected: "graph TD\nA --> B" }],
    ["$isMermaidNode returns true for MermaidNode", { source: "pie\n title Example\n \"A\": 30", read: (node: MermaidNode): string | boolean => $isMermaidNode(node), expected: true }],
  ])("%s", (_title, { source, read, expected }) => {
    const editor = buildEditor()
    let result: string | boolean = "UNSET"
    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const paragraph = $createParagraphNode()
        const node = $createMermaidNode(source)
        paragraph.append(node)
        root.append(paragraph)
        result = read(node)
      },
      { discrete: true },
    )
    expect(result).toBe(expected)
  })

  it("$isMermaidNode returns false for non-MermaidNode", () => {
    expect($isMermaidNode(null)).toBe(false)
    expect($isMermaidNode(undefined)).toBe(false)
    expect($isMermaidNode(notALexicalNode("not a node"))).toBe(false)
  })

  it("exportJSON / importJSON round-trip preserves source", async () => {
    const editor = buildEditor()
    let serialized: SerializedMermaidNode | null = null
    let roundTripped: SerializedMermaidNode | null = null

    await new Promise<void>((resolve) => {
      editor.update(
        () => {
          const root = $getRoot()
          root.clear()
          const paragraph = $createParagraphNode()
          const node = $createMermaidNode("sequenceDiagram\nAlice->>Bob: Hello!")
          paragraph.append(node)
          root.append(paragraph)
          serialized = node.exportJSON() as SerializedMermaidNode
          const restored = MermaidNode.importJSON(serialized)
          roundTripped = restored.exportJSON() as SerializedMermaidNode
        },
        { discrete: true },
      )
      resolve()
    })

    expect(serialized).not.toBeNull()
    expect(serialized!.type).toBe("kanna-mermaid")
    expect(serialized!.version).toBe(1)
    expect(serialized!.source).toBe("sequenceDiagram\nAlice->>Bob: Hello!")

    expect(roundTripped!.type).toBe(serialized!.type)
    expect(roundTripped!.source).toBe(serialized!.source)
    expect(roundTripped!.version).toBe(serialized!.version)
  })

  it("clone() preserves source", () => {
    const editor = buildEditor()
    let isInstance = false
    let textContent = ""
    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const paragraph = $createParagraphNode()
        const original = $createMermaidNode("graph LR\nX-->Y")
        paragraph.append(original)
        root.append(paragraph)
        const cloned = MermaidNode.clone(original)
        isInstance = cloned instanceof MermaidNode
        textContent = cloned.getTextContent()
      },
      { discrete: true },
    )
    expect(isInstance).toBe(true)
    expect(textContent).toBe("graph LR\nX-->Y")
  })
})
