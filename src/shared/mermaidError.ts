export interface MermaidErrorDetail {
  line: number | null
  summary: string
  excerpt: string | null
}

const HEADER_RE = /^Error at line (\d+), column \d+: (.+)$/

const EXPECTED_PREFIX = "Expected: "

function collapse(lines: readonly string[]): string {
  return lines
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join(" ")
}

export function parseMermaidError(raw: string): MermaidErrorDetail {
  const text = raw.trim()
  if (text.length === 0) {
    return { line: null, summary: "Unknown error", excerpt: null }
  }

  const [first = "", sourceLine, caretLine, afterFrame = ""] = text.split("\n")
  const header = HEADER_RE.exec(first)
  if (header === null) {
    return { line: null, summary: collapse(text.split("\n")), excerpt: null }
  }

  const expected = afterFrame.startsWith(EXPECTED_PREFIX) ? afterFrame : ""
  return {
    line: Number(header[1]),
    summary: collapse([header[2] ?? "", expected]),
    excerpt:
      sourceLine === undefined || caretLine === undefined ? null : `${sourceLine}\n${caretLine}`,
  }
}
