import "#client/lib/testing/setupHappyDom.ts"
import { describe, expect, test } from "vite-plus/test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { renderThemed } from "#client/lib/testing/renderThemed.tsx"
import { FilePreviewSheet, SheetBody, shouldCloseFromDragEnd } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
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
  test("when origin=offer_download, Download button rendered", () => {
    const html = renderSheetBody(SRC)
    expect(html).toContain("Download")
    expect(html).toContain("Share")
  })

  test.each(DOWNLOADABLE_ORIGINS)("when origin=%s, Download and Share are rendered", (origin) => {
    const html = renderSheetBody({ ...SRC, origin })
    expect(html).toContain(">Download<")
    expect(html).toContain("Share")
  })

  test("displayName rendered in DialogTitle for screen readers", () => {
    const html = renderSheetBody(SRC)
    expect(html).toContain("r.zip")
  })
})

describe("FilePreviewSheet smoke", () => {
  test("renders without throwing when closed", () => {
    expect(() =>
      renderToStaticMarkup(<FilePreviewSheet source={null} open={false} onOpenChange={() => {}} />),
    ).not.toThrow()
  })

  test("renders without throwing when open with source", () => {
    expect(() =>
      renderToStaticMarkup(<FilePreviewSheet source={SRC} open onOpenChange={() => {}} />),
    ).not.toThrow()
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
