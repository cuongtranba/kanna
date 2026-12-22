import { LegendList, type LegendListRef } from "@legendapp/list/react"
import { Virtualizer, type CustomContainerComponentProps, type VirtualizerHandle } from "virtua"
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from "react"
import { runDetached } from "../../lib/runDetached"
import type { TimerPort } from "../../ports/timerPort"
import { restingBoxOf, SCROLL_QUANTUM_PX, USER_SCROLL_INPUTS, type TranscriptListHandle, type TranscriptRowPlacement } from "./transcriptListHandle"
import { whenSteady } from "./whenSteady"

const END_THRESHOLD = 0.1
const START_THRESHOLD = 0.1
const END_EDGE_PX = 4

export interface TranscriptListProps<T> {
  timer: TimerPort
  listRef: RefObject<TranscriptListHandle | null>
  data: readonly T[]
  extraData: object
  keyExtractor: (item: T) => string
  getItemType: (item: T) => string
  isKeptMounted: (item: T) => boolean
  renderItem: (info: { item: T }) => ReactNode
  onScroll: () => void
  onStartReached: () => void
  className: string
  style: CSSProperties
  contentContainerStyle: CSSProperties
  header: ReactElement
  footer: ReactElement
}

export function TranscriptList<T>(props: TranscriptListProps<T>) {
  if (import.meta.env.VITE_KANNA_TRANSCRIPT_LIST === "virtua") return <VirtuaTranscriptList {...props} />
  return <LegendTranscriptList {...props} />
}

function useLatestIndexOf<T>(data: readonly T[], keyExtractor: (item: T) => string): (rowId: string) => number {
  const latestRef = useRef({ data, keyExtractor })
  useLayoutEffect(() => {
    latestRef.current = { data, keyExtractor }
  }, [data, keyExtractor])
  return useCallback((rowId) => latestRef.current.data.findIndex((item) => latestRef.current.keyExtractor(item) === rowId), [])
}

function usePlaceLegendRow(timer: TimerPort, legendRef: RefObject<LegendListRef | null>, indexOf: (rowId: string) => number) {
  const [placement, setPlacement] = useState<TranscriptRowPlacement & { index: number } | null>(null)
  const isPlacingRef = useRef(false)
  const letGoRef = useRef(() => {})
  useLayoutEffect(() => {
    const node = legendRef.current?.getScrollableNode()
    if (!placement || !(node instanceof HTMLElement)) return
    const content = node.firstElementChild
    let residual = 0
    let settledHeight = 0
    let stop = () => {}
    const scrollToRow = () => {
      const scrolling = legendRef.current?.scrollToIndex({ index: indexOf(placement.rowId), animated: false, viewPosition: 0, viewOffset: placement.offset })
      if (scrolling) runDetached("transcript.placeRow", scrolling)
    }
    const missedBy = () => {
      const row = node.querySelector(`[data-transcript-row-id="${CSS.escape(placement.rowId)}"]`)
      return row ? restingBoxOf(row).top + residual - node.getBoundingClientRect().top - placement.offset : null
    }
    const showResidual = (next: number) => {
      residual = next
      if (content instanceof HTMLElement) content.style.transform = next === 0 ? "" : `translateY(${-next}px)`
    }
    const letGo = () => {
      stop()
      observer.disconnect()
      isPlacingRef.current = false
    }
    const holdSubPixel = () => {
      if (isPlacingRef.current) return
      const missed = missedBy()
      if (missed !== null && Math.abs(missed) < SCROLL_QUANTUM_PX) {
        showResidual(missed)
        settledHeight = node.scrollHeight
        return
      }
      showResidual(0)
      if (node.scrollHeight !== settledHeight) {
        settle()
        return
      }
      letGo()
      node.removeEventListener("scroll", holdSubPixel)
    }
    const settle = () => {
      stop()
      isPlacingRef.current = true
      stop = whenSteady(timer, () => {
        const missed = missedBy()
        if (missed !== null && Math.abs(missed) >= SCROLL_QUANTUM_PX) scrollToRow()
        return missed === null ? null : `${node.scrollTop} ${missed}`
      }, () => {
        scrollToRow()
        isPlacingRef.current = false
        holdSubPixel()
      })
    }
    const observer = new ResizeObserver(settle)
    observer.observe(node)
    node.addEventListener("scroll", holdSubPixel, { passive: true })
    for (const type of USER_SCROLL_INPUTS) node.addEventListener(type, letGo, { passive: true })
    letGoRef.current = letGo
    return () => {
      letGo()
      node.removeEventListener("scroll", holdSubPixel)
      for (const type of USER_SCROLL_INPUTS) node.removeEventListener(type, letGo)
    }
  }, [indexOf, legendRef, placement, timer])
  const placeRow = useCallback((row: TranscriptRowPlacement) => {
    isPlacingRef.current = true
    setPlacement({ ...row, index: indexOf(row.rowId) })
  }, [indexOf])
  return { placement, isPlacingRef, letGoRef, placeRow }
}

