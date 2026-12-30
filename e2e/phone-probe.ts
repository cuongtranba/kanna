export interface PhoneReport {
  smallText: string[]
  cutText: string[]
  wrappedLabels: string[]
  crushedColumns: string[]
}

export function inspectPhone(): PhoneReport {
  const round = (value: number) => Math.round(value * 10) / 10
  const label = (el: Element) => (el.getAttribute("aria-label") ?? (el.textContent ?? "").replace(/\s+/g, " ").trim()).slice(0, 50)
  const describe = (el: Element) => {
    const box = el.getBoundingClientRect()
    return el.tagName.toLowerCase() + "[" + label(el) + "] " + [box.left, box.top, box.width, box.height].map(round).join(",")
  }
  const shown = (el: Element) => {
    if (el.closest("[inert],[aria-hidden='true']")) return false
    const box = el.getBoundingClientRect()
    if (box.width <= 1 || box.height <= 1 || box.bottom < 0 || box.top > innerHeight) return false
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) return false
    }
    return true
  }
  const scrollsSideways = (el: Element) => {
    const overflow = getComputedStyle(el).overflowX
    return overflow === "auto" || overflow === "scroll"
  }
  const clipsSideways = (el: Element) => {
    const overflow = getComputedStyle(el).overflowX
    return overflow === "hidden" || overflow === "clip"
  }
  const wrapsByDesign = (el: Element, control: Element) => {
    for (let node: Element | null = el; node; node = node.parentElement) {
      if (Number(getComputedStyle(node).webkitLineClamp) > 1) return true
      if (node === control) return false
    }
    return false
  }
  const report: PhoneReport = { smallText: [], cutText: [], wrappedLabels: [], crushedColumns: [] }
  const reported = new Set<Element>()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? "").replace(/\s+/g, " ").trim()
    const owner = node.parentElement
    if (!text || !owner || !shown(owner)) continue
    const size = Number.parseFloat(getComputedStyle(owner).fontSize)
    if (size < 11.9 && !reported.has(owner)) {
      reported.add(owner)
      report.smallText.push(String(round(size)) + "px " + describe(owner))
    }
    const range = document.createRange()
    range.selectNodeContents(node)
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 1 && rect.height > 1)
    if (rects.length === 0) continue
    let marksItsEnd = false
    let clipper: Element | null = null
    for (let chain: Element | null = owner; chain && chain !== document.body; chain = chain.parentElement) {
      const style = getComputedStyle(chain)
      if (style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none") marksItsEnd = true
      if (scrollsSideways(chain)) break
      if (clipsSideways(chain)) {
        clipper = chain
        break
      }
    }
    if (clipper && !marksItsEnd) {
      const box = clipper.getBoundingClientRect()
      const right = Math.max(...rects.map((rect) => rect.right))
      const left = Math.min(...rects.map((rect) => rect.left))
      if (right > box.right + 1.5 || left < box.left - 1.5) report.cutText.push("text[" + text.slice(0, 50) + "] cut by " + describe(clipper))
    }
    const lines = new Set(rects.map((rect) => Math.round(rect.top))).size
    const control = owner.closest("button,[role=tab],[role=button],[role=radio]")
    if (lines > 1 && control && text.length < 40 && !wrapsByDesign(owner, control)) report.wrappedLabels.push(String(lines) + " lines " + describe(control))
    if (lines >= 3 && text.length / lines < 12) report.crushedColumns.push(String(lines) + " lines in " + String(round(owner.getBoundingClientRect().width)) + "px text[" + text.slice(0, 50) + "]")
  }
  return report
}
