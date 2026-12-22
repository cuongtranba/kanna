import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import type { TranscriptListHandle } from "./transcriptListHandle"
import type { ResolvedTranscriptRow } from "../KannaTranscript"
import type { DomPort } from "../../ports/domPort"
import type { TimerPort } from "../../ports/timerPort"
import { useTranscriptSelectionStore, type SavedTranscriptSelection } from "../../stores/transcriptSelectionStore"

const ROW_ATTRIBUTE = "data-transcript-row-id"
const RESTORE_POLL_MS = 50
const RESTORE_GIVE_UP_POLLS = 40

function scrollNodeOf(listRef: RefObject<TranscriptListHandle | null>): HTMLElement | null {
  const node = listRef.current?.getScrollableNode?.()
  return node instanceof HTMLElement ? node : null
}

function rowElementOf(node: Node | null): HTMLElement | null {
  const element = node instanceof Element ? node : node?.parentElement ?? null
  const row = element?.closest(`[${ROW_ATTRIBUTE}]`) ?? null
  return row instanceof HTMLElement ? row : null
}

function findRow(scrollNode: HTMLElement, rowId: string): HTMLElement | null {
  const match = [...scrollNode.querySelectorAll(`[${ROW_ATTRIBUTE}]`)].find((node) => node.getAttribute(ROW_ATTRIBUTE) === rowId)
  return match instanceof HTMLElement ? match : null
}

function offsetWithin(row: HTMLElement, node: Node, offset: number): number {
  const range = row.ownerDocument.createRange()
  range.setStart(row, 0)
  range.setEnd(node, offset)
  return range.toString().length
}

function pointAt(row: HTMLElement, characterOffset: number): { node: Node; offset: number } | null {
  const walker = row.ownerDocument.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  let remaining = characterOffset
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0
    if (remaining <= length) return { node, offset: remaining }
    remaining -= length
  }
  return null
}

function describeSelection(selection: Selection, isCurrentRow: (rowId: string) => boolean): SavedTranscriptSelection | "collapsed" | null {
  if (selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const startRow = rowElementOf(range.startContainer)
  const endRow = rowElementOf(range.endContainer)
  const startRowId = startRow?.getAttribute(ROW_ATTRIBUTE) ?? null
  const endRowId = endRow?.getAttribute(ROW_ATTRIBUTE) ?? null
  if (startRow === null || endRow === null || startRowId === null || endRowId === null) return null
  if (!isCurrentRow(startRowId) || !isCurrentRow(endRowId)) return null
  if (range.collapsed) return "collapsed"
  return {
    startRowId,
    startOffset: offsetWithin(startRow, range.startContainer, range.startOffset),
    endRowId,
    endOffset: offsetWithin(endRow, range.endContainer, range.endOffset),
    text: range.toString(),
  }
}

function restore(scrollNode: HTMLElement, selection: Selection, saved: SavedTranscriptSelection): boolean {
  const startRow = findRow(scrollNode, saved.startRowId)
  const endRow = findRow(scrollNode, saved.endRowId)
  if (startRow === null || endRow === null) return false
  const start = pointAt(startRow, saved.startOffset)
  const end = pointAt(endRow, saved.endOffset)
  if (start === null || end === null) return true
  const range = scrollNode.ownerDocument.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  if (range.toString() !== saved.text) return true
  selection.removeAllRanges()
  selection.addRange(range)
  return true
}

function isEditable(element: Element | null): boolean {
  return element instanceof HTMLElement && (element.isContentEditable || element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)
}

export function useTranscriptSelectionMemory(
  activeChatId: string | null,
  rows: readonly ResolvedTranscriptRow[],
  listRef: RefObject<TranscriptListHandle | null>,
  dom: DomPort,
  timer: TimerPort,
) {
  const remember = useTranscriptSelectionStore((store) => store.remember)
  const forget = useTranscriptSelectionStore((store) => store.forget)
  const rowIdsRef = useRef<ReadonlySet<string>>(new Set())
  const chatIdRef = useRef(activeChatId)

  useEffect(() => {
    rowIdsRef.current = new Set(rows.map((row) => row.id))
    chatIdRef.current = activeChatId
  }, [activeChatId, rows])

  useEffect(() => dom.addDocumentListener("selectionchange", () => {
    const chatId = chatIdRef.current
    const selection = dom.getSelection()
    const scrollNode = scrollNodeOf(listRef)
    if (chatId === null || selection === null || scrollNode === null) return
    const described = describeSelection(selection, (rowId) => rowIdsRef.current.has(rowId) && findRow(scrollNode, rowId) !== null)
    if (described === "collapsed") forget(chatId)
    else if (described !== null) remember(chatId, described)
  }), [dom, forget, listRef, remember])

  useLayoutEffect(() => () => {
    const selection = dom.getSelection()
    if (chatIdRef.current === null || selection === null || !scrollNodeOf(listRef)?.contains(selection.anchorNode)) return
    const described = describeSelection(selection, (rowId) => rowIdsRef.current.has(rowId))
    if (described !== null && described !== "collapsed") remember(chatIdRef.current, { ...described, wasLiveAtUnmount: true })
  }, [dom, listRef, remember])

  useEffect(() => {
    if (activeChatId === null) return
    const saved = useTranscriptSelectionStore.getState().byChatId[activeChatId]
    if (saved === undefined) return
    const wasLive = saved.wasLiveAtUnmount === true
    if (wasLive) remember(activeChatId, { ...saved, wasLiveAtUnmount: false })
    let timeoutId: number | null = null
    const attempt = (count: number) => {
      timeoutId = null
      const scrollNode = scrollNodeOf(listRef)
      const selection = dom.getSelection()
      const active = dom.getActiveElement()
      if (scrollNode === null || selection === null || (isEditable(active) && !wasLive)) return
      if (wasLive && active instanceof HTMLElement) active.blur()
      if (restore(scrollNode, selection, saved) || count >= RESTORE_GIVE_UP_POLLS) return
      timeoutId = timer.setTimeout(() => attempt(count + 1), RESTORE_POLL_MS)
    }
    attempt(0)
    return () => {
      if (timeoutId !== null) timer.clearTimeout(timeoutId)
    }
  }, [activeChatId, dom, listRef, remember, timer])
}
