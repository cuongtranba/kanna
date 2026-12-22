import { createRef, useMemo, type RefObject } from "react"
import { createRoot, type Root } from "react-dom/client"
import { flushSync } from "react-dom"
import { afterEach, beforeEach } from "vite-plus/test"
import { timerAdapter } from "../../src/client/adapters/timer.adapter"
import { TranscriptList } from "../../src/client/app/ChatPage/TranscriptList"
import type { TranscriptListHandle } from "../../src/client/app/ChatPage/transcriptListHandle"

export interface Row { id: string, words: number }
export interface RowBox { id: string, top: number, bottom: number }
export interface Geometry { scrollTop: number, distance: number, contentOffset: number, height: number, rows: RowBox[] }

export const SETTLE_FRAME_LIMIT = 30
export const LATE_GROWTH_PX = 37.25
const STEADY_FRAMES = 10
const GIVE_UP_FRAMES = 600
const TAIL_PX = 90
const WORDS_PER_ROW = 90

let root: Root
let host: HTMLElement
let handle: RefObject<TranscriptListHandle | null>
let startReached = 0

export const rowsBetween = (first: number, end: number): Row[] => Array.from({ length: end - first }, (_, index) => ({ id: `row-${first + index}`, words: 8 + ((first + index) * 37) % WORDS_PER_ROW }))

function List({ rows, tail }: { rows: readonly Row[], tail: number }) {
  const footer = useMemo(() => <div data-tail style={{ height: tail }} />, [tail])
  return (
    <TranscriptList
      timer={timerAdapter}
      listRef={handle}
      data={rows}
      extraData={rows}
      keyExtractor={(row: Row) => row.id}
      getItemType={() => "text"}
      isKeptMounted={() => false}
      renderItem={({ item }: { item: Row }) => (
        <div data-transcript-row-id={item.id} style={{ font: "15px/1.5 sans-serif", padding: "8px 0 9.4px", overflowWrap: "anywhere" }}>{`${item.id} ${"word ".repeat(item.words)}`}</div>
      )}
      onScroll={() => {}}
      onStartReached={() => { startReached += 1 }}
      className=""
      style={{ height: "100%", minHeight: 0 }}
      contentContainerStyle={{ paddingBottom: 14 }}
      header={<div />}
      footer={footer}
    />
  )
}

export function show(rows: readonly Row[], tail = TAIL_PX) {
  flushSync(() => root.render(<List rows={rows} tail={tail} />))
}

export function remountAt(width: string, rows: readonly Row[], reading: { rowId: string, offset: number }) {
  root.unmount()
  host.style.width = width
  root = createRoot(host)
  show(rows)
  handle.current?.placeRow(reading)
}

export function jumpToEnd() {
  void handle.current?.scrollToEnd({ animated: false })
}

export function setWidth(width: string) {
  host.style.width = width
}

export const timesStartReached = () => startReached

export function scroller(): HTMLElement {
  const node = host.querySelector<HTMLElement>("[data-transcript-scroller]")
  if (!node) throw new Error("no transcript scroller")
  return node
}

export function rowElement(id: string): HTMLElement {
  const row = scroller().querySelector<HTMLElement>(`[data-transcript-row-id="${id}"]`)
  if (!row) throw new Error(`${id} is not mounted`)
  return row
}

export function tail(): HTMLElement {
  const node = scroller().querySelector<HTMLElement>("[data-tail]")
  if (!node) throw new Error("no tail")
  return node
}

export function geometry(): Geometry {
  const node = scroller()
  const view = node.getBoundingClientRect()
  const rows = [...node.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].map((row) => {
    const box = row.getBoundingClientRect()
    return { id: row.dataset.transcriptRowId ?? "", top: box.top - view.top, bottom: box.bottom - view.top }
  }).sort((a, b) => a.top - b.top)
  return {
    scrollTop: node.scrollTop,
    distance: node.scrollHeight - node.clientHeight - node.scrollTop,
    contentOffset: (node.firstElementChild?.getBoundingClientRect().top ?? view.top) - view.top + node.scrollTop,
    height: view.height,
    rows,
  }
}

export function firstFullyVisible(g: Geometry): RowBox {
  const row = g.rows.find((candidate) => candidate.top >= 0 && candidate.bottom <= g.height)
  if (!row) throw new Error("no fully visible row")
  return row
}

export function cutByTop(g: Geometry): RowBox {
  const row = g.rows.find((candidate) => candidate.top < 0 && candidate.bottom > 0)
  if (!row) throw new Error("no row is cut by the top edge")
  return row
}

export function topOf(id: string): number | null {
  return geometry().rows.find((row) => row.id === id)?.top ?? null
}

const frame = () => new Promise<void>((done) => { requestAnimationFrame(() => done()) })
const leaveFrame = () => new Promise<void>((done) => { setTimeout(done, 0) })

export async function rowsInViewPerPaintedFrame(frames: number): Promise<number[]> {
  const counts: number[] = []
  while (counts.length < frames) {
    await frame()
    await leaveFrame()
    const g = geometry()
    counts.push(g.rows.filter((row) => row.bottom > 0 && row.top < g.height).length)
  }
  return counts
}

export async function settle(): Promise<number> {
  const state = () => {
    const g = geometry()
    return `${g.scrollTop} ${g.distance} ${g.contentOffset} ${g.rows.map((row) => row.top).join(",")}`
  }
  let last = state()
  let lastChange = 0
  let same = 0
  for (let index = 1; index <= GIVE_UP_FRAMES && same < STEADY_FRAMES; index += 1) {
    await frame()
    const now = state()
    same = now === last ? same + 1 : 0
    if (now !== last) lastChange = index
    last = now
  }
  await leaveFrame()
  return same < STEADY_FRAMES ? Number.POSITIVE_INFINITY : lastChange
}

export function growLate(id: string): () => void {
  const rule = document.createElement("style")
  rule.textContent = `[data-transcript-row-id="${id}"]::after { content: ""; display: block; height: ${LATE_GROWTH_PX}px; }`
  host.append(rule)
  return () => rule.remove()
}

export async function readFromEnd(rows: readonly Row[], distance: number): Promise<RowBox> {
  show(rows)
  await settle()
  scroller().scrollTop -= distance
  await settle()
  return firstFullyVisible(geometry())
}

beforeEach(() => {
  host = document.createElement("div")
  Object.assign(host.style, { position: "fixed", inset: "0", display: "flex", flexDirection: "column" })
  document.body.append(host)
  handle = createRef()
  root = createRoot(host)
  startReached = 0
})

afterEach(() => {
  root.unmount()
  host.remove()
})
