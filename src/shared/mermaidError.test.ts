import { describe, expect, test } from "vite-plus/test"
import { parseMermaidError } from "#shared/mermaidError.ts"

const UNEXPECTED_CHARACTER = [
  "Error at line 12, column 35: Unexpected character `]`.",
  "12 |   A --> B[/opt/app/current symlink]",
  "   |                                   ^",
  "Expected: label text, `\\]`",
].join("\n")

const UNCLOSED_WITH_NOTE = [
  "Error at line 2, column 7: Unclosed edge label: the ` -.` has no closing arrow such as `-->`.",
  "2 |   A[a] -.x B[b]",
  "  |       ^^^",
  "Note at line 9, column 16: The text ends here.",
  "9 |   C --> D",
  "  |          ^",
  "(2 more errors)",
].join("\n")

describe("parseMermaidError", () => {
  test("splits a mermaid error into line, summary and an aligned caret excerpt", () => {
    expect(parseMermaidError(UNEXPECTED_CHARACTER)).toEqual({
      line: 12,
      summary: "Unexpected character `]`. Expected: label text, `\\]`",
      excerpt:
        "12 |   A --> B[/opt/app/current symlink]\n   |                                   ^",
    })
  })

  test("reports the primary error only, not the notes and error count that follow it", () => {
    expect(parseMermaidError(UNCLOSED_WITH_NOTE)).toEqual({
      line: 2,
      summary: "Unclosed edge label: the ` -.` has no closing arrow such as `-->`.",
      excerpt: "2 |   A[a] -.x B[b]\n  |       ^^^",
    })
  })

  test("falls back to a collapsed message when no line is reported", () => {
    const detail = parseMermaidError(
      "No diagram type detected matching given configuration for text:\n  graph??"
    )
    expect(detail.line).toBeNull()
    expect(detail.excerpt).toBeNull()
    expect(detail.summary).toBe(
      "No diagram type detected matching given configuration for text: graph??"
    )
  })

  test("reports an unknown error for an empty message", () => {
    expect(parseMermaidError("   ")).toEqual({
      line: null,
      summary: "Unknown error",
      excerpt: null,
    })
  })
})
