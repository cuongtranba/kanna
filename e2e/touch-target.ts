import { expect, type Locator } from "@playwright/test"

export interface HitArea {
  left: number
  right: number
  top: number
  bottom: number
}

export async function hitAreaOf(target: Locator): Promise<HitArea> {
  return await target.evaluate((element) => {
    const own = element.getBoundingClientRect()
    const label = element.closest("label")
    const outer = label === null ? own : label.getBoundingClientRect()
    const box = { left: Math.min(own.left, outer.left), right: Math.max(own.right, outer.right), top: Math.min(own.top, outer.top), bottom: Math.max(own.bottom, outer.bottom) }
    const after = getComputedStyle(element, "::after")
    if (after.position !== "absolute") return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
    const width = Math.max(parseFloat(after.width) || 0, parseFloat(after.minWidth) || 0)
    const height = parseFloat(after.height) || 0
    const [shiftX = "0px", shiftY = "0px"] = after.translate === "none" ? [] : after.translate.split(" ")
    const along = (value: string, size: number) => value.endsWith("%") ? (parseFloat(value) / 100) * size : parseFloat(value) || 0
    const left = own.left + element.clientLeft + (parseFloat(after.left) || 0) + along(shiftX, width)
    const top = own.top + element.clientTop + (parseFloat(after.top) || 0) + along(shiftY, height)
    return { left: Math.min(left, box.left), right: Math.max(left + width, box.right), top: Math.min(top, box.top), bottom: Math.max(top + height, box.bottom) }
  })
}

export async function tapsLandOnItsEdges(target: Locator): Promise<HitArea> {
  const area = await hitAreaOf(target)
  const midX = (area.left + area.right) / 2
  const midY = (area.top + area.bottom) / 2
  const edges = [[area.left + 1, midY], [area.right - 1, midY], [midX, area.top + 1], [midX, area.bottom - 1]]
  for (const [x, y] of edges) {
    const missed = await target.evaluate((element, point) => {
      const found = document.elementFromPoint(point.x, point.y)
      const label = element.closest("label")
      if (found !== null && (found === element || element.contains(found) || (label !== null && label.contains(found)))) return null
      return found === null ? "nothing" : `${found.tagName.toLowerCase()} ${found.getAttribute("aria-label") ?? found.textContent?.slice(0, 40) ?? ""}`
    }, { x, y })
    expect(missed, `tap at ${Math.round(x)},${Math.round(y)}`).toBeNull()
  }
  return area
}

export async function takesTapsAtEdges(target: Locator): Promise<HitArea> {
  const area = await tapsLandOnItsEdges(target)
  expect(area.right - area.left).toBeGreaterThanOrEqual(44)
  expect(area.bottom - area.top).toBeGreaterThanOrEqual(44)
  return area
}
