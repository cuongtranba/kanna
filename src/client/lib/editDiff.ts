export interface FileEdit {
  readonly oldString: string
  readonly newString: string
}

export type DiffLineType = "context" | "removed" | "added"

export interface DiffLine {
  readonly type: DiffLineType
  readonly text: string
}

export interface EditInFile {
  readonly before: readonly string[]
  readonly changed: readonly DiffLine[]
  readonly after: readonly string[]
}

function commonLengths(a: readonly string[], b: readonly string[]): number[][] {
  const table: number[][] = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0))
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      table[i][j] = a[i - 1] === b[j - 1] ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1])
    }
  }
  return table
}

export function diffLines(oldText: string, newText: string): DiffLine[] {
  const oldLines = oldText.split("\n")
  const newLines = newText.split("\n")
  const table = commonLengths(oldLines, newLines)
  const reversed: DiffLine[] = []
  let i = oldLines.length
  let j = newLines.length
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldLines[i - 1] === newLines[j - 1]) {
      reversed.push({ type: "context", text: oldLines[i - 1] })
      i--
      j--
    } else if (j > 0 && (i === 0 || table[i][j - 1] >= table[i - 1][j])) {
      reversed.push({ type: "added", text: newLines[j - 1] })
      j--
    } else {
      reversed.push({ type: "removed", text: oldLines[i - 1] })
      i--
    }
  }
  return reversed.reverse()
}

export function countEditLines(lines: readonly DiffLine[]): { added: number; removed: number } {
  return {
    added: lines.filter((line) => line.type === "added").length,
    removed: lines.filter((line) => line.type === "removed").length,
  }
}

function linesOf(text: string): string[] {
  const lines = text.split("\n")
  if (lines.at(-1) === "") lines.pop()
  return lines
}

export function locateEditInFile(content: string, edit: FileEdit): EditInFile | null {
  if (edit.newString === "") return null
  const start = content.indexOf(edit.newString)
  if (start === -1) return null
  const end = start + edit.newString.length
  const lineStart = content.lastIndexOf("\n", start - 1) + 1
  const nextBreak = content.indexOf("\n", end)
  const lineEnd = nextBreak === -1 ? content.length : nextBreak
  const lead = content.slice(lineStart, start)
  const trail = content.slice(end, lineEnd)
  return {
    before: lineStart === 0 ? [] : content.slice(0, lineStart - 1).split("\n"),
    changed: diffLines(`${lead}${edit.oldString}${trail}`, `${lead}${edit.newString}${trail}`),
    after: lineEnd === content.length ? [] : linesOf(content.slice(lineEnd + 1)),
  }
}
