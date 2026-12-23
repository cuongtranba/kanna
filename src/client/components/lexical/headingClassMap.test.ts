import { describe, expect, test } from "vite-plus/test"
import { createElement, Fragment } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { renderMarkdownToReact } from "#client/components/lexical/markdown/lexicalToReact.tsx"
import { HEADING_CLASS_MAP, kannaEditorTheme } from "#client/components/lexical/config.ts"

describe("Lexical heading className map", () => {
  test("the editor theme and the static renderer read the same map", () => {
    expect(kannaEditorTheme.heading).toBe(HEADING_CLASS_MAP)
    for (const [tag, cls] of Object.entries(HEADING_CLASS_MAP)) {
      const markdown = `${"#".repeat(Number(tag.slice(1)))} Title`
      const html = renderToStaticMarkup(createElement(Fragment, null, renderMarkdownToReact(markdown)))
      expect(html).toContain(`<${tag} class="${cls}">`)
    }
  })

  test("headings use the scalable --text-N tokens, not arbitrary px utilities", () => {
    for (const cls of Object.values(HEADING_CLASS_MAP)) {
      expect(cls).not.toMatch(/text-\[\d+px\]/)
    }
  })
})
