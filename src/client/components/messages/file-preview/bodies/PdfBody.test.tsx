import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { PdfBody, UnknownFileBody } from "#client/components/messages/file-preview/bodies/PdfBody.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

const SRC: PreviewSource = {
  id: "p", contentUrl: "/u/x.pdf", displayName: "x.pdf", fileName: "x.pdf",
  mimeType: "application/pdf", size: 1, origin: "user_attachment",
}

describe("PdfBody", () => {
  test("embeds the PDF without a sandbox, which made Chromium browsers block the built-in viewer", () => {
    const html = renderToStaticMarkup(<PdfBody source={SRC} />)
    expect(html).toContain('src="/u/x.pdf"')
    expect(html).not.toContain("sandbox")
    expect(html).toContain("Open externally")
  })

  test("the frame fills the viewer instead of fixing its own height", () => {
    const html = renderToStaticMarkup(<PdfBody source={SRC} />)
    expect(html).toMatch(/<iframe[^>]*class="[^"]*\bh-full w-full\b/)
  })
})

describe("UnknownFileBody", () => {
  test("keeps a file of unknown type in a fully sandboxed frame", () => {
    const html = renderToStaticMarkup(<UnknownFileBody source={{ ...SRC, contentUrl: "/u/x.bin", mimeType: "application/octet-stream" }} />)
    expect(html).toContain('src="/u/x.bin"')
    expect(html).toContain('sandbox=""')
  })
})
