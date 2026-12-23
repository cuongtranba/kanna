import { useMemo } from "react"
import { cn } from "#client/lib/utils.ts"

const CODE_SURFACE_CLASS = "my-1.5 overflow-hidden rounded-[12px] bg-code-bg"

const CODE_SCROLL_CLASS = "max-h-64 overflow-auto py-2.5 md:max-h-[50vh]"

const CODE_TABLE_CLASS = "w-full border-collapse font-mono text-13 leading-[1.6]"

const DIFF_LINE_LOOK: Record<DiffLine["type"], { row: string; text: string; gutter: string; mark: string }> = {
  removed: { row: "bg-diff-del-bg", text: "text-diff-del", gutter: "text-diff-del", mark: "−" },
  added: { row: "bg-diff-add-bg", text: "text-diff-add", gutter: "text-diff-add", mark: "+" },
  context: { row: "", text: "text-foreground", gutter: "text-muted-foreground", mark: " " },
}

interface FileContentViewProps {
  content: string
  isDiff?: boolean
  oldString?: string
  newString?: string
}

interface ParsedLine {
  lineNumber: number | null
  content: string
}

interface DiffLine {
  type: "context" | "removed" | "added"
  content: string
}

function parseContent(content: string): ParsedLine[] {
  const lines = content.split("\n")
  const lineNumberPattern = /^\s*(\d+)→(.*)$/

  return lines.map((line) => {
    const match = line.match(lineNumberPattern)
    if (match) {
      return {
        lineNumber: parseInt(match[1], 10),
        content: match[2],
      }
    }
    return {
      lineNumber: null,
      content: line,
    }
  })
}

function stripXmlTags(text: string): string {
  return text.replace(/<[^>]+>/g, "")
}

function computeUnifiedDiff(oldStr: string, newStr: string): DiffLine[] {
  const oldLines = oldStr.split("\n")
  const newLines = newStr.split("\n")

  const lcs = buildLCS(oldLines, newLines)
  const rawDiff = buildRawDiff(oldLines, newLines, lcs)

  return buildDiffLines(rawDiff)
}

type RawLine = { type: "context" | "removed" | "added"; text: string; oldIdx: number; newIdx: number }

function buildLCS(a: string[], b: string[]): number[][] {
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0))
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1])
    }
  }
  return dp
}

function buildRawDiff(oldLines: string[], newLines: string[], dp: number[][]): RawLine[] {
  const result: RawLine[] = []
  let i = oldLines.length
  let j = newLines.length

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldLines[i - 1] === newLines[j - 1]) {
      result.push({ type: "context", text: oldLines[i - 1], oldIdx: i, newIdx: j })
      i--
      j--
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      result.push({ type: "added", text: newLines[j - 1], oldIdx: i, newIdx: j })
      j--
    } else {
      result.push({ type: "removed", text: oldLines[i - 1], oldIdx: i, newIdx: j })
      i--
    }
  }

  return result.reverse()
}

function buildDiffLines(rawDiff: RawLine[]): DiffLine[] {
  return rawDiff.map((d) => {
    let prefix: string
    if (d.type === "removed") {
      prefix = "-"
    } else if (d.type === "added") {
      prefix = "+"
    } else {
      prefix = " "
    }
    return { type: d.type, content: `${prefix}${d.text}` }
  })
}

export function FileContentView({ content, isDiff = false, oldString, newString }: FileContentViewProps) {
  const diffLines = useMemo(() => {
    if (isDiff && oldString !== undefined && newString !== undefined) {
      return computeUnifiedDiff(oldString, newString)
    }
    return []
  }, [isDiff, oldString, newString])

  const parsedLines = useMemo(() => {
    if (!isDiff) {
      return parseContent(content)
    }
    return []
  }, [content, isDiff])

  const hasLineNumbers = useMemo(() => {
    return parsedLines.some((line) => line.lineNumber !== null)
  }, [parsedLines])

  if (isDiff && diffLines.length > 0) {
    return (
      <div className={CODE_SURFACE_CLASS}>
        <div className={CODE_SCROLL_CLASS}>
          <table className={CODE_TABLE_CLASS}>
            <tbody>
              {diffLines.map((line, i) => {
                const look = DIFF_LINE_LOOK[line.type]
                return (
                  <tr key={i} className={look.row}>
                    <td className={cn("w-0 select-none whitespace-nowrap py-0 pl-[14px] pr-2", look.gutter)}>
                      {look.mark}
                    </td>
                    <td className={cn("select-all whitespace-pre py-0 pl-1 pr-[14px]", look.text)}>
                      {line.content.slice(1)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  return (
    <div className={CODE_SURFACE_CLASS}>
      <div className={CODE_SCROLL_CLASS}>
        <table className={CODE_TABLE_CLASS}>
          <tbody>
            {parsedLines.map((line, i) => (
              <tr key={i}>
                {hasLineNumbers && (
                  <td className="w-0 select-none whitespace-nowrap py-0 pl-[14px] pr-2 text-right tabular-nums text-muted-foreground">
                    {line.lineNumber !== null ? line.lineNumber : ""}
                  </td>
                )}
                <td className={cn("select-all whitespace-pre py-0 pr-[14px] text-foreground", hasLineNumbers ? "pl-1" : "pl-[14px]")}>
                  {stripXmlTags(line.content)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
