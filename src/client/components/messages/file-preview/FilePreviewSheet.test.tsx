import "#client/lib/testing/setupHappyDom.ts"
import { describe, expect, test } from "vite-plus/test"
import { createElement } from "react"
import { renderThemed } from "#client/lib/testing/renderThemed.tsx"
import { PreviewBody, SheetBody, shouldCloseFromDragEnd } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import { Dialog } from "#client/components/ui/dialog.tsx"
import { __seedTextBodyCacheForTests } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import type { PreviewOrigin, PreviewSource } from "#client/components/messages/file-preview/types.ts"

const SRC: PreviewSource = {
  id: "s1", contentUrl: "/u/r.zip", displayName: "r.zip", fileName: "r.zip",
  mimeType: "application/zip", size: 10, origin: "offer_download",
}

const DOWNLOADABLE_ORIGINS: readonly PreviewOrigin[] = ["offer_download", "preview_file"]

function renderSheetBody(source: PreviewSource) {
  return renderThemed(createElement(Dialog, { open: true }, createElement(SheetBody, { source, onClose: () => {} })))
}

describe("SheetBody", () => {
  test.each(DOWNLOADABLE_ORIGINS)("when origin=%s, Download and Share are rendered", (origin) => {
    const html = renderSheetBody({ ...SRC, origin })
    expect(html).toContain(">Download<")
    expect(html).toContain("Share")
  })

  test("displayName rendered in DialogTitle for screen readers", () => {
    const html = renderSheetBody({ ...SRC, displayName: "Release bundle" })
    expect(html).toMatch(/<h2[^>]*>Release bundle<\/h2>/)
  })
})

describe("shouldCloseFromDragEnd", () => {
  const base = { startY: 100, lastY: 100, lastT: 0, now: 1000 }

  test("closes when dragged past the distance threshold", () => {
    expect(shouldCloseFromDragEnd({ ...base, endY: 100 + 121 })).toBe(true)
  })

  test("stays open just under the distance threshold with no flick", () => {
    expect(shouldCloseFromDragEnd({ startY: 100, lastY: 220, lastT: 1000, endY: 220, now: 1000 })).toBe(false)
  })

  test("closes on a fast downward flick even under the distance threshold", () => {
    expect(shouldCloseFromDragEnd({ startY: 100, lastY: 100, lastT: 990, endY: 130, now: 1000 })).toBe(true)
  })
})

describe("SheetBody — mermaid routing", () => {
  test("a mermaid file is drawn as a diagram", () => {
    const mermaidSrc: PreviewSource = {
      id: "m1", contentUrl: "/u/flow.mmd", displayName: "flow.mmd", fileName: "flow.mmd",
      mimeType: "text/vnd.mermaid", size: 50, origin: "preview_file",
    }
    __seedTextBodyCacheForTests(mermaidSrc, { status: "ready", content: "flowchart TB\n  A --> B\n", truncated: false })
    expect(renderSheetBody(mermaidSrc)).toContain("group/mermaid")
  })
})

describe("PreviewBody views", () => {
  const page: PreviewSource = {
    id: "h1", contentUrl: "/u/index.html", displayName: "index.html", fileName: "index.html",
    mimeType: "text/html", size: 40, origin: "local_file_link",
  }
  const PAGE_HTML = "<h1>The chat header</h1><script>document.title = 'x'</script>"

  function frameOf(html: string): HTMLIFrameElement | null {
    const container = document.createElement("div")
    container.innerHTML = html
    return container.querySelector("iframe")
  }

  test("an HTML file is drawn as the page it describes, in a frame that runs its scripts without access to Kanna", () => {
    __seedTextBodyCacheForTests(page, { status: "ready", content: PAGE_HTML, truncated: false })
    const frame = frameOf(renderThemed(<PreviewBody source={page} view="rendered" />))
    expect(frame?.getAttribute("srcdoc")).toBe(PAGE_HTML)
    expect(frame?.getAttribute("sandbox")).toBe("allow-scripts")
  })

  test("the source view shows the same HTML file as its code", () => {
    __seedTextBodyCacheForTests(page, { status: "ready", content: PAGE_HTML, truncated: false })
    const html = renderThemed(<PreviewBody source={page} view="source" />)
    expect(frameOf(html)).toBeNull()
    expect(html).toContain("&lt;h1&gt;The chat header&lt;/h1&gt;")
  })

  test("the source view of a markdown file shows its markup instead of the rendered prose", () => {
    const notes: PreviewSource = { ...page, id: "n1", contentUrl: "/u/notes.md", displayName: "notes.md", fileName: "notes.md", mimeType: "text/markdown" }
    __seedTextBodyCacheForTests(notes, { status: "ready", content: "# Plan", truncated: false })
    expect(renderThemed(<PreviewBody source={notes} view="source" />)).toContain("# Plan</pre>")
  })
})
