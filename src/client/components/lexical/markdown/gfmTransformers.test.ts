import { describe, expect, test } from "vite-plus/test"
import { createHeadlessEditor } from "@lexical/headless"
import { $convertFromMarkdownString } from "@lexical/markdown"
import { HeadingNode, QuoteNode } from "@lexical/rich-text"
import {
  $isListItemNode,
  $isListNode,
  ListItemNode,
  ListNode,
} from "@lexical/list"
import { AutoLinkNode, LinkNode } from "@lexical/link"
import {
  $isCodeNode,
  CodeNode,
  CodeHighlightNode,
} from "@lexical/code"
import {
  $isTableNode,
  $isTableRowNode,
  $isTableCellNode,
  TableCellNode,
  TableNode,
  TableRowNode,
} from "@lexical/table"
import { $getRoot } from "lexical"
import { KANNA_BUILTIN_TRANSFORMERS } from "#client/components/lexical/markdown/gfmTransformers.ts"
import { buildKannaEditorConfig } from "#client/components/lexical/config.ts"


const ALL_NODES = [
  HeadingNode,
  QuoteNode,
  ListNode,
  ListItemNode,
  CodeNode,
  CodeHighlightNode,
  LinkNode,
  AutoLinkNode,
  TableNode,
  TableRowNode,
  TableCellNode,
]

function makeEditor() {
  return createHeadlessEditor(
    buildKannaEditorConfig({
      namespace: "test",
      nodes: ALL_NODES,
      editable: false,
    }),
  )
}

function parseMarkdown(markdown: string) {
  const editor = makeEditor()
  editor.update(() => {
    $convertFromMarkdownString(markdown, KANNA_BUILTIN_TRANSFORMERS, undefined, true)
  }, { discrete: true })
  return editor
}

describe("KANNA_BUILTIN_TRANSFORMERS", () => {

  test("fenced code block", () => {
    const md = "```typescript\nconst x = 1\n```"
    const editor = parseMarkdown(md)
    editor.getEditorState().read(() => {
      const code = $getRoot().getChildren().find($isCodeNode)
      expect(code?.getLanguage()).toBe("typescript")
    })
  })


  test("task list with checked and unchecked items", () => {
    const md = "- [x] Done\n- [ ] Pending"
    const editor = parseMarkdown(md)
    editor.getEditorState().read(() => {
      const children = $getRoot().getChildren()
      const list = children.find($isListNode)
      expect(list).toBeDefined()
      if (list && $isListNode(list)) {
        expect(list.getListType()).toBe("check")
        const items = list.getChildren().filter($isListItemNode)
        expect(items.length).toBe(2)
        expect(items[0]?.getChecked()).toBe(true)
        expect(items[1]?.getChecked()).toBe(false)
      }
    })
  })


  test("GFM pipe table produces TableNode with header and body rows", () => {
    const md = [
      "| Name   | Age |",
      "| ------ | --- |",
      "| Alice  | 30  |",
      "| Bob    | 25  |",
    ].join("\n")

    const editor = parseMarkdown(md)
    editor.getEditorState().read(() => {
      const children = $getRoot().getChildren()
      const table = children.find($isTableNode)
      expect(table).toBeDefined()

      if (table && $isTableNode(table)) {
        const rows = table.getChildren().filter($isTableRowNode)
        expect(rows.length).toBe(3)

        const headerRow = rows[0]
        if (headerRow && $isTableRowNode(headerRow)) {
          const headerCells = headerRow.getChildren().filter($isTableCellNode)
          expect(headerCells.length).toBe(2)
          for (const cell of headerCells) {
            if ($isTableCellNode(cell)) {
              expect(cell.hasHeader()).toBe(true)
            }
          }
        }

        const bodyRow1 = rows[1]
        if (bodyRow1 && $isTableRowNode(bodyRow1)) {
          const cells = bodyRow1.getChildren().filter($isTableCellNode)
          expect(cells.length).toBe(2)
        }
      }
    })
  })

})