function LegendTranscriptList<T>({ timer, listRef, data, extraData, keyExtractor, getItemType, renderItem, onScroll, onStartReached, className, style, contentContainerStyle, header, footer }: TranscriptListProps<T>) {
  const legendRef = useRef<LegendListRef | null>(null)
  const { placement, isPlacingRef, letGoRef, placeRow } = usePlaceLegendRow(timer, legendRef, useLatestIndexOf(data, keyExtractor))
  useImperativeHandle(listRef, () => ({
    getState: () => {
      const state = legendRef.current?.getState()
      return { isFollowingEnd: state?.isFollowingEnd ?? false, isAtEnd: state?.isAtEnd ?? false, isPlacing: isPlacingRef.current }
    },
    scrollToEnd: (options) => {
      letGoRef.current()
      return legendRef.current?.scrollToEnd(options)
    },
    scrollToIndex: (options) => {
      letGoRef.current()
      return legendRef.current?.scrollToIndex(options)
    },
    placeRow,
    getScrollableNode: () => {
      const node = legendRef.current?.getScrollableNode()
      return node instanceof HTMLElement ? node : null
    },
  }), [isPlacingRef, letGoRef, placeRow])
  return (
    <LegendList<T>
      key={placement?.rowId}
      ref={legendRef}
      data-transcript-scroller
      data={data}
      extraData={extraData}
      keyExtractor={keyExtractor}
      getItemType={getItemType}
      renderItem={renderItem}
      estimatedItemSize={48}
      initialScrollAtEnd={placement === null}
      initialScrollIndex={placement ? { index: placement.index, viewPosition: 0, viewOffset: placement.offset } : undefined}
      maintainScrollAtEnd
      maintainScrollAtEndThreshold={END_THRESHOLD}
      maintainVisibleContentPosition
      onScroll={onScroll}
      onStartReached={onStartReached}
      onStartReachedThreshold={START_THRESHOLD}
      className={className}
      style={style}
      contentContainerStyle={contentContainerStyle}
      ListHeaderComponent={header}
      ListFooterComponent={footer}
    />
  )
}

function distanceFromEnd(node: HTMLElement): number {
  return node.scrollHeight - node.clientHeight - node.scrollTop
}

function pinToEnd(node: HTMLElement) {
  node.scrollTop = node.scrollHeight
}

function useFollowEnd(
  scrollRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  rowCount: number,
  onStartReached: () => void,
  placingRef: RefObject<TranscriptRowPlacement | null>,
) {
  const followingRef = useRef(true)
  const startFiredRef = useRef(false)
  const lastTopRef = useRef(0)
  const ownTopRef = useRef<number | null>(null)
  const onStartReachedRef = useRef(onStartReached)
  const hadRowsRef = useRef(false)
  useLayoutEffect(() => {
    onStartReachedRef.current = onStartReached
  })
  useEffect(() => {
    startFiredRef.current = false
  }, [rowCount])
  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    const handle = () => {
      const top = node.scrollTop
      const own = ownTopRef.current !== null && Math.abs(top - ownTopRef.current) < 1
      ownTopRef.current = null
      if (placingRef.current) followingRef.current = false
      else if (distanceFromEnd(node) <= node.clientHeight * END_THRESHOLD) followingRef.current = true
      else if (!own && top < lastTopRef.current - 1) followingRef.current = false
      lastTopRef.current = top
      if (!startFiredRef.current && top <= node.clientHeight * START_THRESHOLD && node.scrollHeight > node.clientHeight) {
        startFiredRef.current = true
        onStartReachedRef.current()
      }
    }
    node.addEventListener("scroll", handle, { passive: true })
    return () => node.removeEventListener("scroll", handle)
  }, [placingRef, scrollRef])
  useEffect(() => {
    const node = scrollRef.current
    const content = contentRef.current
    if (!node || !content) return
    const rowsAreMeasured = () => node.scrollHeight - content.getBoundingClientRect().height < SCROLL_QUANTUM_PX
    const observer = new ResizeObserver(() => {
      if (!followingRef.current) return
      pinToEnd(node)
      if (rowsAreMeasured()) node.dispatchEvent(new Event("scroll"))
      ownTopRef.current = node.scrollTop
      lastTopRef.current = node.scrollTop
    })
    observer.observe(content)
    observer.observe(node)
    const clampObserver = new MutationObserver(() => {
      if (followingRef.current && distanceFromEnd(node) < SCROLL_QUANTUM_PX) lastTopRef.current = node.scrollTop
    })
    clampObserver.observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] })
    return () => {
      observer.disconnect()
      clampObserver.disconnect()
    }
  }, [contentRef, scrollRef])
  useLayoutEffect(() => {
    const node = scrollRef.current
    if (hadRowsRef.current || rowCount === 0 || !node) return
    hadRowsRef.current = true
    followingRef.current = true
    pinToEnd(node)
  }, [rowCount, scrollRef])
  return followingRef
}

function useMeasuredHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    setHeight(node.getBoundingClientRect().height)
    const observer = new ResizeObserver(() => setHeight(node.getBoundingClientRect().height))
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref])
  return height
}

interface DataShape {
  firstKey: string | null
  length: number
  shift: boolean
}

function useShiftOnPrepend<T>(data: readonly T[], keyExtractor: (item: T) => string): boolean {
  const firstKey = data.length > 0 ? keyExtractor(data[0]) : null
  const [shape, setShape] = useState<DataShape>({ firstKey, length: data.length, shift: false })
  if (shape.firstKey === firstKey && shape.length === data.length) return shape.shift
  const previousFirst = shape.firstKey
  const shift = previousFirst !== null && firstKey !== previousFirst && data.length > shape.length && data.some((item) => keyExtractor(item) === previousFirst)
  setShape({ firstKey, length: data.length, shift })
  return shift
}

const USER_SCROLL_QUIET_MS = 200

interface HeldRow {
  key: string
  top: number
}

interface ReadingPoint {
  rows: readonly HeldRow[]
  cut: HeldRow | null
  selectionTop: number | null
  scrollTop: number
}

function mountedTops(rows: ReadonlySet<HTMLElement>, view: DOMRect): Map<string, number> {
  const tops = new Map<string, number>()
  for (const row of rows) {
    const key = row.dataset.listKey
    if (key !== undefined && row.isConnected) tops.set(key, row.getBoundingClientRect().top - view.top)
  }
  return tops
}

function selectionTopWithin(node: HTMLElement, view: DOMRect): number | null {
  const selection = node.ownerDocument.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  if (!node.contains(range.commonAncestorContainer)) return null
  const box = range.getBoundingClientRect()
  return box.bottom > view.top && box.top < view.bottom ? box.top - view.top : null
}

function readingRows(tops: ReadonlyMap<string, number>, view: DOMRect, shift: number, previous: readonly HeldRow[]): Pick<ReadingPoint, "rows" | "cut"> {
  const rows = [...tops].map(([key, top]) => ({ key, top: top - shift })).sort((a, b) => a.top - b.top)
  const inView = rows.filter((row) => row.top >= 0 && row.top < view.height)
  const byKey = new Map(inView.map((row) => [row.key, row]))
  const carried = previous.flatMap((row) => byKey.get(row.key) ?? [])
  const carriedKeys = new Set(carried.map((row) => row.key))
  return {
    rows: [...carried, ...inView.filter((row) => !carriedKeys.has(row.key))],
    cut: rows.filter((row) => row.top < 0).at(-1) ?? null,
  }
}

function movedSince(held: ReadingPoint, tops: ReadonlyMap<string, number>, selectionTop: number | null): number | null {
  if (held.selectionTop !== null && selectionTop !== null) return selectionTop - held.selectionTop
  for (const row of held.cut ? [...held.rows, held.cut] : held.rows) {
    const now = tops.get(row.key)
    if (now !== undefined) return now - row.top
  }
  return null
}

