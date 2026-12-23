import { describe, expect, test } from "vite-plus/test"
import { downloadFile, shareViaWebShare } from "#client/components/messages/file-preview/actions.ts"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"
import { makeFakeDomPort, makeFakeClipboardPort } from "#client/adapters/testing/makeFakePorts.ts"

const SAMPLE: PreviewSource = {
  id: "x",
  contentUrl: "/u",
  displayName: "doc.txt",
  fileName: "doc.txt",
  mimeType: "text/plain",
  size: 10,
  origin: "user_attachment",
}

describe("shareViaWebShare", () => {
  test("shares the title and the absolute link when web share is available", async () => {
    const dom = makeFakeDomPort({ webShareSupported: true })
    const clipboard = makeFakeClipboardPort()
    const outcome = await shareViaWebShare(SAMPLE, { dom, clipboard })
    expect(outcome).toBe("shared")
    expect(dom.webShareCalls).toEqual([{ title: "doc.txt", url: "http://localhost/u" }])
  })

  test("copies the absolute link when web share is missing", async () => {
    const dom = makeFakeDomPort({ webShareSupported: false })
    const clipboard = makeFakeClipboardPort()
    const outcome = await shareViaWebShare(SAMPLE, { dom, clipboard })
    expect(outcome).toBe("copied")
    expect(clipboard.clipboard).toBe("http://localhost/u")
  })

  test("returns 'failed' when neither path works", async () => {
    const dom = makeFakeDomPort({ webShareSupported: false })
    const clipboard = makeFakeClipboardPort()
    clipboard.writeText = () => Promise.reject(new Error("no clipboard"))
    const outcome = await shareViaWebShare(SAMPLE, { dom, clipboard })
    expect(outcome).toBe("failed")
  })

  test("AbortError on share resolves silently as 'shared' (user dismissal is success)", async () => {
    const dom = makeFakeDomPort({ webShareSupported: true })
    dom.webShareError = new DOMException("user cancelled", "AbortError")
    const clipboard = makeFakeClipboardPort()
    const outcome = await shareViaWebShare(SAMPLE, { dom, clipboard })
    expect(outcome).toBe("shared")
  })
})

describe("downloadFile", () => {
  test("triggers download via DomPort", () => {
    const dom = makeFakeDomPort()
    downloadFile(SAMPLE, { dom })
    expect(dom.downloadCalls).toEqual([{ url: SAMPLE.contentUrl, filename: SAMPLE.fileName }])
  })
})
