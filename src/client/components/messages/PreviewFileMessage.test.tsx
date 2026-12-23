import "#client/lib/testing/setupHappyDom.ts"
import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { HydratedPreviewFileToolCall } from "#shared/types.ts"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { PreviewFileMessage } from "#client/components/messages/PreviewFileMessage.tsx"

function buildMessage(overrides: Partial<HydratedPreviewFileToolCall> = {}): HydratedPreviewFileToolCall {
  return {
    id: "msg-pf-1",
    timestamp: new Date(0).toISOString(),
    kind: "tool",
    toolKind: "preview_file",
    toolName: "mcp__kanna__preview_file",
    toolId: "tool-pf-1",
    input: { path: "docs/spec.md", label: "Design Spec" },
    rawResult: undefined,
    isError: false,
    result: {
      contentUrl: "/api/local-file?path=%2Fhome%2Fproject%2Fdocs%2Fspec.md",
      relativePath: "docs/spec.md",
      fileName: "spec.md",
      displayName: "Design Spec",
      size: 4096,
      mimeType: "text/markdown; charset=utf-8",
    },
    ...overrides,
  }
}

describe("PreviewFileMessage", () => {
  test("renders card with file name and friendly type label", () => {
    const html = renderToStaticMarkup(<PreviewFileMessage message={buildMessage()} />)
    expect(html).toContain("Design Spec")
    expect(html).toContain("Markdown")
  })

  test("renders Markdown label when displayName has .md extension", () => {
    const msg = buildMessage({
      result: {
        contentUrl: "/api/local-file?path=%2Fhome%2Fproject%2Fdocs%2Fspec.md",
        relativePath: "docs/spec.md",
        fileName: "spec.md",
        displayName: "spec.md",
        size: 4096,
        mimeType: "text/markdown; charset=utf-8",
      },
    })
    const html = renderToStaticMarkup(<PreviewFileMessage message={msg} />)
    expect(html).toContain("spec.md")
    expect(html).toContain("Markdown")
  })

  test("renders size in tabular-nums", () => {
    const html = renderToStaticMarkup(<PreviewFileMessage message={buildMessage()} />)
    expect(html).toContain("tabular-nums")
    expect(html).toContain("4 KB")
  })

  test("does NOT include a download anchor", () => {
    const html = renderToStaticMarkup(<PreviewFileMessage message={buildMessage()} />)
    expect(html).not.toContain("download=")
  })

  test("renders nothing when result is missing", () => {
    const html = renderToStaticMarkup(<PreviewFileMessage message={buildMessage({ result: undefined })} />)
    expect(html).toBe("")
  })

  test("falls back to fileName when displayName empty", () => {
    const msg = buildMessage({
      result: {
        contentUrl: "/api/local-file?path=%2Fhome%2Fproject%2Fdocs%2Fspec.md",
        relativePath: "docs/spec.md",
        fileName: "spec.md",
        displayName: "",
        size: 0,
        mimeType: "text/markdown; charset=utf-8",
      },
    })
    const html = renderToStaticMarkup(<PreviewFileMessage message={msg} />)
    expect(html).toContain("spec.md")
  })

  test("downloading from the preview saves a labelled file under its real name, not its label", async () => {
    const message = buildMessage({
      result: {
        contentUrl: "/api/local-file?path=%2Fhome%2Fproject%2Fdocs%2Fflow.png",
        relativePath: "docs/flow.png",
        fileName: "flow.png",
        displayName: "Login flow",
        size: 4096,
        mimeType: "image/png",
      },
    })
    const savedNames: string[] = []
    const recordDownload = (event: Event) => {
      if (event.target instanceof HTMLAnchorElement) savedNames.push(event.target.download)
    }
    const clickButton = async (name: string) => {
      const button = [...document.querySelectorAll("button")]
        .find((candidate) => (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").startsWith(name))
      if (!button) throw new Error(`no ${name} button`)
      await act(async () => button.click())
    }
    document.addEventListener("click", recordDownload)
    const card = await renderForLoopCheck(<PreviewFileMessage message={message} />)
    try {
      await clickButton("Preview")
      await clickButton("Download")
      expect(savedNames).toEqual(["flow.png"])
    } finally {
      document.removeEventListener("click", recordDownload)
      await card.cleanup()
    }
  })

  test("renders data-testid=preview-file-card", () => {
    const html = renderToStaticMarkup(<PreviewFileMessage message={buildMessage()} />)
    expect(html).toContain('data-testid="preview-file-card"')
  })
})
