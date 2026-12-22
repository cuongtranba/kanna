import { describe, expect, test } from "vite-plus/test"
import { hintForMermaidError } from "#shared/mermaid-hints.ts"
import { parseMermaidError } from "#shared/mermaidError.ts"

const hint = (source: string, raw: string) => hintForMermaidError(source, parseMermaidError(raw))

describe("hintForMermaidError", () => {
  test("names the parallelogram trap when a `[/` label never closes", () => {
    const source = ["flowchart TD", "  A --> B[/opt/app/current symlink]"].join("\n")
    const advice = hint(source, "Error at line 2, column 35: Unexpected character `]`.")

    expect(advice).toContain("[/")
    expect(advice).toContain("parallelogram")
    expect(advice).toContain('B["/opt/app/current symlink"]')
  })

  test("says nothing about parallelograms when the `[/` label does close", () => {
    const source = ["flowchart TD", "  A --> B[/opt/app/releases/]"].join("\n")

    expect(hint(source, "Error at line 2, column 9: Unexpected character `]`.")).toBeNull()
  })

  test("tells the model to name a diagram type when none was detected", () => {
    const advice = hint("a --> b", "No diagram type detected matching given configuration for text: a --> b")

    expect(advice).toContain("first line")
    expect(advice).toContain("flowchart TD")
  })

  test("offers nothing rather than a guess for an unfamiliar error", () => {
    expect(hint("flowchart TD\n  A --> B", "Error at line 2, column 8: Expected a node id, got the end of the text.")).toBeNull()
  })

  test("offers nothing when the error names no line to look at", () => {
    expect(hint("flowchart TD\n  A --> B[/x]", "something went wrong")).toBeNull()
  })

  test("offers nothing when the reported line is past the end of the source", () => {
    expect(hint("flowchart TD", "Error at line 9, column 1: Unexpected character `]`.")).toBeNull()
  })
})
