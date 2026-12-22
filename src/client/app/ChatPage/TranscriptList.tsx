import { LegendList, type LegendListRef } from "@legendapp/list/react"
import { Virtualizer, type CustomContainerComponentProps, type VirtualizerHandle } from "virtua"
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from "react"
import type { TranscriptListHandle } from "./transcriptListHandle"

const END_THRESHOLD = 0.1
const START_THRESHOLD = 0.1
const END_EDGE_PX = 4
const SCROLL_QUANTUM_PX = 1

export interface TranscriptListProps<T> {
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

function LegendTranscriptList<T>({ listRef, data, extraData, keyExtractor, getItemType, renderItem, onScroll, onStartReached, className, style, contentContainerStyle, header, footer }: TranscriptListProps<T>) {
  const legendRef = useRef<LegendListRef | null>(null)
  useImperativeHandle(listRef, () => ({
    getState: () => {
      const state = legendRef.current?.getState()
      return { isFollowingEnd: state?.isFollowingEnd ?? false, isAtEnd: state?.isAtEnd ?? false }
    },
    scrollToEnd: (options) => legendRef.current?.scrollToEnd(options),
    scrollToIndex: (options) => legendRef.current?.scrollToIndex(options),
    getScrollableNode: () => {
      const node = legendRef.current?.getScrollableNode()
      return node instanceof HTMLElement ? node : null
    },
  }), [])
  return (
    <LegendList<T>
      ref={legendRef}
      data-transcript-scroller
      data={data}
      extraData={extraData}
      keyExtractor={keyExtractor}
      getItemType={getItemType}
      renderItem={renderItem}
      estimatedItemSize={48}
      initialScrollAtEnd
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
      if (distanceFromEnd(node) <= node.clientHeight * END_THRESHOLD) followingRef.current = true
      else if (!own && top < lastTopRef.current - 1) followingRef.current = false
      lastTopRef.current = top
      if (!startFiredRef.current && top <= node.clientHeight * START_THRESHOLD && node.scrollHeight > node.clientHeight) {
        startFiredRef.current = true
        onStartReachedRef.current()
      }
    }
    node.addEventListener("scroll", handle, { passive: true })
    return () => node.removeEventListener("scroll", handle)
  }, [scrollRef])
  useEffect(() => {
    const node = scrollRef.current
    const content = contentRef.current
    if (!node || !content) return
    const observer = new ResizeObserver(() => {
      if (!followingRef.current) return
      pinToEnd(node)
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
const USER_SCROLL_INPUTS = ["wheel", "touchstart", "touchmove", "keydown", "pointerdown"] as const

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

function mountedTops(rows: ReadonlySet<HTMLElement>): Map<string, number> {
  const tops = new Map<string, number>()
  for (const row of rows) {
    const key = row.dataset.listKey
    if (key !== undefined && row.isConnected) tops.set(key, row.getBoundingClientRect().top)
  }
  return tops
}

function selectionTopWithin(node: HTMLElement, view: DOMRect): number | null {
  const selection = node.ownerDocument.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  if (!node.contains(range.commonAncestorContainer)) return null
  const box = range.getBoundingClientRect()
  return box.bottom > view.top && box.top < view.bottom ? box.top : null
}

function readingRows(tops: ReadonlyMap<string, number>, view: DOMRect, shift: number, previous: readonly HeldRow[]): Pick<ReadingPoint, "rows" | "cut"> {
  const rows = [...tops].map(([key, top]) => ({ key, top: top - shift })).sort((a, b) => a.top - b.top)
  const inView = rows.filter((row) => row.top >= view.top && row.top < view.bottom)
  const byKey = new Map(inView.map((row) => [row.key, row]))
  const carried = previous.flatMap((row) => byKey.get(row.key) ?? [])
  const carriedKeys = new Set(carried.map((row) => row.key))
  return {
    rows: [...carried, ...inView.filter((row) => !carriedKeys.has(row.key))],
    cut: rows.filter((row) => row.top < view.top).at(-1) ?? null,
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

function useKeepReadingPointInPlace(scrollRef: RefObject<HTMLElement | null>, contentRef: RefObject<HTMLElement | null>, followingRef: RefObject<boolean>, navigatedAtRef: RefObject<number>) {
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
      const tops = mountedTops(rowsRef.current)
      const selectionTop = selectionTopWithin(node, view)
      const scrolled = node.scrollTop !== held.scrollTop
      const moved = followingRef.current ? null : movedSince(held, tops, selectionTop)
      let shift = 0
      if (moved !== null && moved !== 0) {
        if (layoutChanged && (!scrolled || !isIntentionalScroll())) shift = scrollExactlyBy(moved)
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
    const afterUserInput = () => {
      userScrolling = true
      userInputAt = performance.now()
    }
    const afterScrollEnd = () => {
      userScrolling = false
    }
    const observer = new MutationObserver(afterLayout)
    observer.observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] })
    node.addEventListener("scroll", reread, { passive: true })
    node.ownerDocument.addEventListener("selectionchange", reread)
    node.addEventListener("focusin", reread)
    node.addEventListener("scrollend", afterScrollEnd, { passive: true })
    for (const type of USER_SCROLL_INPUTS) node.addEventListener(type, afterUserInput, { passive: true })
    hold(true)
    return () => {
      observer.disconnect()
      node.removeEventListener("scroll", reread)
      node.ownerDocument.removeEventListener("selectionchange", reread)
      node.removeEventListener("focusin", reread)
      node.removeEventListener("scrollend", afterScrollEnd)
      for (const type of USER_SCROLL_INPUTS) node.removeEventListener(type, afterUserInput)
      content.style.transform = ""
    }
  }, [scrollRef, contentRef, followingRef, navigatedAtRef])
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

function VirtuaTranscriptList<T>({ listRef, data, keyExtractor, renderItem, isKeptMounted, className, style, contentContainerStyle, header, footer, onStartReached }: TranscriptListProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const headerRef = useRef<HTMLDivElement | null>(null)
  const virtuaRef = useRef<VirtualizerHandle | null>(null)
  const headerHeight = useMeasuredHeight(headerRef)
  const shift = useShiftOnPrepend(data, keyExtractor)
  const followingRef = useFollowEnd(scrollRef, contentRef, data.length, onStartReached)
  useImperativeHandle(listRef, () => ({
    getState: () => {
      const node = scrollRef.current
      return { isFollowingEnd: followingRef.current, isAtEnd: node ? distanceFromEnd(node) <= END_EDGE_PX : false }
    },
    scrollToEnd: () => {
      followingRef.current = true
      const node = scrollRef.current
      if (node) pinToEnd(node)
    },
    scrollToIndex: ({ index }) => {
      navigatedAtRef.current = performance.now()
      virtuaRef.current?.scrollToIndex(index, { align: "center" })
    },
    getScrollableNode: () => scrollRef.current,
  }), [followingRef])
  const navigatedAtRef = useRef(Number.NEGATIVE_INFINITY)
  const observeRow = useKeepReadingPointInPlace(scrollRef, contentRef, followingRef, navigatedAtRef)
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
