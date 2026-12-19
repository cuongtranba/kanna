import { afterEach, expect, test } from "vite-plus/test"
import { inspectLayout } from "../layout-probe"

function mount(html: string): void {
  document.documentElement.style.margin = "0"
  document.body.style.margin = "0"
  document.body.innerHTML = html
}

afterEach(() => {
  document.body.replaceChildren()
  document.body.style.pointerEvents = ""
})

const ICON = '<svg width="16" height="16" viewBox="0 0 16 16"><rect width="16" height="16" fill="currentColor"/></svg>'

test("reports an unlabelled button hidden under another unlabelled button", () => {
  mount('<button id="under" style="position:absolute;left:10px;top:10px;width:80px;height:40px">' + ICON + '</button><button style="position:absolute;left:10px;top:10px;width:80px;height:40px">' + ICON + "</button>")
  expect(inspectLayout().coveredControls).toEqual(["button[] 10,10,80,40"])
})

test("reports a control whose corner is covered even when its centre is free", () => {
  mount('<button aria-label="Attention queue" style="position:absolute;left:10px;top:10px;width:80px;height:40px">A</button><div style="position:absolute;left:50px;top:0;width:60px;height:24px;background:white">Needs you</div>')
  expect(inspectLayout().coveredControls).toEqual(["button[Attention queue] 10,10,80,40"])
})

test("accepts a control covered only by the custom box of its own label", () => {
  mount(
    '<label style="position:absolute;left:10px;top:10px;width:24px;height:24px"><input type="checkbox" style="appearance:none;margin:0;width:24px;height:24px;display:block"><span style="position:absolute;inset:0;background:black"></span></label>' +
      '<input id="by-id" type="checkbox" style="appearance:none;position:absolute;margin:0;left:100px;top:10px;width:24px;height:24px"><label for="by-id" style="position:absolute;left:100px;top:10px;width:24px;height:24px;background:black"></label>',
  )
  expect(inspectLayout().coveredControls).toEqual([])
})

test("reports a control covered by an unrelated label", () => {
  mount('<input id="a" type="checkbox" style="appearance:none;position:absolute;margin:0;left:10px;top:10px;width:24px;height:24px"><label for="b" style="position:absolute;left:10px;top:10px;width:24px;height:24px;background:black"></label><input id="b" type="checkbox" style="position:absolute;left:200px;top:10px">')
  expect(inspectLayout().coveredControls).toEqual(["input[] 10,10,24,24"])
})

test("accepts a control that a scroll container can scroll into view", () => {
  mount('<div style="position:absolute;left:0;top:0;width:200px;height:60px;overflow:auto"><div style="width:600px;height:40px;position:relative"><button style="position:absolute;left:400px;top:0;width:60px;height:30px">Far</button></div></div>')
  expect(inspectLayout().clippedControls).toEqual([])
})

test("reports a control clipped by an outer box even when an inner scroller holds it", () => {
  mount('<div style="position:absolute;left:0;top:0;width:200px;height:60px;overflow:hidden"><div style="width:400px;height:60px;overflow:auto"><div style="width:400px;height:40px;position:relative"><button style="position:absolute;left:300px;top:0;width:60px;height:30px">Cut</button></div></div></div>')
  expect(inspectLayout().clippedControls).toEqual(["button[Cut] 300,0,60,30"])
})

test("reports a control clipped on the x axis when only the y axis scrolls", () => {
  mount('<div style="position:absolute;left:0;top:0;width:200px;height:60px;overflow-x:hidden;overflow-y:auto"><div style="height:200px;position:relative"><button style="position:absolute;left:180px;top:0;width:60px;height:30px">Edge</button></div></div>')
  expect(inspectLayout().clippedControls).toEqual(["button[Edge] 180,0,60,30"])
})

test("reports text that overlaps an icon", () => {
  mount('<div style="position:absolute;left:0;top:0;font:14px/20px sans-serif;white-space:nowrap"><span>Needs you</span></div><span style="position:absolute;left:20px;top:2px;width:16px;height:16px">' + ICON + "</span>")
  expect(inspectLayout().overlappingContent).toHaveLength(1)
})

test("accepts an icon and text laid out side by side in a button", () => {
  mount('<button style="position:absolute;left:0;top:0;display:flex;gap:6px;align-items:center;font:14px/20px sans-serif">' + ICON + "<span>Needs you</span></button>")
  expect(inspectLayout().overlappingContent).toEqual([])
})

test("accepts truncated text whose hidden overflow would reach the next item", () => {
  mount('<div style="position:absolute;left:0;top:0;display:flex;width:200px;font:14px/20px sans-serif"><span style="width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">A very long project name that keeps going</span><span>' + ICON + "</span></div>")
  expect(inspectLayout().overlappingContent).toEqual([])
})

test("ignores icons inside an ancestor faded out to opacity 0", () => {
  mount('<div style="position:absolute;left:0;top:0;width:240px;font:14px/20px sans-serif;white-space:nowrap"><span>Review MCP event delivery</span><div style="position:absolute;left:120px;top:0;opacity:0"><button style="width:20px;height:20px;padding:0;border:0">' + ICON + "</button></div></div>")
  const report = inspectLayout()
  expect(report.overlappingContent).toEqual([])
  expect(report.coveredControls).toEqual([])
})

test("accepts a reading drawn inside the ring icon of its own control", () => {
  mount('<button aria-label="Context window 1% used" style="position:absolute;left:0;top:0;width:36px;height:36px;display:flex;align-items:center;justify-content:center;padding:0;border:0"><span style="position:relative;display:flex;width:24px;height:24px;align-items:center;justify-content:center"><svg viewBox="0 0 24 24" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%"><circle cx="12" cy="12" r="9.75" fill="none" stroke="currentColor" stroke-width="2"/></svg><span style="position:relative;font:12px/16px sans-serif">1</span></span></button>')
  expect(inspectLayout().overlappingContent).toEqual([])
})

test("reports text that runs into the icon of its own control", () => {
  mount('<button style="position:absolute;left:0;top:0;display:flex;align-items:center;padding:0;border:0;font:14px/20px sans-serif">' + ICON + '<span style="margin-left:-8px">Needs you</span></button>')
  expect(inspectLayout().overlappingContent).toHaveLength(1)
})

const PAGE_AND_DIALOG = '<div style="position:absolute;left:0;top:0;font:14px/20px sans-serif;white-space:nowrap">Sessions behind the dialog</div><div role="dialog" style="position:absolute;left:10px;top:4px;font:14px/20px sans-serif;white-space:nowrap;background:white">Needs you</div>'

test("checks only the dialog when the page outside it cannot be reached, as a modal dialog without aria-modal leaves it", () => {
  mount(PAGE_AND_DIALOG)
  document.body.style.pointerEvents = "none"
  expect(inspectLayout().overlappingContent).toEqual([])
})

test("still reports page text running into a dialog that leaves the page reachable", () => {
  mount(PAGE_AND_DIALOG)
  expect(inspectLayout().overlappingContent).toHaveLength(1)
})
