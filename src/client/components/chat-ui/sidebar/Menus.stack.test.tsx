import { describe, expect, test } from "vite-plus/test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { StackActionsPopover } from "#client/components/chat-ui/sidebar/Menus.tsx"

describe("StackActionsPopover", () => {
  test("renders children inside trigger", () => {
    const html = renderToStaticMarkup(
      createElement(StackActionsPopover, {
        stackTitle: "My Stack",
        onRename: () => undefined,
        onEditMembers: () => undefined,
        onDelete: () => undefined,
        children: createElement("button", null, "Stack actions"),
      })
    )

    expect(html).toContain("Stack actions")
  })
})
