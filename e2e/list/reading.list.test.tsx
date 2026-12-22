import { userEvent } from "vite-plus/test/browser"
import { expect, test } from "vite-plus/test"
import { cutByTop, firstFullyVisible, geometry, growLate, LATE_GROWTH_PX, readFromEnd, remountAt, rowElement, rowsBetween, scroller, setWidth, settle, SETTLE_FRAME_LIMIT, show, timesStartReached, topOf } from "./harness"

const ROWS = rowsBetween(0, 300)
const FROM_END = 1600

test("a row cut by the top edge that grows late leaves the first fully visible row exactly in place", async () => {
  const reading = await readFromEnd(ROWS, FROM_END)
  growLate(cutByTop(geometry()).id)
  expect(await settle()).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
  expect(topOf(reading.id)).toBe(reading.top)
})

test("the row being read keeps its own top when it grows late", async () => {
  const reading = await readFromEnd(ROWS, FROM_END)
  growLate(reading.id)
  await settle()
  expect(topOf(reading.id)).toBe(reading.top)
})

test("replies arriving while the reader is higher up move nothing and write no scroll", async () => {
  const reading = await readFromEnd(ROWS, FROM_END)
  let scrolls = 0
  scroller().addEventListener("scroll", () => { scrolls += 1 })
  for (let count = 301; count <= 320; count += 1) {
    show(rowsBetween(0, count))
    await settle()
  }
  expect(topOf(reading.id)).toBe(reading.top)
  expect(scrolls).toBe(0)
})

test("older history landing above three times keeps the row being read exactly in place", async () => {
  show(rowsBetween(240, 540))
  await settle()
  for (let first = 180; first >= 60; first -= 60) {
    const asked = timesStartReached()
    await expect.poll(() => {
      scroller().scrollTop = 0
      return timesStartReached()
    }).toBeGreaterThan(asked)
    await settle()
    const reading = firstFullyVisible(geometry())
    show(rowsBetween(first, 540))
    await settle()
    expect(topOf(reading.id)).toBe(reading.top)
    expect(scroller().scrollTop).toBeGreaterThan(0)
  }
})

test("when the row being read is removed, the row after it stays exactly where it was", async () => {
  const reading = await readFromEnd(ROWS, FROM_END)
  const { rows } = geometry()
  const next = rows[rows.findIndex((row) => row.id === reading.id) + 1]
  show(ROWS.filter((row) => row.id !== reading.id))
  expect(await settle()).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
  expect(topOf(next.id)).toBe(next.top)
})

test("a row removed above the view leaves the row being read exactly in place", async () => {
  const reading = await readFromEnd(ROWS, FROM_END)
  const above = `row-${Number(reading.id.slice(4)) - 2}`
  show(ROWS.filter((row) => row.id !== above))
  expect(await settle()).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
  expect(topOf(reading.id)).toBe(reading.top)
})

test("text selected below a row that grows late stays exactly in place", async () => {
  const reading = await readFromEnd(ROWS, FROM_END)
  const selected = geometry().rows.find((row) => row.top >= reading.bottom)
  if (!selected) throw new Error("no row below the one being read")
  const selection = document.getSelection()
  selection?.selectAllChildren(rowElement(selected.id))
  await settle()
  const before = selection?.getRangeAt(0).getBoundingClientRect().top
  growLate(reading.id)
  await settle()
  expect(selection?.toString()).toContain(selected.id)
  expect(selection?.getRangeAt(0).getBoundingClientRect().top).toBe(before)
})

test("shrinking the row cut by the top edge past the start leaves the content flush with its start", async () => {
  show(rowsBetween(0, 24))
  await settle()
  scroller().scrollTop = 0
  await settle()
  const start = topOf("row-0")
  const shrink = growLate("row-0")
  await settle()
  scroller().scrollTop = Math.floor(LATE_GROWTH_PX)
  await settle()
  shrink()
  await settle()
  const after = geometry()
  expect(after.scrollTop).toBe(0)
  expect(after.contentOffset).toBe(0)
  expect(topOf("row-0")).toBe(start)
})

test("wheeling after a sub-pixel correction drops the offset instead of carrying it", async () => {
  await readFromEnd(ROWS, FROM_END)
  growLate(cutByTop(geometry()).id)
  await settle()
  const corrected = scroller().scrollTop
  await userEvent.wheel(scroller(), { delta: { y: 120 } })
  await expect.poll(() => scroller().scrollTop).toBeGreaterThan(corrected)
  await settle()
  expect(geometry().contentOffset).toBe(0)
})

test("small wheel steps only ever move the view forward while a reply lands with each of them", async () => {
  await readFromEnd(ROWS, FROM_END)
  const tops = [scroller().scrollTop]
  const replyLandsWithScroll = () => {
    tops.push(scroller().scrollTop)
    show(rowsBetween(0, ROWS.length + tops.length))
  }
  document.addEventListener("scroll", replyLandsWithScroll, { capture: true })
  await userEvent.wheel(scroller(), { delta: { y: 3 }, times: 10 })
  await expect.poll(() => scroller().scrollTop).toBeGreaterThan(tops[0])
  await settle()
  document.removeEventListener("scroll", replyLandsWithScroll, { capture: true })
  expect(scroller().scrollTop).toBeGreaterThan(tops[0])
  expect(tops.slice(1).filter((top, index) => top < tops[index])).toEqual([])
})

test("narrowing the view and widening it back keeps the row being read at its exact place both times", async () => {
  const reading = await readFromEnd(ROWS, FROM_END)
  setWidth("76%")
  expect(await settle()).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
  expect(topOf(reading.id)).toBe(reading.top)
  setWidth("")
  expect(await settle()).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
  expect(topOf(reading.id)).toBe(reading.top)
})

test("a list mounted again at another width puts the remembered row back at its exact offset", async () => {
  const reading = await readFromEnd(ROWS, FROM_END)
  remountAt("70%", ROWS, { rowId: reading.id, offset: reading.top })
  await settle()
  expect(topOf(reading.id)).toBe(reading.top)
})
