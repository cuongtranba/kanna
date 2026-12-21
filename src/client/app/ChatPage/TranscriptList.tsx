import { LegendList, type LegendListRef } from "@legendapp/list/react"
import { Virtualizer, type CustomContainerComponentProps, type VirtualizerHandle } from "virtua"
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from "react"
import type { TranscriptListHandle } from "./transcriptListHandle"

const END_THRESHOLD = 0.1
const START_THRESHOLD = 0.1
const END_EDGE_PX = 4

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
    return () => observer.disconnect()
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

interface VisibleRows {
  tops: Map<HTMLElement, number>
  scrollTop: number
}

function smallestMove(held: VisibleRows): number | null {
  let best: number | null = null
  for (const [row, top] of held.tops) {
    if (!row.isConnected) continue
    const moved = row.getBoundingClientRect().top - top
    if (best === null || Math.abs(moved) < Math.abs(best)) best = moved
  }
  return best
}

function useKeepReadingRowInPlace(scrollRef: RefObject<HTMLElement | null>, contentRef: RefObject<HTMLElement | null>, followingRef: RefObject<boolean>) {
  const rowsRef = useRef(new Set<HTMLElement>())
  useLayoutEffect(() => {
    const node = scrollRef.current
    const content = contentRef.current
    if (!node || !content) return
    let visible: VisibleRows = { tops: new Map(), scrollTop: node.scrollTop }
    let residual = 0
    const showResidual = (next: number) => {
      residual = next
      content.style.transform = residual === 0 ? "" : `translateY(${-residual}px)`
    }
    const scrollBy = (delta: number) => {
      const intended = node.scrollTop + residual + delta
      node.scrollTop = intended
      showResidual(intended - node.scrollTop)
    }
    const snapshot = () => {
      if (followingRef.current && residual !== 0) showResidual(0)
      const view = node.getBoundingClientRect()
      const tops = new Map<HTMLElement, number>()
      for (const row of rowsRef.current) {
        const top = row.getBoundingClientRect().top
        if (top >= view.top && top < view.bottom) tops.set(row, top)
      }
      visible = { tops, scrollTop: node.scrollTop }
    }
    const correct = (fromScroll: boolean) => {
      const moved = followingRef.current ? null : smallestMove(visible)
      if (moved !== null && moved !== 0) {
        const scrolled = node.scrollTop !== visible.scrollTop
        if (scrolled ? Math.abs(moved) < 1 : !fromScroll) scrollBy(moved)
      }
      snapshot()
    }
    const afterListChange = () => correct(false)
    const afterScroll = () => correct(true)
    const observer = new MutationObserver(afterListChange)
    observer.observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] })
    node.addEventListener("scroll", afterScroll, { passive: true })
    snapshot()
    return () => {
      observer.disconnect()
      node.removeEventListener("scroll", afterScroll)
      content.style.transform = ""
    }
  }, [scrollRef, contentRef, followingRef])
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
    scrollToIndex: ({ index }) => virtuaRef.current?.scrollToIndex(index, { align: "center" }),
    getScrollableNode: () => scrollRef.current,
  }), [followingRef])
  const observeRow = useKeepReadingRowInPlace(scrollRef, contentRef, followingRef)
  const kept = useMemo(() => data.flatMap((item, index) => (isKeptMounted(item) ? [index] : [])), [data, isKeptMounted])
  const renderRow = useCallback((item: T) => <div key={keyExtractor(item)} ref={observeRow}>{renderItem({ item })}</div>, [keyExtractor, renderItem, observeRow])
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
