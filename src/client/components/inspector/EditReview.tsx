import { useEffect, useMemo, useRef } from "react"
import { diffLines, locateEditInFile, type DiffLine, type DiffLineType, type FileEdit } from "#client/lib/editDiff.ts"
import { cn } from "#client/lib/utils.ts"
import { PreviewBody } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import { useTextBodyContent } from "#client/components/messages/file-preview/bodies/textLoader.ts"
import { TextBodyFrame } from "#client/components/messages/file-preview/bodies/TextBodyFrame.tsx"
import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"
import { INSPECTOR_META } from "#client/components/inspector/inspectorStyle.ts"

const LINE_LOOK: Record<DiffLineType, { row: string; text: string; mark: string }> = {
  removed: { row: "bg-diff-del-bg", text: "text-diff-del", mark: "−" },
  added: { row: "bg-diff-add-bg", text: "text-diff-add", mark: "+" },
  context: { row: "", text: "text-foreground", mark: "" },
}

const CODE_SCROLL_CLASS = "overflow-x-auto py-2"
const CODE_CLASS = "min-w-max font-mono text-xs leading-[1.6]"

function UnchangedLines({ lines, firstNumber }: { lines: readonly string[]; firstNumber: number }) {
  const numbers = useMemo(() => lines.map((_, index) => firstNumber + index).join("\n"), [firstNumber, lines])
  const text = useMemo(() => lines.join("\n"), [lines])
  if (lines.length === 0) return null
  return (
    <div className="grid grid-cols-[6ch_max-content]">
      <pre aria-hidden className="select-none text-right tabular-nums text-muted-foreground">{numbers}</pre>
      <pre className="whitespace-pre pl-[3ch] pr-3 text-foreground">{text}</pre>
    </div>
  )
}

function ChangedLines({ lines, firstNumber }: { lines: readonly DiffLine[]; firstNumber: number | null }) {
  const anchor = useRef<HTMLDivElement>(null)
  const anchorIndex = Math.max(0, lines.findIndex((line) => line.type !== "context"))
  const numbers = useMemo(() => {
    let next = firstNumber
    return lines.map((line) => line.type === "removed" || next === null ? null : next++)
  }, [firstNumber, lines])

  useEffect(() => {
    const row = anchor.current
    if (row !== null && typeof row.scrollIntoView === "function") row.scrollIntoView({ block: "center" })
  }, [lines])

  return (
    <div data-edit-lines>
      {lines.map((line, index) => {
        const look = LINE_LOOK[line.type]
        return (
          <div key={index} ref={index === anchorIndex ? anchor : undefined} data-edit-line={line.type} className={cn("grid", firstNumber === null ? "grid-cols-[3ch_max-content]" : "grid-cols-[6ch_3ch_max-content]", look.row)}>
            {firstNumber === null ? null : <span className="select-none text-right tabular-nums text-muted-foreground">{numbers[index]}</span>}
            <span aria-hidden className={cn("select-none text-center", look.text)}>{look.mark}</span>
            <span className={cn("whitespace-pre pr-3", look.text)}>{line.text}</span>
          </div>
        )
      })}
    </div>
  )
}

export function EditAlone({ edit }: { edit: FileEdit }) {
  const lines = useMemo(() => diffLines(edit.oldString, edit.newString), [edit])
  return (
    <div className={CODE_SCROLL_CLASS}>
      <div className={CODE_CLASS}>
        <ChangedLines lines={lines} firstNumber={null} />
      </div>
    </div>
  )
}

export function EditInFile({ source, edit }: { source: PreviewSource; edit: FileEdit }) {
  const state = useTextBodyContent(source)
  const content = state.status === "ready" ? state.content : null
  const located = useMemo(() => content === null ? null : locateEditInFile(content, edit), [content, edit])

  if (state.status !== "ready") return <TextBodyFrame state={state} shell={<pre className="sr-only" />}>{() => null}</TextBodyFrame>
  if (located === null) {
    return (
      <>
        <p role="status" className={cn("px-[23px] pt-[14px]", INSPECTOR_META)}>
          This edit is not in the file as it is now: the file changed afterwards, or the edit only removed text. Choose This edit to see what it changed.
        </p>
        <PreviewBody source={source} />
      </>
    )
  }
  return (
    <div className={CODE_SCROLL_CLASS}>
      <div className={CODE_CLASS}>
        <UnchangedLines lines={located.before} firstNumber={1} />
        <ChangedLines lines={located.changed} firstNumber={located.before.length + 1} />
        <UnchangedLines lines={located.after} firstNumber={located.before.length + 1 + located.changed.filter((line) => line.type !== "removed").length} />
      </div>
    </div>
  )
}
