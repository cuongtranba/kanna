import "#client/lib/testing/setupHappyDom.ts"
import { describe, expect, test, beforeEach } from "vite-plus/test"
import type { ComponentType } from "react"
import { renderThemed } from "#client/lib/testing/renderThemed.tsx"
import { TextBody } from "#client/components/messages/file-preview/bodies/TextBody.tsx"
import { JsonBody } from "#client/components/messages/file-preview/bodies/JsonBody.tsx"
import { MarkdownBody } from "#client/components/messages/file-preview/bodies/MarkdownBody.tsx"
import { __clearTextBodyCacheForTests, __seedTextBodyCacheForTests } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

const makeSrc = (mime: string, name: string): PreviewSource => ({
  id: name, contentUrl: `/u/${  name}`, displayName: name, fileName: name,
  mimeType: mime, size: 100, origin: "user_attachment",
})

beforeEach(() => {
  __clearTextBodyCacheForTests()
})

function renderReady(Body: ComponentType<{ source: PreviewSource }>, source: PreviewSource, content: string): string {
  __seedTextBodyCacheForTests(source, { status: "ready", content, truncated: false })
  return renderThemed(<Body source={source} />, true)
}

describe("TextBody/JsonBody/MarkdownBody static markup", () => {
  test("TextBody shows the file's text", () => {
    expect(renderReady(TextBody, makeSrc("text/plain", "a.txt"), "line one\nline two")).toContain("line one\nline two</pre>")
  })

  test("JsonBody indents compact JSON", () => {
    expect(renderReady(JsonBody, makeSrc("application/json", "a.json"), "[1,[2]]")).toContain(">[\n  1,\n  [\n    2\n  ]\n]")
  })

  test("MarkdownBody lays the rendered markdown out as prose", () => {
    const container = document.createElement("div")
    container.innerHTML = renderReady(MarkdownBody, makeSrc("text/markdown", "a.md"), "# Plan")
    expect(container.querySelector(".prose h1")?.textContent).toBe("Plan")
  })

  test("MarkdownBody renders mermaid fences as diagrams, not plain code", () => {
    const html = renderReady(MarkdownBody, makeSrc("text/markdown", "plan.md"), "# Plan\n\n```mermaid\nflowchart TB\n  A --> B\n```\n")
    expect(html).toContain("group/mermaid")
  })

  test("MarkdownBody renders GFM tables as html tables", () => {
    const html = renderReady(MarkdownBody, makeSrc("text/markdown", "table.md"), "| a | b |\n| --- | --- |\n| 1 | 2 |\n")
    expect(html).toContain("<table")
  })
})
