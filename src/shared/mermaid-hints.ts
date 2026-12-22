
import type { MermaidErrorDetail } from "#shared/mermaidError.ts"

function opensUnclosedShape(line: string): boolean {
  return /\[[/\\]/.test(line) && !/[/\\]\]/.test(line)
}

function labelBody(line: string): string | null {
  const match = /\[([/\\][^\]]*)\]/.exec(line)
  return match?.[1] ?? null
}

function unclosedShapeHint(line: string): string | null {
  const body = labelBody(line)
  if (body === null) return null
  const node = /(\w+)\[/.exec(line)?.[1] ?? "A"
  return (
    "mermaid reads `[/` as the opener of a parallelogram, which must close `/]` or `\\]` — a bare `]` " +
    `ends the diagram there. That label looks like a path, so quote it: \`${node}["${body}"]\`.`
  )
}

const STRAY_CLOSER = "Unexpected character `]`"

export function hintForMermaidError(source: string, detail: MermaidErrorDetail): string | null {
  if (detail.summary.includes("No diagram type detected")) {
    return "The first line must name a diagram type — `flowchart TD`, `sequenceDiagram`, `erDiagram`, and so on."
  }

  if (detail.line === null) return null
  const line = source.split("\n")[detail.line - 1]
  if (line === undefined) return null

  if (detail.summary.includes(STRAY_CLOSER) && opensUnclosedShape(line)) {
    return unclosedShapeHint(line)
  }

  return null
}
