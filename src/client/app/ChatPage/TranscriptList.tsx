import { LegendList, type LegendListRef } from "@legendapp/list/react"
import { defaultRangeExtractor, useVirtualizer, type Range, type Virtualizer as TanstackVirtualizer } from "@tanstack/react-virtual"
import { Virtualizer, type VirtualizerHandle } from "virtua"
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from "react"
import type { TranscriptListHandle } from "./transcriptListHandle"


const END_THRESHOLD = 0.1
const START_THRESHOLD = 0.1
const END_EDGE_PX = 4
const ROW_ATTRIBUTE = "data-transcript-row-id"

export interface TranscriptListProps<T> {
  listRef: RefObject<TranscriptListHandle | null>
  data: readonly T[]
  extraData: object
  keyExtractor: (item: T) => string
  getItemType: (item: T) => string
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
  if (import.meta.env.VITE_KANNA_TRANSCRIPT_LIST === "native") return <NativeTranscriptList {...props} subpixel={false} />
  if (import.meta.env.VITE_KANNA_TRANSCRIPT_LIST === "native-subpixel") return <NativeTranscriptList {...props} subpixel />
  if (import.meta.env.VITE_KANNA_TRANSCRIPT_LIST === "tanstack") return <TanstackTranscriptList {...props} />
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

interface RowAnchor {
  id: string
  top: number
}

function captureAnchor(scroller: HTMLElement): RowAnchor | null {
  const scrollerTop = scroller.getBoundingClientRect().top
  for (const row of scroller.querySelectorAll<HTMLElement>(`[${ROW_ATTRIBUTE}]`)) {
    const rect = row.getBoundingClientRect()
    if (rect.bottom > scrollerTop) return { id: row.getAttribute(ROW_ATTRIBUTE) ?? "", top: rect.top }
  }
  return null
}

function anchorTop(scroller: HTMLElement, id: string): number | null {
  const row = scroller.querySelector<HTMLElement>(`[${ROW_ATTRIBUTE}="${CSS.escape(id)}"]`)
  return row ? row.getBoundingClientRect().top : null
}

function useFollowAndStart<T>(
  scrollRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  data: readonly T[],
  onStartReached: () => void,
  pinToEnd: () => void,
  keepAnchor: boolean,
) {
  const followingRef = useRef(true)
  const startFiredRef = useRef(false)
  const lastTopRef = useRef(0)
  const ownTopRef = useRef<number | null>(null)
  const readingAnchorRef = useRef<RowAnchor | null>(null)
  const onStartReachedRef = useRef(onStartReached)
  const pinToEndRef = useRef(pinToEnd)
  useLayoutEffect(() => {
    onStartReachedRef.current = onStartReached
    pinToEndRef.current = pinToEnd
  })
  useEffect(() => {
    startFiredRef.current = false
  }, [data.length])
  const restoreReadingAnchor = useCallback(() => {
    const node = scrollRef.current
    const anchor = readingAnchorRef.current
    if (!node || !anchor) return
    const now = anchorTop(node, anchor.id)
    if (now === null || now === anchor.top) return
    node.scrollTop += now - anchor.top
    ownTopRef.current = node.scrollTop
    lastTopRef.current = node.scrollTop
  }, [scrollRef])
  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    const handle = () => {
      const top = node.scrollTop
      const own = ownTopRef.current !== null && Math.abs(top - ownTopRef.current) < 1
      ownTopRef.current = null
      const distance = distanceFromEnd(node)
      if (distance <= node.clientHeight * END_THRESHOLD) followingRef.current = true
      else if (!own && top < lastTopRef.current - 1) followingRef.current = false
      lastTopRef.current = top
      if (keepAnchor && !own) readingAnchorRef.current = captureAnchor(node)
      if (!startFiredRef.current && top <= node.clientHeight * START_THRESHOLD && node.scrollHeight > node.clientHeight) {
        startFiredRef.current = true
        onStartReachedRef.current()
      }
    }
    node.addEventListener("scroll", handle, { passive: true })
    return () => node.removeEventListener("scroll", handle)
  }, [keepAnchor, scrollRef])
  useEffect(() => {
    const node = scrollRef.current
    const content = contentRef.current
    if (!node || !content) return
    const observer = new ResizeObserver(() => {
      if (followingRef.current) {
        pinToEndRef.current()
        ownTopRef.current = node.scrollTop
        lastTopRef.current = node.scrollTop
      } else if (keepAnchor) {
        restoreReadingAnchor()
      }
    })
    observer.observe(content)
    observer.observe(node)
    return () => observer.disconnect()
  }, [contentRef, keepAnchor, restoreReadingAnchor, scrollRef])
  const hadRowsRef = useRef(false)
  useLayoutEffect(() => {
    if (hadRowsRef.current || data.length === 0) return
    hadRowsRef.current = true
    followingRef.current = true
    pinToEndRef.current()
  }, [data.length])
  return { followingRef, readingAnchorRef, restoreReadingAnchor }
}

