import { userEvent } from "vite-plus/test/browser"
import { expect, test } from "vite-plus/test"
import { firstFullyVisible, geometry, growLate, jumpToEnd, readFromEnd, cutByTop, rowsBetween, rowsInViewPerPaintedFrame, scroller, settle, show, tail, topOf } from "./harness"

const ROWS = rowsBetween(0, 300)

async function shrinkThenGrowTailBeforeNextFrame() {
  tail().style.height = "76px"
  const clampedTop = scroller().scrollTop
  await Promise.resolve()
  tail().style.height = "600px"
  return clampedTop
}

test("a list opens at its end", async () => {
  show(ROWS)
  await settle()
  expect(geometry().distance).toBeLessThanOrEqual(1)
  expect(topOf("row-299")).not.toBeNull()
})

test("opening a chat of very long replies never paints a frame without a row in view", async () => {
  show([])
  await settle()
  show(ROWS.map((row, index) => (index % 11 === 0 ? { ...row, words: 1500 } : row)))
  const inView = await rowsInViewPerPaintedFrame(10)
  expect(inView.filter((count) => count === 0)).toEqual([])
  await settle()
  expect(geometry().distance).toBeLessThanOrEqual(1)
})

test("content that shrinks at the end and grows before the next frame keeps the end in view", async () => {
  show(ROWS)
  await settle()
  const before = scroller().scrollTop
  const clampedTop = await shrinkThenGrowTailBeforeNextFrame()
  await settle()
  expect(clampedTop).toBeLessThan(before)
  expect(geometry().distance).toBeLessThanOrEqual(1)
})

test("a reader who scrolls up in the same frame as the end shrinks and grows stays on the row they scrolled to", async () => {
  show(ROWS)
  await settle()
  scroller().scrollTop -= 200
  await shrinkThenGrowTailBeforeNextFrame()
  const reading = firstFullyVisible(geometry())
  await settle()
  expect(topOf(reading.id)).toBe(reading.top)
  expect(geometry().distance).toBeGreaterThan(200)
})

test("a reader who wheels up from the end is not pulled back when a reply arrives", async () => {
  show(ROWS)
  await settle()
  await userEvent.wheel(scroller(), { delta: { y: -300 } })
  await expect.poll(() => geometry().distance).toBeGreaterThan(200)
  await settle()
  const reading = firstFullyVisible(geometry())
  show(rowsBetween(0, 304))
  await settle()
  expect(topOf(reading.id)).toBe(reading.top)
})

test("replies arriving while the reader is at the end keep the end in view", async () => {
  show(ROWS)
  await settle()
  for (let count = 301; count <= 306; count += 1) {
    show(rowsBetween(0, count))
    await settle()
    expect(geometry().distance).toBeLessThanOrEqual(1)
    expect(topOf(`row-${count - 1}`)).not.toBeNull()
  }
})

test("jumping to the end after a sub-pixel correction leaves no offset on the content", async () => {
  await readFromEnd(ROWS, 1600)
  growLate(cutByTop(geometry()).id)
  await settle()
  jumpToEnd()
  await settle()
  const end = geometry()
  expect(end.distance).toBeLessThanOrEqual(1)
  expect(end.contentOffset).toBe(0)
})
