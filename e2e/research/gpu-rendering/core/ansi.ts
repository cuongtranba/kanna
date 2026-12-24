import type { LogLine, LogSpan } from "#e2e/research/gpu-rendering/core/workload.ts"

const DEFAULT_COLOR = 7
const ESCAPE = String.fromCharCode(27)
const LINK_END = ESCAPE + "\\"
const CODES = new RegExp(`${ESCAPE}\\[(\\d*)m|${ESCAPE}\\]8;;([^${ESCAPE}]*)${ESCAPE}\\\\|\\n`, "g")

function sgrOf(color: number): string {
  return `${ESCAPE}[${color < 8 ? 30 + color : 82 + color}m`
}

function colorOf(code: number): number {
  if (code >= 30 && code <= 37) return code - 30
  if (code >= 90 && code <= 97) return code - 82
  return DEFAULT_COLOR
}

function spanToAnsi({ text, color, href }: LogSpan): string {
  const body = sgrOf(color) + text
  return href === undefined ? body : `${ESCAPE}]8;;${href}${LINK_END}${body}${ESCAPE}]8;;${LINK_END}`
}

export function toAnsi(lines: readonly LogLine[]): string {
  return lines.map((line) => line.map(spanToAnsi).join("") + `${ESCAPE}[0m`).join("\n")
}

export function parseAnsi(source: string): LogLine[] {
  const lines: LogSpan[][] = [[]]
  let color = DEFAULT_COLOR
  let href = ""
  let from = 0
  const take = (end: number) => {
    if (end > from) lines[lines.length - 1]?.push({ text: source.slice(from, end), color, ...(href === "" ? {} : { href }) })
  }
  for (const code of source.matchAll(CODES)) {
    take(code.index)
    from = code.index + code[0].length
    if (code[0] === "\n") lines.push([])
    else if (code[2] !== undefined) href = code[2]
    else color = colorOf(Number(code[1]))
  }
  take(source.length)
  return lines
}
