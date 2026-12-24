import { describe, expect, it } from "vite-plus/test"
import { createHeadlessEditor } from "@lexical/headless"
import { $getRoot, $createParagraphNode, type LexicalNode } from "lexical"
import {
  LocalFileLinkNode,
  $createLocalFileLinkNode,
  $isLocalFileLinkNode,
  type SerializedLocalFileLinkNode,
} from "#client/components/lexical/nodes/LocalFileLinkNode.tsx"

function notALexicalNode(value: unknown): LexicalNode {
  return value as LexicalNode
}

function buildEditor() {
  return createHeadlessEditor({
    namespace: "test",
    nodes: [LocalFileLinkNode],
    onError: (e: Error) => {
      throw e
    },
  })
}

describe("LocalFileLinkNode", () => {
  it.each([
    ["isInline() returns true", { link: { path: "/tmp/foo.ts" }, read: (node: LocalFileLinkNode): string | boolean => node.isInline(), expected: true }],
    ["getTextContent() returns the path", { link: { path: "/home/user/src/main.ts" }, read: (node: LocalFileLinkNode): string | boolean => node.getTextContent(), expected: "/home/user/src/main.ts" }],
    ["$isLocalFileLinkNode returns true for LocalFileLinkNode", { link: { path: "/tmp/file.txt", line: 10 }, read: (node: LocalFileLinkNode): string | boolean => $isLocalFileLinkNode(node), expected: true }],
  ])("%s", (_title, { link, read, expected }) => {
    const editor = buildEditor()
    let result: string | boolean = "UNSET"
    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const paragraph = $createParagraphNode()
        const node = $createLocalFileLinkNode(link)
        paragraph.append(node)
        root.append(paragraph)
        result = read(node)
      },
      { discrete: true },
    )
    expect(result).toBe(expected)
  })

  it("$isLocalFileLinkNode returns false for non-LocalFileLinkNode", () => {
    expect($isLocalFileLinkNode(null)).toBe(false)
    expect($isLocalFileLinkNode(undefined)).toBe(false)
    expect($isLocalFileLinkNode(notALexicalNode("not a node"))).toBe(false)
  })

  it("exportJSON / importJSON round-trip: path only", async () => {
    const editor = buildEditor()
    let serialized: SerializedLocalFileLinkNode | null = null
    let roundTripped: SerializedLocalFileLinkNode | null = null

    await new Promise<void>((resolve) => {
      editor.update(
        () => {
          const root = $getRoot()
          root.clear()
          const paragraph = $createParagraphNode()
          const node = $createLocalFileLinkNode({ path: "/src/server/agent.ts" })
          paragraph.append(node)
          root.append(paragraph)
          serialized = node.exportJSON() as SerializedLocalFileLinkNode
          const restored = LocalFileLinkNode.importJSON(serialized)
          roundTripped = restored.exportJSON() as SerializedLocalFileLinkNode
        },
        { discrete: true },
      )
      resolve()
    })

    expect(serialized).not.toBeNull()
    expect(serialized!.type).toBe("kanna-local-file-link")
    expect(serialized!.version).toBe(1)
    expect(serialized!.path).toBe("/src/server/agent.ts")
    expect(serialized!.line).toBeUndefined()
    expect(serialized!.column).toBeUndefined()

    expect(roundTripped!.path).toBe(serialized!.path)
    expect(roundTripped!.line).toBeUndefined()
    expect(roundTripped!.column).toBeUndefined()
  })

  it("exportJSON / importJSON round-trip: path + line + column", async () => {
    const editor = buildEditor()
    let serialized: SerializedLocalFileLinkNode | null = null
    let roundTripped: SerializedLocalFileLinkNode | null = null

    await new Promise<void>((resolve) => {
      editor.update(
        () => {
          const root = $getRoot()
          root.clear()
          const paragraph = $createParagraphNode()
          const node = $createLocalFileLinkNode({
            path: "/src/client/app/App.tsx",
            line: 42,
            column: 7,
          })
          paragraph.append(node)
          root.append(paragraph)
          serialized = node.exportJSON() as SerializedLocalFileLinkNode
          const restored = LocalFileLinkNode.importJSON(serialized)
          roundTripped = restored.exportJSON() as SerializedLocalFileLinkNode
        },
        { discrete: true },
      )
      resolve()
    })

    expect(serialized!.path).toBe("/src/client/app/App.tsx")
    expect(serialized!.line).toBe(42)
    expect(serialized!.column).toBe(7)

    expect(roundTripped!.path).toBe(serialized!.path)
    expect(roundTripped!.line).toBe(serialized!.line)
    expect(roundTripped!.column).toBe(serialized!.column)
  })

  it("clone() preserves all fields", () => {
    const editor = buildEditor()
    let isInstance = false
    let textContent = ""
    let line: number | undefined
    let column: number | undefined
    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        const paragraph = $createParagraphNode()
        const original = $createLocalFileLinkNode({ path: "/tmp/a.ts", line: 5, column: 12 })
        paragraph.append(original)
        root.append(paragraph)
        const cloned = LocalFileLinkNode.clone(original)
        isInstance = cloned instanceof LocalFileLinkNode
        textContent = cloned.getTextContent()
        line = cloned.exportJSON().line
        column = cloned.exportJSON().column
      },
      { discrete: true },
    )
    expect(isInstance).toBe(true)
    expect(textContent).toBe("/tmp/a.ts")
    expect(line).toBe(5)
    expect(column).toBe(12)
  })
})
