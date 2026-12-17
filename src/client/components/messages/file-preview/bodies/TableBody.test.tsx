import "#client/lib/testing/setupHappyDom.ts"
import { describe, expect, test, beforeEach, afterEach, vi } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { TableBody } from "#client/components/messages/file-preview/bodies/TableBody.tsx"
import { __clearTextBodyCacheForTests } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

beforeEach(() => {
  __clearTextBodyCacheForTests()
  ;(globalThis as { fetch?: unknown }).fetch = vi.fn(async () => new Response("a,b\n1,2"))
})
afterEach(() => {
  delete (globalThis as { fetch?: unknown }).fetch
})

describe("TableBody", () => {
  test("renders a <table> shell with sticky thead class", () => {
    const html = renderToStaticMarkup(<TableBody source={{
      id: "t", contentUrl: "/u/x.csv", displayName: "x.csv", fileName: "x.csv",
      mimeType: "text/csv", size: 10, origin: "user_attachment",
    } satisfies PreviewSource} />)
    expect(html).toContain("<table")
  })
})