function usePrependAnchor<T>(
  scrollRef: RefObject<HTMLElement | null>,
  data: readonly T[],
  keyExtractor: (item: T) => string,
  apply: (scroller: HTMLElement, anchor: RowAnchor) => void,
) {
  const firstKey = data.length > 0 ? keyExtractor(data[0]) : null
  const previousFirstKeyRef = useRef<string | null>(firstKey)
  const pendingAnchorRef = useRef<RowAnchor | null>(null)
  if (previousFirstKeyRef.current !== firstKey) {
    const scroller = scrollRef.current
    const previous = previousFirstKeyRef.current
    const stillPresent = previous !== null && data.some((item) => keyExtractor(item) === previous)
    pendingAnchorRef.current = scroller && stillPresent ? captureAnchor(scroller) : null
    previousFirstKeyRef.current = firstKey
  }
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current
    const scroller = scrollRef.current
    pendingAnchorRef.current = null
    if (anchor && scroller) apply(scroller, anchor)
  }, [apply, firstKey, scrollRef])
}

function NativeTranscriptList<T>({ listRef, data, keyExtractor, renderItem, className, style, contentContainerStyle, header, footer, onStartReached, subpixel }: TranscriptListProps<T> & { subpixel: boolean }) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const compensationRef = useRef(0)
  const applyCompensation = useCallback((value: number) => {
    compensationRef.current = value
    const content = contentRef.current
    if (content) content.style.transform = value === 0 ? "" : `translateY(${value}px)`
  }, [])
  const pinToEnd = useCallback(() => {
    const node = scrollRef.current
    if (!node) return
    applyCompensation(0)
    node.scrollTop = node.scrollHeight
  }, [applyCompensation])
  const { followingRef } = useFollowAndStart(scrollRef, contentRef, data, onStartReached, pinToEnd, false)
  const restoreAnchor = useCallback((scroller: HTMLElement, anchor: RowAnchor) => {
    const after = anchorTop(scroller, anchor.id)
    if (after === null) return
    scroller.scrollTop += after - anchor.top
    if (!subpixel) return
    const settled = anchorTop(scroller, anchor.id)
    if (settled !== null) applyCompensation(compensationRef.current - (settled - anchor.top))
  }, [applyCompensation, subpixel])
  usePrependAnchor(scrollRef, data, keyExtractor, restoreAnchor)
  useEffect(() => {
    const node = scrollRef.current
    if (!node || !subpixel) return
    const reset = () => applyCompensation(0)
    node.addEventListener("wheel", reset, { passive: true })
    node.addEventListener("touchmove", reset, { passive: true })
    return () => {
      node.removeEventListener("wheel", reset)
      node.removeEventListener("touchmove", reset)
    }
  }, [applyCompensation, subpixel])
  useImperativeHandle(listRef, () => ({
    getState: () => {
      const node = scrollRef.current
      return { isFollowingEnd: followingRef.current, isAtEnd: node ? distanceFromEnd(node) <= END_EDGE_PX : false }
    },
    scrollToEnd: () => {
      followingRef.current = true
      pinToEnd()
    },
    scrollToIndex: ({ index }) => {
      const node = scrollRef.current
      const item = data[index]
      if (!node || item === undefined) return
      node.querySelector<HTMLElement>(`[${ROW_ATTRIBUTE}="${CSS.escape(keyExtractor(item))}"]`)?.scrollIntoView({ block: "center" })
    },
    getScrollableNode: () => scrollRef.current,
  }), [data, followingRef, keyExtractor, pinToEnd])
  return (
    <div ref={scrollRef} data-transcript-scroller className={className} style={{ ...style, overflowY: "auto" }}>
      <div ref={contentRef} style={contentContainerStyle}>
        {header}
        {data.map((item) => (
          <div key={keyExtractor(item)}>{renderItem({ item })}</div>
        ))}
        {footer}
      </div>
    </div>
  )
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

function measureFractional(element: Element): number {
  return element.getBoundingClientRect().height
}

