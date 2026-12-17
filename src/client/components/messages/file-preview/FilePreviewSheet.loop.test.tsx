import "#client/lib/testing/setupHappyDom.ts"
import { describe, expect, test } from "vite-plus/test"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { FilePreviewSheet } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"

const SRC: PreviewSource = {
  id: "s", contentUrl: "/u/x.txt", displayName: "x.txt", fileName: "x.txt",
  mimeType: "text/plain", size: 10, origin: "user_attachment",
}

describe("FilePreviewSheet loop safety", () => {
  test("does not trigger Maximum update depth warnings on mount", async () => {
    const result = await renderForLoopCheck(<FilePreviewSheet source={SRC} open onOpenChange={() => {}} />)
    expect(result.loopWarnings).toEqual([])
    await result.cleanup()
  })
})
