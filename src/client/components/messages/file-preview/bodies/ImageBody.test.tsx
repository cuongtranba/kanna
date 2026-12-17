import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { ImageBody } from "#client/components/messages/file-preview/bodies/ImageBody.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

const SRC: PreviewSource = {
  id: "i", contentUrl: "/u/a.png", displayName: "a.png", fileName: "a.png",
  mimeType: "image/png", size: 1, origin: "user_attachment",
}

describe("ImageBody", () => {
  test("renders an image with contentUrl, display-name alt text, pinch zoom, and containment", () => {
    const html = renderToStaticMarkup(<ImageBody source={SRC} />)
    expect(html).toContain('src="/u/a.png"')
    expect(html).toContain('alt="a.png"')
    expect(html).toContain("object-contain")
    expect(html).toContain("touch-action")
  })
})