function TanstackTranscriptList<T>({ listRef, data, keyExtractor, renderItem, className, style, contentContainerStyle, header, footer, onStartReached }: TranscriptListProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const headerRef = useRef<HTMLDivElement | null>(null)
  const keepIdRef = useRef<string | null>(null)
  const headerHeight = useMeasuredHeight(headerRef)
  const pinToEnd = useCallback(() => {
    const node = scrollRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [])
  const { followingRef, readingAnchorRef, restoreReadingAnchor } = useFollowAndStart(scrollRef, contentRef, data, onStartReached, pinToEnd, true)
  const restoreAnchor = useCallback((_scroller: HTMLElement, anchor: RowAnchor) => {
    readingAnchorRef.current = anchor
    restoreReadingAnchor()
  }, [readingAnchorRef, restoreReadingAnchor])
  usePrependAnchor(scrollRef, data, keyExtractor, restoreAnchor)
  keepIdRef.current = followingRef.current ? null : readingAnchorRef.current?.id ?? null
  const dataRef = useRef(data)
  dataRef.current = data
  const lastRangeRef = useRef<{ firstKey: string | null, indexes: number[] }>({ firstKey: null, indexes: [] })
  const virtualizerRef = useRef<TanstackVirtualizer<HTMLDivElement, Element> | null>(null)
  const rangeExtractor = useCallback((range: Range) => {
    const current = dataRef.current
    const firstKey = current.length > 0 ? keyExtractor(current[0]) : null
    const merged = new Set(defaultRangeExtractor(range))
    const node = scrollRef.current
    const instance = virtualizerRef.current
    if (node && instance) {
      const first = instance.getVirtualItemForOffset(node.scrollTop)
      if (first) {
        for (let index = Math.max(0, first.index - range.overscan); index < current.length; index += 1) {
          const measured = instance.measurementsCache[index]
          if (!measured || measured.start > node.scrollTop + node.clientHeight) break
          merged.add(index)
        }
      }
    }
    const last = lastRangeRef.current
    if (last.firstKey !== null && last.firstKey !== firstKey) {
      const shift = current.findIndex((item) => keyExtractor(item) === last.firstKey)
      if (shift > 0) for (const index of last.indexes) if (index + shift < current.length) merged.add(index + shift)
    }
    const keepId = keepIdRef.current
    if (keepId !== null) {
      const keep = current.findIndex((item) => keyExtractor(item) === keepId)
      if (keep >= 0) merged.add(keep)
    }
    const indexes = [...merged].sort((a, b) => a - b)
    lastRangeRef.current = { firstKey, indexes }
    return indexes
  }, [keyExtractor])
  const virtualizer = useVirtualizer({
    count: data.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 48,
    overscan: 6,
    scrollMargin: headerHeight,
    measureElement: measureFractional,
    getItemKey: (index) => keyExtractor(data[index]),
    rangeExtractor,
  })
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = () => false
  virtualizerRef.current = virtualizer
  useLayoutEffect(() => {
    if (!followingRef.current) restoreReadingAnchor()
  })
  useImperativeHandle(listRef, () => ({
    getState: () => {
      const node = scrollRef.current
      return { isFollowingEnd: followingRef.current, isAtEnd: node ? distanceFromEnd(node) <= END_EDGE_PX : false }
    },
    scrollToEnd: () => {
      followingRef.current = true
      pinToEnd()
    },
    scrollToIndex: ({ index }) => virtualizer.scrollToIndex(index, { align: "center" }),
    getScrollableNode: () => scrollRef.current,
  }), [followingRef, pinToEnd, virtualizer])
  const items = virtualizer.getVirtualItems()
  return (
    <div ref={scrollRef} data-transcript-scroller className={className} style={{ ...style, overflowY: "auto", overflowAnchor: "none" }}>
      <div ref={contentRef} style={contentContainerStyle}>
        <div ref={headerRef}>{header}</div>
        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
          {items.map((virtualItem) => {
            const item = data[virtualItem.index]
            return (
              <div
                key={virtualItem.key}
                data-index={virtualItem.index}
                ref={virtualizer.measureElement}
                style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualItem.start - virtualizer.options.scrollMargin}px)` }}
              >
                {renderItem({ item })}
              </div>
            )
          })}
        </div>
        {footer}
      </div>
    </div>
  )
}

function VirtuaTranscriptList<T>({ listRef, data, keyExtractor, renderItem, className, style, contentContainerStyle, header, footer, onStartReached }: TranscriptListProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const headerRef = useRef<HTMLDivElement | null>(null)
  const virtuaRef = useRef<VirtualizerHandle | null>(null)
  const headerHeight = useMeasuredHeight(headerRef)
  const firstKey = data.length > 0 ? keyExtractor(data[0]) : null
  const previousRef = useRef<{ firstKey: string | null, length: number }>({ firstKey, length: data.length })
  const previous = previousRef.current
  const shift = previous.firstKey !== null && firstKey !== previous.firstKey && data.length > previous.length && data.some((item) => keyExtractor(item) === previous.firstKey)
  useLayoutEffect(() => {
    previousRef.current = { firstKey, length: data.length }
  })
  const pinToEnd = useCallback(() => {
    const node = scrollRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [])
  const { followingRef } = useFollowAndStart(scrollRef, contentRef, data, onStartReached, pinToEnd, false)
  useImperativeHandle(listRef, () => ({
    getState: () => {
      const node = scrollRef.current
      return { isFollowingEnd: followingRef.current, isAtEnd: node ? distanceFromEnd(node) <= END_EDGE_PX : false }
    },
    scrollToEnd: () => {
      followingRef.current = true
      pinToEnd()
    },
    scrollToIndex: ({ index }) => virtuaRef.current?.scrollToIndex(index, { align: "center" }),
    getScrollableNode: () => scrollRef.current,
  }), [followingRef, pinToEnd])
  return (
    <div ref={scrollRef} data-transcript-scroller className={className} style={{ ...style, overflowY: "auto", overflowAnchor: "none" }}>
      <div ref={contentRef} style={contentContainerStyle}>
        <div ref={headerRef}>{header}</div>
        <Virtualizer ref={virtuaRef} scrollRef={scrollRef} startMargin={headerHeight} shift={shift} data={data}>
          {(item: T) => <div key={keyExtractor(item)}>{renderItem({ item })}</div>}
        </Virtualizer>
        {footer}
      </div>
    </div>
  )
}
