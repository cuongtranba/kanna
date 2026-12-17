import { describe, expect, test } from "vite-plus/test"
import type { ChatAttachment } from "#shared/types.ts"
import {
  JSON_PREVIEW_LIMIT_BYTES,
  classifyAttachmentIcon,
  classifyAttachmentPreview,
  friendlyMimeLabel,
  parseDelimitedPreview,
  prettifyJson,
} from "#client/components/messages/attachmentPreview.ts"

function makeAttachment(overrides: Partial<ChatAttachment>): ChatAttachment {
  return {
    id: "attachment-1",
    kind: "file",
    displayName: "file.txt",
    absolutePath: "/tmp/project/.kanna/uploads/file.txt",
    relativePath: "./.kanna/uploads/file.txt",
    contentUrl: "/api/projects/project-1/uploads/file.txt/content",
    mimeType: "text/plain",
    size: 128,
    ...overrides,
  }
}

describe("classifyAttachmentPreview", () => {
  test("routes oversized json directly to a new tab", () => {
    const target = classifyAttachmentPreview(makeAttachment({
      displayName: "data.json",
      mimeType: "application/json",
      size: JSON_PREVIEW_LIMIT_BYTES + 1,
    }))

    expect(target.kind).toBe("external")
    expect(target.openInNewTab).toBe(true)
  })

  test("keeps markdown files in the modal preview flow", () => {
    const target = classifyAttachmentPreview(makeAttachment({
      displayName: "README.md",
      mimeType: "application/octet-stream",
    }))

    expect(target.kind).toBe("markdown")
    expect(target.openInNewTab).toBe(false)
  })

  test("treats code extensions as text previews", () => {
    const target = classifyAttachmentPreview(makeAttachment({
      displayName: "app.tsx",
      mimeType: "application/octet-stream",
    }))

    expect(target.kind).toBe("text")
    expect(target.openInNewTab).toBe(false)
  })

  test("routes audio mime to in-sheet audio preview", () => {
    const target = classifyAttachmentPreview(makeAttachment({
      displayName: "clip.mp3",
      mimeType: "audio/mpeg",
    }))

    expect(target.kind).toBe("audio")
    expect(target.openInNewTab).toBe(false)
  })

  test("routes audio by extension when mime is generic", () => {
    const target = classifyAttachmentPreview(makeAttachment({
      displayName: "voice.wav",
      mimeType: "application/octet-stream",
    }))

    expect(target.kind).toBe("audio")
    expect(target.openInNewTab).toBe(false)
  })

  test("routes video mime to in-sheet video preview", () => {
    const target = classifyAttachmentPreview(makeAttachment({
      displayName: "clip.mp4",
      mimeType: "video/mp4",
    }))

    expect(target.kind).toBe("video")
    expect(target.openInNewTab).toBe(false)
  })

  test("routes video by extension when mime is generic", () => {
    const target = classifyAttachmentPreview(makeAttachment({
      displayName: "clip.webm",
      mimeType: "application/octet-stream",
    }))

    expect(target.kind).toBe("video")
    expect(target.openInNewTab).toBe(false)
  })
})

describe("parseDelimitedPreview", () => {
  test("parses quoted csv cells correctly", () => {
    const result = parseDelimitedPreview("name,notes\njake,\"a,b,c\"", ",")

    expect(result.rows).toEqual([
      ["name", "notes"],
      ["jake", "a,b,c"],
    ])
  })
})

describe("prettifyJson", () => {
  test("formats valid json", () => {
    expect(prettifyJson("{\"a\":1}")).toContain("\n  \"a\": 1\n")
  })
})

