import type { LinePoint, LogModel } from "#e2e/research/gpu-rendering/lab/log/model.ts"

export interface SurfaceInput {
  place(): void
  focus(): void
}

interface InputOptions {
  model: LogModel
  change(act: () => void): void
  onLink(href: string): void
  onInput?: (text: string) => void
}

const FIELD_STYLE = "position:absolute;z-index:1;top:0;margin:0;padding:0;border:0;outline:0;background:transparent;resize:none;overflow:hidden;white-space:pre;pointer-events:none"
const THUMB_STYLE = "position:absolute;z-index:1;top:0;right:2px;width:8px;border-radius:4px;opacity:0.4;touch-action:none"
const MINIMUM_THUMB_PX = 24

export function bindInput(root: HTMLElement, { model, change, onLink, onInput }: InputOptions): SurfaceInput {
  const field = document.createElement("textarea")
  field.style.cssText = FIELD_STYLE
  field.setAttribute("aria-label", onInput ? "Terminal input" : "Log")
  field.readOnly = !onInput
  field.rows = 1
  field.spellcheck = false
  field.autocapitalize = "off"
  const thumb = document.createElement("div")
  thumb.style.cssText = THUMB_STYLE
  root.append(field, thumb)

  const lineHeight = () => { const { lineHeight: device, dpr } = model.frame().viewport; return device / dpr }
  const pageHeight = () => root.clientHeight
  const scrollBy = (delta: number) => change(() => model.scrollTo(model.scrollTop + delta))
  const at = (event: MouseEvent) => {
    const box = root.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  const hit = (event: MouseEvent) => { const { x, y } = at(event); return model.hit(x, y) }

  let drag: { anchor: LinePoint; x: number; y: number; moved: boolean; mode: "select" | "pan" | "thumb" } | null = null

  root.addEventListener("wheel", (event) => {
    event.preventDefault()
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? lineHeight() : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? pageHeight() : 1
    scrollBy(event.deltaY * unit)
  }, { passive: false })

  root.addEventListener("mousedown", (event) => event.preventDefault())
  root.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return
    root.setPointerCapture(event.pointerId)
    const mode = event.target === thumb ? "thumb" : event.pointerType === "touch" ? "pan" : "select"
    drag = { anchor: hit(event).point, ...at(event), moved: false, mode }
    field.focus({ preventScroll: true })
  })
  root.addEventListener("pointermove", (event) => {
    if (!drag) {
      root.style.cursor = hit(event).href === undefined ? "" : "pointer"
      return
    }
    const { x, y } = at(event)
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 3) return
    drag.moved = true
    if (drag.mode === "select") {
      const { anchor } = drag
      const beyond = Math.min(0, y) + Math.max(0, y - pageHeight())
      change(() => {
        model.scrollTo(model.scrollTop + beyond)
        model.select(anchor, model.hit(x, Math.min(pageHeight() - 1, Math.max(0, y))).point)
      })
      return
    }
    scrollBy(drag.mode === "pan" ? drag.y - y : ((y - drag.y) * model.contentHeight) / pageHeight())
    drag.y = y
  })
  root.addEventListener("pointercancel", () => { drag = null })

  root.addEventListener("click", (event) => {
    const moved = drag?.moved ?? false
    drag = null
    event.preventDefault()
    if (moved) return
    const anchor = event.target instanceof Element ? event.target.closest("a") : null
    const href = anchor?.href ?? hit(event).href
    if (href !== undefined) onLink(href)
    else change(() => model.clearSelection())
  })

  root.addEventListener("keydown", (event) => {
    if (event.isComposing) return
    if (event.key.toLowerCase() === "a" && (event.metaKey || event.ctrlKey)) change(() => model.selectAll())
    else {
      const target = {
        ArrowUp: model.scrollTop - lineHeight(),
        ArrowDown: model.scrollTop + lineHeight(),
        PageUp: model.scrollTop - pageHeight() + lineHeight(),
        PageDown: model.scrollTop + pageHeight() - lineHeight(),
        Home: 0,
        End: model.contentHeight,
      }[event.key]
      if (target === undefined) return
      change(() => model.scrollTo(target))
    }
    event.preventDefault()
  })

  root.addEventListener("copy", (event) => {
    const text = model.copyText()
    if (text === "") return
    event.clipboardData?.setData("text/plain", text)
    event.preventDefault()
  })

  const flush = () => {
    const text = field.value
    field.value = ""
    if (text !== "") onInput?.(text)
  }
  field.addEventListener("input", (event) => { if (!(event instanceof InputEvent && event.isComposing)) flush() })
  field.addEventListener("compositionend", flush)
  field.addEventListener("focus", () => { root.style.outline = `1px solid ${field.style.color}` })
  field.addEventListener("blur", () => { root.style.outline = "" })

  return {
    place() {
      const { font, dpr, theme, height } = model.frame().viewport
      const tail = model.tail()
      const isRowFull = tail.x + (model.frame().viewport.cellWidth / dpr) > root.clientWidth
      const cursor = isRowFull ? { x: 0, y: tail.y + lineHeight() } : tail
      field.style.font = font
      field.style.color = theme.foreground
      field.style.lineHeight = field.style.height = `${lineHeight()}px`
      field.style.width = `calc(100% - ${cursor.x}px)`
      field.style.transform = `translate(${cursor.x}px, ${Math.min(cursor.y, height / dpr - lineHeight())}px)`
      const page = height / dpr
      const size = Math.max(MINIMUM_THUMB_PX, (page * page) / model.contentHeight)
      thumb.style.background = theme.foreground
      thumb.style.display = model.contentHeight > page ? "" : "none"
      thumb.style.height = `${size}px`
      thumb.style.transform = `translateY(${((page - size) * model.scrollTop) / Math.max(1, model.contentHeight - page)}px)`
    },
    focus: () => field.focus({ preventScroll: true }),
  }
}
