import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { ReadingPositionStore, viewerKeyOf, type ReadingRow } from "../../stores/readingPositionStore"
import type { TimerPort } from "../../ports/timerPort"
import type { ResolvedTranscriptRow } from "../KannaTranscript"
import { restingBoxOf, SCROLL_QUANTUM_PX, USER_SCROLL_INPUTS, type TranscriptListHandle } from "./transcriptListHandle"
import { whenSteady } from "./whenSteady"

function rowsInView(node: HTMLElement): ReadingRow[] {
  const view = node.getBoundingClientRect()
  const rows = [...node.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].flatMap((row) => {
    const box = restingBoxOf(row)
    return box.bottom > view.top && box.top < view.bottom ? [{ rowId: row.dataset.transcriptRowId ?? "", offset: box.top - view.top }] : []
  }).sort((a, b) => a.offset - b.offset)
  return [...rows.filter((row) => row.offset >= 0), ...rows.filter((row) => row.offset < 0)]
}

export function useTranscriptReadingPosition(
  activeChatId: string | null,
  paneId: string | null,
  rows: readonly ResolvedTranscriptRow[],
  listRef: RefObject<TranscriptListHandle | null>,
  timer: TimerPort,
) {
  const positions = ReadingPositionStore.useScopedStoreApi()
  const viewerKey = activeChatId === null ? null : viewerKeyOf({ chatId: activeChatId, paneId })
  const awaitingRowRef = useRef(true)
  const saved = useCallback(() => (viewerKey === null ? undefined : positions.getState().byViewer.get(viewerKey)), [positions, viewerKey])

  useLayoutEffect(() => {
    const rowIds = new Set(rows.map((row) => row.id))
    if (rows.length === 0) awaitingRowRef.current = true
    if (rows.length === 0 || !awaitingRowRef.current) return
    const known = saved()
    const target = known?.find((row) => rowIds.has(row.rowId))
    awaitingRowRef.current = known !== undefined && target === undefined
    if (target) listRef.current?.placeRow(target)
  }, [listRef, rows, saved])

  useEffect(() => {
    const node = listRef.current?.getScrollableNode()
    if (!node) return
    const readerMoved = () => { awaitingRowRef.current = false }
    for (const type of USER_SCROLL_INPUTS) node.addEventListener(type, readerMoved, { passive: true })
    return () => { for (const type of USER_SCROLL_INPUTS) node.removeEventListener(type, readerMoved) }
  }, [listRef])

  const remember = useCallback(() => {
    const list = listRef.current
    const node = list?.getScrollableNode()
    if (viewerKey === null || !node || awaitingRowRef.current || list?.getState().isPlacing) return
    const inView = rowsInView(node)
    if (inView.length === 0) return
    if (list?.getState().isFollowingEnd) {
      positions.getState().forget(viewerKey)
      return
    }
    const anchor = saved()?.find((row) => inView.some(({ rowId }) => rowId === row.rowId))
    const isInPlace = inView.some((row) => row.rowId === anchor?.rowId && Math.abs(row.offset - anchor.offset) < SCROLL_QUANTUM_PX)
    if (!isInPlace) positions.getState().remember(viewerKey, inView)
  }, [listRef, positions, saved, viewerKey])

  const observeReading = useCallback((node: HTMLElement) => {
    let stop = () => {}
    const rememberOnceSteady = () => {
      stop()
      stop = whenSteady(timer, () => `${node.scrollTop} ${node.scrollHeight} ${node.clientWidth} ${node.clientHeight}`, remember)
    }
    const observer = new ResizeObserver(rememberOnceSteady)
    observer.observe(node)
    node.addEventListener("scroll", rememberOnceSteady, { passive: true })
    return () => {
      stop()
      observer.disconnect()
      node.removeEventListener("scroll", rememberOnceSteady)
    }
  }, [remember, timer])

  return { observeReading, isRemembered: useCallback(() => saved() !== undefined, [saved]) }
}