function atScrollBoundary(node: HTMLElement): boolean {
  return node.scrollTop <= 0 || node.scrollTop >= node.scrollHeight - node.clientHeight
}

function useKeepReadingPointInPlace(scrollRef: RefObject<HTMLElement | null>, contentRef: RefObject<HTMLElement | null>, followingRef: RefObject<boolean>, navigatedAtRef: RefObject<number>, placingRef: RefObject<TranscriptRowPlacement | null>, estimateTop: (rowId: string) => number, timer: TimerPort) {
  const rowsRef = useRef(new Set<HTMLElement>())
  useLayoutEffect(() => {
    const node = scrollRef.current
    const content = contentRef.current
    if (!node || !content) return
    const tracksScrollEnd = "onscrollend" in node
    let held: ReadingPoint = { rows: [], cut: null, selectionTop: null, scrollTop: node.scrollTop }
    let residual = 0
    let userInputAt = Number.NEGATIVE_INFINITY
    let userScrolling = false
    const showResidual = (next: number) => {
      if (next === residual) return
      residual = next
      content.style.transform = next === 0 ? "" : `translateY(${-next}px)`
    }
    const scrollExactlyBy = (delta: number) => {
      const before = node.scrollTop
      const kept = residual
      const intended = before + kept + delta
      node.scrollTop = intended
      const remainder = intended - node.scrollTop
      showResidual(Math.abs(remainder) < SCROLL_QUANTUM_PX && !atScrollBoundary(node) ? remainder : 0)
      return node.scrollTop - before + residual - kept
    }
    const dropResidual = () => {
      const kept = residual
      showResidual(0)
      return -kept
    }
    const isIntentionalScroll = () => {
      const now = performance.now()
      return now - navigatedAtRef.current < USER_SCROLL_QUIET_MS || (userScrolling && (tracksScrollEnd || now - userInputAt < USER_SCROLL_QUIET_MS))
    }
    const hold = (layoutChanged: boolean) => {
      const view = node.getBoundingClientRect()
      const tops = mountedTops(rowsRef.current, view)
      const placing = placingRef.current
      if (placing) {
        followingRef.current = false
        if (!tops.has(placing.rowId)) {
          node.scrollTop = estimateTop(placing.rowId) - placing.offset
          return
        }
        held = { rows: [{ key: placing.rowId, top: placing.offset }], cut: null, selectionTop: null, scrollTop: node.scrollTop }
      }
      const selectionTop = selectionTopWithin(node, view)
      const scrolled = node.scrollTop !== held.scrollTop
      const moved = followingRef.current ? null : movedSince(held, tops, selectionTop)
      let shift = 0
      if (moved !== null && moved !== 0) {
        if (placing || (layoutChanged && (!scrolled || !isIntentionalScroll()))) shift = scrollExactlyBy(moved)
        else if (scrolled && Math.abs(moved) < SCROLL_QUANTUM_PX && !isIntentionalScroll()) shift = scrollExactlyBy(moved)
        else if (scrolled) shift = dropResidual()
      }
      if (followingRef.current || atScrollBoundary(node)) shift += dropResidual()
      held = { ...readingRows(tops, view, shift, layoutChanged || !isIntentionalScroll() ? held.rows : []), selectionTop: selectionTop === null ? null : selectionTop - shift, scrollTop: node.scrollTop }
    }
    const afterLayout = (records: MutationRecord[]) => {
      if (records.some((record) => record.type !== "attributes" || record.target !== content)) hold(true)
    }
    const reread = () => hold(false)
    let stopWaiting = () => {}
    const readFromTopOnceSteady = () => {
      stopWaiting()
      stopWaiting = whenSteady(timer, () => `${node.scrollTop} ${node.scrollHeight}`, () => {
        held = { ...held, rows: [...held.rows].sort((a, b) => a.top - b.top) }
      })
    }
    const afterScroll = () => {
      if (node.scrollTop !== held.scrollTop) readFromTopOnceSteady()
      reread()
    }
    const afterUserInput = () => {
      placingRef.current = null
      userScrolling = true
      userInputAt = performance.now()
    }
    const afterScrollEnd = () => {
      userScrolling = false
    }
    const observer = new MutationObserver(afterLayout)
    observer.observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] })
    node.addEventListener("scroll", afterScroll, { passive: true })
    node.ownerDocument.addEventListener("selectionchange", reread)
    node.addEventListener("focusin", reread)
    node.addEventListener("scrollend", afterScrollEnd, { passive: true })
    for (const type of USER_SCROLL_INPUTS) node.addEventListener(type, afterUserInput, { passive: true })
    hold(true)
    return () => {
      stopWaiting()
      observer.disconnect()
      node.removeEventListener("scroll", afterScroll)
      node.ownerDocument.removeEventListener("selectionchange", reread)
      node.removeEventListener("focusin", reread)
      node.removeEventListener("scrollend", afterScrollEnd)
      for (const type of USER_SCROLL_INPUTS) node.removeEventListener(type, afterUserInput)
      content.style.transform = ""
    }
  }, [scrollRef, contentRef, followingRef, navigatedAtRef, placingRef, estimateTop, timer])
  return useCallback((row: HTMLDivElement) => {
    rowsRef.current.add(row)
    return () => {
      rowsRef.current.delete(row)
    }
  }, [])
}

