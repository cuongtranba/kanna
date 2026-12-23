
import type { DomPort, ComputedStyleLike, FocusReturnTarget } from "#client/ports/domPort.ts"
import { TYPEAHEAD_MENU_ATTRIBUTE } from "#client/lib/typeaheadMenuAttribute.ts"
import { DRAWER_ATTRIBUTE, DRAWER_OPENER_ATTRIBUTE, PANE_ATTRIBUTE } from "#client/lib/viewport.ts"
import { FOCUS_FALLBACK_IGNORE_ATTRIBUTE, FOCUS_IDENTITY_ATTRIBUTE } from "#client/lib/focusOverlay.ts"

const POINTER_INVOKER_SELECTOR = "button,a[href],input,select,textarea,summary,[role=button],[tabindex]"
let pointerPress: { element: HTMLElement | null; focusedBefore: Element | null; clicked: boolean } | null = null
let drawerInvoker: HTMLElement | null = null
let activatedThisTurn: HTMLElement | null = null

if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (event) => {
    const target = event.target instanceof Element ? event.target.closest(POINTER_INVOKER_SELECTOR) : null
    pointerPress = { element: target instanceof HTMLElement ? target : null, focusedBefore: document.activeElement, clicked: false }
  }, true)
  document.addEventListener("click", (event) => {
    const press = pointerPress
    if (press === null || press.element === null || !(event.target instanceof Node) || !press.element.contains(event.target)) return
    press.clicked = true
    setTimeout(() => {
      if (pointerPress === press) pointerPress = null
    }, 0)
  }, true)
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null
    const opener = target?.closest(`[${DRAWER_OPENER_ATTRIBUTE}]`)
    if (opener instanceof HTMLElement) drawerInvoker = opener
    const activated = target?.closest(POINTER_INVOKER_SELECTOR)
    if (!(activated instanceof HTMLElement)) return
    activatedThisTurn = activated
    setTimeout(() => {
      if (activatedThisTurn === activated) activatedThisTurn = null
    }, 0)
  }, true)
  for (const type of ["keydown", "pointercancel"]) {
    document.addEventListener(type, () => {
      pointerPress = null
    }, true)
  }
}

function canTakeFocus(element: Element): element is HTMLElement {
  return element instanceof HTMLElement
    && element.isConnected
    && element.getClientRects().length > 0
    && element.closest("[inert]") === null
    && !element.matches(":disabled,[aria-disabled='true']")
    && getComputedStyle(element).visibility !== "hidden"
}

function focusIfAble(element: Element): boolean {
  if (!canTakeFocus(element)) return false
  element.focus()
  return document.activeElement === element
}

function stillOwnedBy(target: FocusReturnTarget): boolean {
  return target.element.getAttribute(FOCUS_IDENTITY_ATTRIBUTE) === target.identity
}

function describeFocusTarget(element: HTMLElement): FocusReturnTarget {
  return { element, identity: element.getAttribute(FOCUS_IDENTITY_ATTRIBUTE), inDrawer: element.closest(`[${DRAWER_ATTRIBUTE}]`) !== null }
}

function sameIdentity(target: FocusReturnTarget, within: string): HTMLElement[] {
  if (target.identity === null) return []
  return [...document.querySelectorAll(`${within}[${FOCUS_IDENTITY_ATTRIBUTE}="${CSS.escape(target.identity)}"]`)]
    .filter((element): element is HTMLElement => element !== target.element && element instanceof HTMLElement && element.closest(`[${FOCUS_FALLBACK_IGNORE_ATTRIBUTE}]`) === null)
}

function focusStandIn(target: FocusReturnTarget): boolean {
  const standIns = sameIdentity(target, "").filter(canTakeFocus)
  const [only] = standIns
  return standIns.length === 1 && only !== undefined && focusIfAble(only)
}

function livesInDrawer(target: FocusReturnTarget): boolean {
  if (target.element.isConnected) return target.element.closest(`[${DRAWER_ATTRIBUTE}]`) !== null
  return target.inDrawer || sameIdentity(target, `[${DRAWER_ATTRIBUTE}] `).length > 0
}

function onlyVisibleOpener(scope: ParentNode): HTMLElement | null {
  const [only, ...others] = [...scope.querySelectorAll(`[${DRAWER_OPENER_ATTRIBUTE}]`)].filter(canTakeFocus)
  return only !== undefined && others.length === 0 ? only : null
}

