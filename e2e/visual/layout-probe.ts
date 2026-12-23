import type { LayoutReport } from "#e2e/visual/matrix.ts"

export function inspectLayout(): LayoutReport {
  const CONTROLS = "a[href],button,input,select,textarea,[role=button],[role=tab],[role=combobox],[role=link],[role=menuitem]"
  const ACTIONS = CONTROLS + ",summary,[role=option],[role=checkbox],[role=switch],[role=radio],[role=menuitemcheckbox],[role=menuitemradio]"
  interface Box {
    left: number
    top: number
    right: number
    bottom: number
  }
  const round = (v: number) => Math.round(v * 10) / 10
  const boxOf = (r: DOMRect): Box => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })
  const format = (b: Box) => [b.left, b.top, b.right - b.left, b.bottom - b.top].map(round).join(",")
  const describe = (el: Element) => {
    const label = el.getAttribute("aria-label") ?? (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40)
    return el.tagName.toLowerCase() + "[" + label + "] " + format(boxOf(el.getBoundingClientRect()))
  }
  const visibleStyle = (el: Element) => {
    if (el.closest("[inert]") || getComputedStyle(el).visibility === "hidden") return false
    for (let node: Element | null = el; node; node = node.parentElement) if (Number(getComputedStyle(node).opacity) === 0) return false
    return true
  }
  const shown = (el: Element) => {
    if (el.closest("[inert],[aria-hidden='true']")) return false
    const r = el.getBoundingClientRect()
    return r.width > 1 && r.height > 1 && visibleStyle(el)
  }
  const clips = (value: string) => value !== "visible"
  const scrolls = (value: string) => value === "auto" || value === "scroll"
  const clippingAncestors = (el: Element) => {
    const out: Element[] = []
    let position = getComputedStyle(el).position
    let containingBlock: Element | null = position === "absolute" && el instanceof HTMLElement ? el.offsetParent : null
    let fixed = position === "fixed"
    for (let parent = el.parentElement; parent && parent !== document.body && parent !== document.documentElement; parent = parent.parentElement) {
      const style = getComputedStyle(parent)
      if (fixed) {
        if (style.transform === "none" && style.filter === "none" && !style.contain.includes("paint")) continue
        fixed = false
      }
      if (containingBlock) {
        if (parent !== containingBlock) continue
        containingBlock = null
      }
      if (clips(style.overflowX) || clips(style.overflowY)) out.push(parent)
      position = style.position
      if (position === "absolute") containingBlock = parent.offsetParent
      else if (position === "fixed") fixed = true
    }
    return out
  }
  const paddingBox = (el: Element): Box => {
    const r = el.getBoundingClientRect()
    const left = r.left + el.clientLeft
    const top = r.top + el.clientTop
    return { left, top, right: left + el.clientWidth, bottom: top + el.clientHeight }
  }
  const viewportBox: Box = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
  const inside = (inner: Box, outer: Box) => inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5 && inner.top >= outer.top - 0.5 && inner.bottom <= outer.bottom + 0.5
  const intersect = (a: Box, b: Box): Box | null => {
    const out = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) }
    return out.right - out.left > 0 && out.bottom - out.top > 0 ? out : null
  }
  const visibleBox = (el: Element, box: Box, clipsSelf = false): Box | null => {
    let current: Box | null = intersect(box, viewportBox)
    const own = getComputedStyle(el)
    const chain = clipsSelf && (clips(own.overflowX) || clips(own.overflowY)) ? [el, ...clippingAncestors(el)] : clippingAncestors(el)
    for (const parent of chain) {
      if (!current) return null
      const style = getComputedStyle(parent)
      const p = paddingBox(parent)
      current = intersect(current, { left: clips(style.overflowX) ? p.left : -Infinity, right: clips(style.overflowX) ? p.right : Infinity, top: clips(style.overflowY) ? p.top : -Infinity, bottom: clips(style.overflowY) ? p.bottom : Infinity })
    }
    return current
  }
  const clippedOnAxis = (start: number, end: number, boxStart: number, boxEnd: number, overflow: string, scrollOffset: number, scrollSize: number): [boolean, number, number] => {
    if (!clips(overflow) || (start >= boxStart - 0.5 && end <= boxEnd + 0.5)) return [false, start, end]
    if (!scrolls(overflow)) return [true, start, end]
    const contentStart = boxStart - scrollOffset
    if (start < contentStart - 0.5 || end > contentStart + scrollSize + 0.5) return [true, start, end]
    const size = end - start
    if (size >= boxEnd - boxStart) return [false, boxStart, boxEnd]
    const shifted = Math.min(Math.max(start, boxStart), boxEnd - size)
    return [false, shifted, shifted + size]
  }
  const isClipped = (el: Element) => {
    let b = boxOf(el.getBoundingClientRect())
    for (const parent of clippingAncestors(el)) {
      const style = getComputedStyle(parent)
      const p = paddingBox(parent)
      const [cutX, left, right] = clippedOnAxis(b.left, b.right, p.left, p.right, style.overflowX, parent.scrollLeft, parent.scrollWidth)
      const [cutY, top, bottom] = clippedOnAxis(b.top, b.bottom, p.top, p.bottom, style.overflowY, parent.scrollTop, parent.scrollHeight)
      if (cutX || cutY) return true
      b = { left, right, top, bottom }
    }
    return false
  }
  const ownsLabel = (top: Element, el: Element) => {
    const label = top.closest("label")
    return label !== null && label.control === el
  }
  const pageOutsideUnreachable = getComputedStyle(document.body).pointerEvents === "none"
  const MODALS = "[aria-modal='true'], aside[data-sidebar='open'][role=dialog]" + (pageOutsideUnreachable ? ", [role=dialog]" : "")
  const modal = [...document.querySelectorAll(MODALS)].filter((el) => el.closest("[aria-hidden='true'],[inert]") === null && el.getClientRects().length > 0).at(-1) ?? null
  const accessibleName = (el: Element) => el.getAttribute("aria-label") ?? (el.getAttribute("aria-labelledby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ").replace(/\s+/g, " ").trim()
  const inScope = (el: Element) => !modal || modal.contains(el)
  const controls = [...document.querySelectorAll(CONTROLS)].filter(shown)
  const scroller = document.scrollingElement ?? document.documentElement
  const offscreen = controls.filter((el) => {
    const r = el.getBoundingClientRect()
    return r.left < -0.5 || r.right > innerWidth + 0.5
  })
  const clipped = controls.filter(isClipped)
  const hitElsewhere = (el: Element, v: Box) => {
    const w = v.right - v.left
    const h = v.bottom - v.top
    const points: Array<[number, number]> = [[v.left + w / 2, v.top + h / 2], [v.left + w / 4, v.top + h / 4], [v.left + (3 * w) / 4, v.top + h / 4], [v.left + w / 4, v.top + (3 * h) / 4], [v.left + (3 * w) / 4, v.top + (3 * h) / 4]]
    return points.some(([x, y]) => {
      const top = document.elementFromPoint(x, y)
      return top === null || (!el.contains(top) && !ownsLabel(top, el))
    })
  }
  const actionable = (el: Element) => !el.matches(":disabled,[aria-disabled='true']")
  const covered = controls.filter((el) => {
    if (!inScope(el) || !actionable(el)) return false
    const v = visibleBox(el, boxOf(el.getBoundingClientRect()))
    return v !== null && hitElsewhere(el, v)
  })
  const viewportStyle = getComputedStyle(document.documentElement).overflowY === "visible" ? getComputedStyle(document.body) : getComputedStyle(document.documentElement)
  const userScrolls = (el: Element, axis: "x" | "y") => {
    const style = el === scroller ? viewportStyle : getComputedStyle(el)
    const overflow = axis === "x" ? style.overflowX : style.overflowY
    return el === scroller ? overflow !== "hidden" && overflow !== "clip" : scrolls(overflow)
  }
  const scrollState = [scroller, ...document.querySelectorAll("*")].filter((el) => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth).map((el) => ({ el, top: el.scrollTop, left: el.scrollLeft }))
  const unreachable: string[] = []
  for (const el of modal ? [...modal.querySelectorAll(ACTIONS)].filter((c) => shown(c) && actionable(c)) : []) {
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" })
    for (const s of scrollState) {
      if (!userScrolls(s.el, "y")) s.el.scrollTop = s.top
      if (!userScrolls(s.el, "x")) s.el.scrollLeft = s.left
    }
    const r = boxOf(el.getBoundingClientRect())
    const v = visibleBox(el, r)
    if (isClipped(el) || v === null || !inside(r, v) || hitElsewhere(el, v)) unreachable.push(describe(el))
  }
  for (const s of scrollState) {
    s.el.scrollTop = s.top
    s.el.scrollLeft = s.left
  }
  interface Ink {
    owner: Element
    node: Node
    label: string
    box: Box
  }
  const inks: Ink[] = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? "").replace(/\s+/g, " ").trim()
    const owner = node.parentElement
    if (!text || !owner || !inScope(owner) || !visibleStyle(owner) || getComputedStyle(owner).color === "rgba(0, 0, 0, 0)") continue
    const range = document.createRange()
    range.selectNodeContents(node)
    const lineHeight = Number.parseFloat(getComputedStyle(owner).lineHeight)
    for (const rect of range.getClientRects()) {
      if (rect.width <= 1 || rect.height <= 1) continue
      const inset = Number.isFinite(lineHeight) && lineHeight < rect.height ? (rect.height - lineHeight) / 2 : 0
      const box = visibleBox(owner, { left: rect.left, right: rect.right, top: rect.top + inset, bottom: rect.bottom - inset }, true)
      if (box) inks.push({ owner, node, label: "text[" + text.slice(0, 30) + "]", box })
    }
  }
  for (const icon of document.querySelectorAll("svg,img,[role=img]")) {
    if (icon.parentElement?.closest("svg") || !inScope(icon) || !visibleStyle(icon)) continue
    const rect = icon.getBoundingClientRect()
    if (rect.width <= 1 || rect.height <= 1) continue
    const box = visibleBox(icon, boxOf(rect))
    if (box) inks.push({ owner: icon, node: icon, label: icon.tagName.toLowerCase() + "[" + (icon.getAttribute("aria-label") ?? "") + "]", box })
  }
  const sameControl = (a: Ink, b: Ink) => {
    const control = a.owner.closest(CONTROLS)
    return control !== null && control === b.owner.closest(CONTROLS)
  }
  const composed = (a: Ink, b: Ink) => sameControl(a, b) && (inside(a.box, b.box) || inside(b.box, a.box))
  const related = (a: Ink, b: Ink) => a.node === b.node || a.owner.contains(b.node) || b.owner.contains(a.node) || composed(a, b)
  const overlapping: string[] = []
  for (let i = 0; i < inks.length; i++) {
    for (let j = i + 1; j < inks.length; j++) {
      const a = inks[i]
      const b = inks[j]
      if (!a || !b || related(a, b)) continue
      const both = intersect(a.box, b.box)
      if (!both || both.right - both.left < 1.5 || both.bottom - both.top < 1.5) continue
      overlapping.push(a.label + " " + format(a.box) + " overlaps " + b.label + " " + format(b.box))
    }
  }
  return {
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    horizontalOverflow: scroller.scrollWidth > scroller.clientWidth ? { scrollWidth: scroller.scrollWidth, clientWidth: scroller.clientWidth } : null,
    offscreenControls: offscreen.map(describe),
    clippedControls: clipped.map(describe),
    coveredControls: covered.map(describe),
    unreachableControls: unreachable,
    modalScope: modal ? (modal.getAttribute("role") ?? modal.tagName.toLowerCase()) + "[" + accessibleName(modal) + "]" : null,
    overlappingContent: overlapping,
  }
}
