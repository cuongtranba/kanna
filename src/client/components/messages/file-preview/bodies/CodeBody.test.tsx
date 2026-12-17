import "#client/lib/testing/setupHappyDom.ts"
import { describe, expect, test, beforeEach, afterEach, vi } from "vite-plus/test"
import { renderThemed } from "#client/lib/testing/renderThemed.tsx"
import { CodeBody } from "#client/components/messages/file-preview/bodies/CodeBody.tsx"

beforeEach(() => {
  ;(globalThis as { fetch?: unknown }).fetch = vi.fn(async () => new Response("const x = 1"))
  vi.doMock("shiki", () => ({ codeToHtml: async () => "<pre class='shiki'>mocked</pre>" }))
})
afterEach(() => {
  delete (globalThis as { fetch?: unknown }).fetch
})

describe("CodeBody", () => {
  test("server-render outputs a <pre> wrapper (fallback markup before Shiki resolves)", () => {
    const html = renderThemed(<CodeBody source={{
      id: "c", contentUrl: "/u/x.ts", displayName: "x.ts", fileName: "x.ts",
      mimeType: "text/plain", size: 10, origin: "user_attachment",
    }} />)
    expect(html).toContain("<pre")
  })
})