function InteractiveContainer({ style, children, ref }: CustomContainerComponentProps) {
  const { pointerEvents: _ignored, ...rest } = style
  return <div ref={ref} style={rest}>{children}</div>
}

function VirtuaTranscriptList<T>({ timer, listRef, data, keyExtractor, renderItem, isKeptMounted, className, style, contentContainerStyle, header, footer, onStartReached }: TranscriptListProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const headerRef = useRef<HTMLDivElement | null>(null)
  const virtuaRef = useRef<VirtualizerHandle | null>(null)
  const headerHeight = useMeasuredHeight(headerRef)
  const shift = useShiftOnPrepend(data, keyExtractor)
  const placingRef = useRef<TranscriptRowPlacement | null>(null)
  const indexOf = useLatestIndexOf(data, keyExtractor)
  const estimateTop = useCallback((rowId: string) => virtuaRef.current?.getItemOffset(indexOf(rowId)) ?? 0, [indexOf])
  const followingRef = useFollowEnd(scrollRef, contentRef, data.length, onStartReached, placingRef)
  useImperativeHandle(listRef, () => ({
    getState: () => {
      const node = scrollRef.current
      return { isFollowingEnd: followingRef.current, isAtEnd: node ? distanceFromEnd(node) <= END_EDGE_PX : false, isPlacing: placingRef.current !== null }
    },
    scrollToEnd: () => {
      placingRef.current = null
      followingRef.current = true
      const node = scrollRef.current
      if (node) pinToEnd(node)
    },
    scrollToIndex: ({ index }) => {
      placingRef.current = null
      navigatedAtRef.current = performance.now()
      virtuaRef.current?.scrollToIndex(index, { align: "center" })
    },
    placeRow: (row) => {
      placingRef.current = row
      followingRef.current = false
      const node = scrollRef.current
      const content = contentRef.current
      if (!node || !content) return
      node.scrollTop = estimateTop(row.rowId) - row.offset
      whenSteady(timer, () => (placingRef.current === row ? `${node.scrollTop} ${content.scrollHeight} ${content.style.transform}` : ""), () => {
        if (placingRef.current === row) placingRef.current = null
      })
    },
    getScrollableNode: () => scrollRef.current,
  }), [estimateTop, followingRef, timer])
  const navigatedAtRef = useRef(Number.NEGATIVE_INFINITY)
  const observeRow = useKeepReadingPointInPlace(scrollRef, contentRef, followingRef, navigatedAtRef, placingRef, estimateTop, timer)
  const kept = useMemo(() => data.flatMap((item, index) => (isKeptMounted(item) ? [index] : [])), [data, isKeptMounted])
  const renderRow = useCallback((item: T) => {
    const key = keyExtractor(item)
    return <div key={key} data-list-key={key} ref={observeRow}>{renderItem({ item })}</div>
  }, [keyExtractor, renderItem, observeRow])
  return (
    <div ref={scrollRef} data-transcript-scroller className={className} style={{ ...style, overflowY: "auto", overflowAnchor: "none" }}>
      <div ref={contentRef} style={contentContainerStyle}>
        <div ref={headerRef}>{header}</div>
        <Virtualizer ref={virtuaRef} scrollRef={scrollRef} startMargin={headerHeight} shift={shift} data={data} as={InteractiveContainer} keepMounted={kept}>
          {renderRow}
        </Virtualizer>
        {footer}
      </div>
    </div>
  )
}