describe("friendlyMimeLabel", () => {
  test("returns ZIP archive for zip mime", () => {
    expect(friendlyMimeLabel("archive", "application/zip")).toBe("ZIP archive")
  })

  test("returns capitalized subtype for images", () => {
    expect(friendlyMimeLabel("image", "image/png")).toBe("PNG image")
    expect(friendlyMimeLabel("image", "image/jpeg")).toBe("JPEG image")
  })

  test("falls back to kind label when mime missing", () => {
    expect(friendlyMimeLabel("pdf")).toBe("PDF")
    expect(friendlyMimeLabel("file")).toBe("File")
  })

  test("strips charset parameters from image subtype", () => {
    expect(friendlyMimeLabel("image", "image/svg+xml; charset=utf-8")).toContain("image")
  })
})

describe("classifyAttachmentIcon", () => {
  test("uses specific icons for markdown, json, table, code, and archives", () => {
    expect(classifyAttachmentIcon(makeAttachment({ displayName: "paper.pdf", mimeType: "application/pdf" }))).toBe("pdf")
    expect(classifyAttachmentIcon(makeAttachment({ displayName: "README.md", mimeType: "text/markdown" }))).toBe("markdown")
    expect(classifyAttachmentIcon(makeAttachment({ displayName: "data.json", mimeType: "application/json" }))).toBe("json")
    expect(classifyAttachmentIcon(makeAttachment({ displayName: "people.csv", mimeType: "text/csv" }))).toBe("table")
    expect(classifyAttachmentIcon(makeAttachment({ displayName: "app.tsx", mimeType: "application/octet-stream" }))).toBe("code")
    expect(classifyAttachmentIcon(makeAttachment({ displayName: "bundle.zip", mimeType: "application/zip" }))).toBe("archive")
  })

  test("returns mermaid for .mmd extension", () => {
    expect(classifyAttachmentIcon(makeAttachment({ displayName: "flow.mmd", mimeType: "text/vnd.mermaid" }))).toBe("mermaid")
  })

  test("returns mermaid for .mermaid extension", () => {
    expect(classifyAttachmentIcon(makeAttachment({ displayName: "arch.mermaid", mimeType: "text/vnd.mermaid" }))).toBe("mermaid")
  })

  test("returns mermaid for text/vnd.mermaid mime with unknown extension", () => {
    expect(classifyAttachmentIcon(makeAttachment({ displayName: "diagram", mimeType: "text/vnd.mermaid" }))).toBe("mermaid")
  })

  test("returns markdown for text/markdown mime when displayName is a label without extension", () => {
    expect(classifyAttachmentIcon(makeAttachment({
      displayName: "Plan — Pipeline Home implementation",
      mimeType: "text/markdown; charset=utf-8",
    }))).toBe("markdown")
  })

  test("returns markdown via relativePath extension when displayName is a label", () => {
    expect(classifyAttachmentIcon(makeAttachment({
      displayName: "Implementation plan",
      mimeType: "application/octet-stream",
      relativePath: "docs/plan.md",
    }))).toBe("markdown")
  })

  test("returns mermaid via relativePath extension when displayName is a label", () => {
    expect(classifyAttachmentIcon(makeAttachment({
      displayName: "Architecture diagram",
      mimeType: "text/plain",
      relativePath: "docs/arch.mmd",
    }))).toBe("mermaid")
  })
})

describe("classifyAttachmentPreview — markdown detection", () => {
  test("routes text/markdown mime to markdown preview when displayName is a label", () => {
    const target = classifyAttachmentPreview(makeAttachment({
      displayName: "Plan — Pipeline Home implementation",
      mimeType: "text/markdown; charset=utf-8",
    }))
    expect(target.kind).toBe("markdown")
  })

  test("routes relativePath .md to markdown preview when displayName is a label", () => {
    const target = classifyAttachmentPreview(makeAttachment({
      displayName: "Implementation plan",
      mimeType: "application/octet-stream",
      relativePath: "docs/plan.md",
    }))
    expect(target.kind).toBe("markdown")
  })
})

describe("friendlyMimeLabel — mermaid", () => {
  test("returns Diagram for mermaid kind", () => {
    expect(friendlyMimeLabel("mermaid")).toBe("Diagram")
  })
})
