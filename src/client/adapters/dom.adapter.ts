
import type { DomPort, ComputedStyleLike } from "../ports/domPort"
import { TYPEAHEAD_MENU_ATTRIBUTE } from "../lib/typeaheadMenuAttribute"
import { DRAWER_ATTRIBUTE, DRAWER_OPENER_ATTRIBUTE } from "../lib/viewport"
import { FOCUS_FALLBACK_IGNORE_ATTRIBUTE } from "../lib/focusOverlay"

const POINTER_INVOKER_SELECTOR = "button,a[href],input,select,textarea,summary,[role=button],[tabindex]"
let pointerInvoker: HTMLElement | null = null

if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (event) => {
    const target = event.target instanceof Element ? event.target.closest(POINTER_INVOKER_SELECTOR) : null
    pointerInvoker = target instanceof HTMLElement ? target : null
  }, true)
  document.addEventListener("keydown", () => {
    pointerInvoker = null
  }, true)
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

function accessibleName(element: HTMLElement): string {
  return (element.getAttribute("aria-label") ?? element.textContent ?? "").replace(/\s+/g, " ").trim()
}

function focusStandIn(original: HTMLElement): boolean {
  const name = accessibleName(original)
  if (name === "") return false
  return [...document.querySelectorAll(original.tagName)].some((element) =>
    element !== original
    && element instanceof HTMLElement
    && element.closest(`[${FOCUS_FALLBACK_IGNORE_ATTRIBUTE}]`) === null
    && accessibleName(element) === name
    && focusIfAble(element))
}

function livesInDrawer(original: HTMLElement): boolean {
  if (original.isConnected) return original.closest(`[${DRAWER_ATTRIBUTE}]`) !== null
  const name = accessibleName(original)
  return name !== "" && [...document.querySelectorAll(`[${DRAWER_ATTRIBUTE}] ${original.tagName}`)]
    .some((element) => element instanceof HTMLElement && accessibleName(element) === name)
}

function focusDrawerOpenerFor(original: HTMLElement): boolean {
  if (!livesInDrawer(original)) return false
  return [...document.querySelectorAll(`[${DRAWER_OPENER_ATTRIBUTE}]`)].some(focusIfAble)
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

  getInvokingElement(): HTMLElement | null {
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body) return active
    return pointerInvoker?.isConnected ? pointerInvoker : null
  },

  focusVisibleDrawerOpener(): void {
    const opener = [...document.querySelectorAll(`[${DRAWER_OPENER_ATTRIBUTE}]`)]
      .find((element) => element instanceof HTMLElement && element.getClientRects().length > 0)
    if (opener instanceof HTMLElement) opener.focus()
  },

  returnFocus(preferred: ReadonlyArray<HTMLElement | null | undefined>): boolean {
    const candidates = preferred.filter((element): element is HTMLElement => element instanceof HTMLElement)
    return candidates.some(focusIfAble)
      || candidates.some(focusStandIn)
      || candidates.some(focusDrawerOpenerFor)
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