function drawerOpener(): HTMLElement | null {
  const invoker = drawerInvoker
  if (invoker !== null && invoker.matches(`[${DRAWER_OPENER_ATTRIBUTE}]`) && canTakeFocus(invoker)) return invoker
  const pane = invoker?.isConnected ? invoker.closest(`[${PANE_ATTRIBUTE}]`) : null
  return (pane === null ? null : onlyVisibleOpener(pane)) ?? onlyVisibleOpener(document)
}

function focusDrawerOpenerFor(target: FocusReturnTarget): boolean {
  if (!livesInDrawer(target)) return false
  const opener = drawerOpener()
  return opener !== null && focusIfAble(opener)
}

declare global {
  interface Navigator {
    readonly standalone?: boolean
  }
}

let measureContext: CanvasRenderingContext2D | null = null

export const domAdapter: DomPort = {
  getTitle(): string {
    return document.title
  },
  setTitle(title: string): void {
    document.title = title
  },

  getVisibilityState(): DocumentVisibilityState {
    return document.visibilityState
  },
  hasFocus(): boolean {
    return document.hasFocus()
  },

  getHref(): string {
    return window.location.href
  },
  getPathname(): string {
    return window.location.pathname
  },
  getSearch(): string {
    return window.location.search
  },
  reload(): void {
    window.location.reload()
  },

  getUserAgent(): string {
    return navigator.userAgent
  },

  getInnerWidth(): number {
    return window.innerWidth
  },

  getInnerHeight(): number {
    return window.innerHeight
  },

  setBodyStyle(property: string, value: string): void {
    document.body.style.setProperty(property, value)
  },

  getBodyStyle(property: string): string {
    return document.body.style.getPropertyValue(property)
  },

  addWindowListener<K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
  ): () => void {
    window.addEventListener(type, handler)
    return () => {
      window.removeEventListener(type, handler)
    }
  },

  addDocumentListener<K extends keyof DocumentEventMap>(
    type: K,
    handler: (event: DocumentEventMap[K]) => void,
  ): () => void {
    document.addEventListener(type, handler)
    return () => {
      document.removeEventListener(type, handler)
    }
  },

  setHref(href: string): void {
    window.location.href = href
  },

  addServiceWorkerMessageListener(handler: (event: MessageEvent) => void): () => void {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return () => { }
    }
    navigator.serviceWorker.addEventListener("message", handler)
    return () => {
      navigator.serviceWorker.removeEventListener("message", handler)
    }
  },

  getActiveElement(): Element | null {
    return document.activeElement
  },

  takeInvoker(): FocusReturnTarget | null {
    const press = pointerPress
    pointerPress = null
    const active = document.activeElement
    const focused = active instanceof HTMLElement && active !== document.body ? active : null
    const pressed = press?.clicked && press.element?.isConnected ? press.element : null
    const focusStayedPut = press !== null && active === press.focusedBefore
    const invoker = pressed !== null && (focusStayedPut || focused === null) ? pressed : focused
    return invoker === null ? null : describeFocusTarget(invoker)
  },

  noteDrawerOpened(focusedBefore: Element | null): void {
    const invoker = activatedThisTurn ?? focusedBefore
    drawerInvoker = invoker instanceof HTMLElement && invoker.closest(`[${DRAWER_ATTRIBUTE}]`) === null ? invoker : null
  },

  focusVisibleDrawerOpener(): void {
    drawerOpener()?.focus()
  },

  returnFocus(preferred: ReadonlyArray<FocusReturnTarget | HTMLElement | null | undefined>): boolean {
    const targets = preferred.flatMap((target) => {
      if (target instanceof HTMLElement) return [describeFocusTarget(target)]
      return target ? [target] : []
    })
    return targets.some((target) => stillOwnedBy(target) && focusIfAble(target.element))
      || targets.some(focusStandIn)
      || targets.some(focusDrawerOpenerFor)
  },

  getSelection(): Selection | null {
    return window.getSelection()
  },

  hasFocusOverlay(): boolean {
    return Boolean(document.querySelector("[data-focus-fallback-ignore][data-state='open']"))
  },

  addWindowCaptureListener<K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
  ): () => void {
    window.addEventListener(type, handler, true)
    return () => {
      window.removeEventListener(type, handler, true)
    }
  },

  addWindowCustomListener(type: string, handler: () => void): () => void {
    window.addEventListener(type, handler)
    return () => {
      window.removeEventListener(type, handler)
    }
  },

  getOrigin(): string {
    return window.location.origin
  },

  upsertHeadMeta(name: string, content: string): void {
    let tag = document.head.querySelector(`meta[name="${name}"]`)
    if (!tag) {
      tag = document.createElement("meta")
      tag.setAttribute("name", name)
      document.head.appendChild(tag)
    }
    tag.setAttribute("content", content)
  },

  getComputedBackgroundColor(): string {
    return (
      getComputedStyle(document.body).backgroundColor ||
      getComputedStyle(document.documentElement).backgroundColor
    )
  },

  setDocumentElementColorScheme(scheme: "light" | "dark"): void {
    document.documentElement.style.colorScheme = scheme
  },

  setDocumentElementStyleProperty(property: string, value: string): void {
    document.documentElement.style.setProperty(property, value)
  },

  toggleDocumentElementClass(className: string, force: boolean): void {
    document.documentElement.classList.toggle(className, force)
  },

  matchesMediaQuery(query: string): boolean {
    return window.matchMedia(query).matches
  },

  addMediaQueryListener(query: string, handler: (matches: boolean) => void): () => void {
    const mq = window.matchMedia(query)
    const wrappedHandler = (event: MediaQueryListEvent) => {
      handler(event.matches)
    }
    if (mq.addEventListener) {
      mq.addEventListener("change", wrappedHandler)
      return () => mq.removeEventListener("change", wrappedHandler)
    }
    const legacyHandler = () => {
      handler(mq.matches)
    }
    mq.addListener(legacyHandler)
    return () => mq.removeListener(legacyHandler)
  },

  addWindowListenerWithOptions<K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
    options: AddEventListenerOptions,
  ): () => void {
    window.addEventListener(type, handler, options)
    return () => {
      window.removeEventListener(type, handler, options)
    }
  },

  isWebShareSupported(): boolean {
    return "share" in navigator && typeof navigator.share === "function"
  },

  async webShare(data: { title?: string; url?: string }): Promise<void> {
    await navigator.share(data)
  },

  resolveUrl(path: string): string {
    return new URL(path, document.baseURI || window.location.href).toString()
  },

  triggerDownload(url: string, filename: string): void {
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = filename
    anchor.rel = "noopener"
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  },

  getCssVar(name: string, fallback: string): string {
    if (typeof document === "undefined") return fallback
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    return value || fallback
  },

  measureTextWidth(text: string, font: string): number | null {
    if (typeof document === "undefined") return null
    measureContext ??= document.createElement("canvas").getContext("2d")
    if (!measureContext) return null
    measureContext.font = font
    return measureContext.measureText(text).width
  },

  async whenFontsReady(): Promise<void> {
    if (typeof document === "undefined" || !("fonts" in document)) return
    await document.fonts.ready
  },

  getComputedStyle(element: Element): ComputedStyleLike {
    return window.getComputedStyle(element)
  },

  openWindow(url: string, target: string, features: string): void {
    window.open(url, target, features)
  },

  dispatchContextMenuEvent(target: EventTarget, clientX: number, clientY: number): void {
    target.dispatchEvent(new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY,
      view: window,
    }))
  },

  isTouchDevice(): boolean {
    if (typeof window === "undefined") return false
    if ("ontouchstart" in window) return true
    return (navigator?.maxTouchPoints ?? 0) > 0
  },

  isIOSStandalone(): boolean {
    if (typeof navigator === "undefined") return false
    return navigator.standalone === true
  },

  hasTypeaheadMenuOpen(): boolean {
    return document.querySelector(`[${TYPEAHEAD_MENU_ATTRIBUTE}]`) != null
  },

  getBodyElement(): Element {
    return document.body
  },

  confirmDialog(message: string): boolean {
    return window.confirm(message)
  },

  dispatchCustomWindowEvent(type: string): void {
    window.dispatchEvent(new Event(type))
  },

  createElement<K extends keyof HTMLElementTagNameMap>(tagName: K): HTMLElementTagNameMap[K] {
    return document.createElement(tagName)
  },
}
