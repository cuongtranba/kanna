import { afterEach, expect, test } from "vite-plus/test"
import { commands } from "vite-plus/test/browser"
import "#e2e/visual/matrix.ts"

const RING = "<style>#target{position:absolute;left:0;top:0;width:120px;height:36px;border:0;background:#eeeeee;outline:none}#target:focus{outline:2px solid #ba4064;outline-offset:2px}</style>"

function focusIn(html: string): HTMLElement {
  document.documentElement.style.margin = "0"
  document.body.style.margin = "0"
  document.body.innerHTML = RING + html
  const target = document.getElementById("target")
  if (!target) throw new Error("no #target")
  target.focus()
  expect(getComputedStyle(target).outlineStyle).toBe("solid")
  return target
}

afterEach(() => {
  document.body.replaceChildren()
})

test("a ring drawn in full on every side passes", async () => {
  focusIn('<div style="position:absolute;left:40px;top:40px"><button id="target">Open</button></div>')
  expect(await commands.focusRingPaint()).toEqual([])
})

test("a ring the computed style still declares but an overflow-hidden ancestor clips away is reported on every side", async () => {
  focusIn('<div style="position:absolute;left:40px;top:40px;width:120px;height:36px;overflow:hidden"><button id="target">Open</button></div>')
  expect(await commands.focusRingPaint()).toEqual(["top 0/120", "bottom 0/120", "left 0/36", "right 0/36"])
})

test("a ring clipped only on its right side is reported on that side alone", async () => {
  focusIn('<div style="position:absolute;left:30px;top:30px;width:130px;height:56px;overflow:hidden"><button id="target" style="left:10px;top:10px">Open</button></div>')
  expect(await commands.focusRingPaint()).toEqual(["right 0/36"])
})

test("a ring covered by a later opaque layer is reported", async () => {
  focusIn('<div style="position:absolute;left:40px;top:40px"><button id="target">Open</button></div><div style="position:absolute;left:30px;top:30px;width:140px;height:56px;background:white"></div>')
  expect(await commands.focusRingPaint()).toEqual(["top 0/120", "bottom 0/120", "left 0/36", "right 0/36"])
})

test("a focus change weaker than 3:1 against the unfocused pixels, here a clip that only removes a light border, is reported even though the outline is declared", async () => {
  document.documentElement.style.margin = "0"
  document.body.style.margin = "0"
  document.body.innerHTML = '<style>#target{position:absolute;left:40px;top:40px;width:300px;padding:11px;border:1px solid #dedce1;border-radius:9px;font:14px/20px sans-serif;outline:none}#target:focus{outline:2px solid #ba4064;outline-offset:-2px;clip-path:inset(2px)}</style><input id="target" aria-label="Search">'
  const target = document.getElementById("target")
  target?.focus()
  expect(target ? getComputedStyle(target).outlineStyle : "").toBe("solid")
  expect(await commands.focusRingPaint()).toEqual(["top 0/306", "bottom 0/306", "left 0/26", "right 0/26"])
})

test("a ring inside an ancestor faded to opacity 0 is reported", async () => {
  focusIn('<div style="position:absolute;left:40px;top:40px;opacity:0"><button id="target">Open</button></div>')
  expect(await commands.focusRingPaint()).toEqual(["top 0/120", "bottom 0/120", "left 0/36", "right 0/36"])
})
