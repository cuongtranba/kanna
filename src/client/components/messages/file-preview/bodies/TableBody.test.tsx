import { expect, test } from "vite-plus/test"
import { TableBody } from "#client/components/messages/file-preview/bodies/TableBody.tsx"
import { __seedTextBodyCacheForTests } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"

const CSV: PreviewSource = {
  id: "t", contentUrl: "/u/x.csv", displayName: "x.csv", fileName: "x.csv",
  mimeType: "text/csv", size: 10, origin: "user_attachment",
}

test("TableBody shows the first CSV line as column headers and the rest as rows", async () => {
  __seedTextBodyCacheForTests(CSV, { status: "ready", content: "a,b\n1,2", truncated: false })
  const { container, cleanup } = await renderClientMarkup(<TableBody source={CSV} />)
  try {
    const cells = (selector: string) => [...container.querySelectorAll(selector)].map((cell) => cell.textContent)
    expect(cells("thead th")).toEqual(["a", "b"])
    expect(cells("tbody td")).toEqual(["1", "2"])
  } finally {
    await cleanup()
  }
})
