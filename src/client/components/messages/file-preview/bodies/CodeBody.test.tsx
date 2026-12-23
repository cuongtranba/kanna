import { expect, test } from "vite-plus/test"
import { renderThemed } from "#client/lib/testing/renderThemed.tsx"
import { CodeBody } from "#client/components/messages/file-preview/bodies/CodeBody.tsx"
import { __seedTextBodyCacheForTests } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

const CODE: PreviewSource = {
  id: "c", contentUrl: "/u/x.ts", displayName: "x.ts", fileName: "x.ts",
  mimeType: "text/plain", size: 10, origin: "user_attachment",
}

test("CodeBody shows the code as plain text before highlighting is ready", () => {
  __seedTextBodyCacheForTests(CODE, { status: "ready", content: "const x = 1", truncated: false })
  expect(renderThemed(<CodeBody source={CODE} />)).toContain("const x = 1</pre>")
})
