import { stripVTControlCharacters } from "node:util"
import { boundLiveSubject, boundLiveText, type LiveBlock } from "#shared/live-block.ts"

const OUTPUT_TAIL_LIMIT = 4096
const LINE_BREAK = /\r\n|\r|\n/

type LiveBlockSink = (block: LiveBlock | null) => void

function lastVisibleLine(output: string): string | undefined {
  const lines = stripVTControlCharacters(output).split(LINE_BREAK)
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const subject = boundLiveSubject(lines[index] ?? "")
    if (subject.length > 0) return subject
  }
  return undefined
}

export class CodexLiveBlocks {
  private readonly toolNames = new Map<string, string>()
  private readonly outputTails = new Map<string, string>()
  private readonly texts = new Map<string, string>()
  private readonly thoughts = new Map<string, { summaryIndex: number; text: string }>()
  private shownTool: { itemId: string; subject: string } | null = null

  constructor(private readonly publish: LiveBlockSink) {}

  track(itemId: string, toolName: string): void {
    this.toolNames.set(itemId, toolName)
  }

  text(itemId: string, delta: string): void {
    const text = boundLiveText((this.texts.get(itemId) ?? "") + delta)
    this.texts.set(itemId, text)
    this.shownTool = null
    this.publish({ kind: "text", text })
  }

  thinking(itemId: string, summaryIndex: number, delta: string): void {
    const thought = this.thoughts.get(itemId)
    const separator = thought && thought.summaryIndex !== summaryIndex ? "\n\n" : ""
    const text = boundLiveText((thought?.text ?? "") + separator + delta)
    this.thoughts.set(itemId, { summaryIndex, text })
    this.shownTool = null
    this.publish({ kind: "thinking", text })
  }

  output(itemId: string, delta: string): void {
    if (!this.toolNames.has(itemId)) return
    const tail = ((this.outputTails.get(itemId) ?? "") + delta).slice(-OUTPUT_TAIL_LIMIT)
    this.outputTails.set(itemId, tail)
    this.showTool(itemId, lastVisibleLine(tail))
  }

  progress(itemId: string, message: string): void {
    this.showTool(itemId, boundLiveSubject(message))
  }

  complete(itemId: string): void {
    this.toolNames.delete(itemId)
    this.outputTails.delete(itemId)
    this.texts.delete(itemId)
    this.thoughts.delete(itemId)
    if (this.shownTool?.itemId !== itemId) return
    this.shownTool = null
    this.publish(null)
  }

  private showTool(itemId: string, subject: string | undefined): void {
    const toolName = this.toolNames.get(itemId)
    if (toolName === undefined || !subject) return
    if (this.shownTool?.itemId === itemId && this.shownTool.subject === subject) return
    this.shownTool = { itemId, subject }
    this.publish({ kind: "tool_use", toolName, inputChars: 0, subject })
  }
}
