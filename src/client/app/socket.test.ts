import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test"
import { KannaSocket } from "#client/app/socket.ts"
import type { ComputedStyleLike, DomPort, FocusReturnTarget } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import type { WebSocketPort, WebSocketLike, WsEventPayload } from "#client/ports/webSocketPort.ts"


type WsHandler = (event?: WsEventPayload) => void

class FakeWebSocket implements WebSocketLike {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  static instances: FakeWebSocket[] = []

  readonly sent: Array<Record<string, unknown>> = []
  private readonly listeners = new Map<string, Set<WsHandler>>()
  readyState = FakeWebSocket.CONNECTING

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this)
  }

  addEventListener(type: string, listener: WsHandler) {
    let handlers = this.listeners.get(type)
    if (!handlers) {
      handlers = new Set()
      this.listeners.set(type, handlers)
    }
    handlers.add(listener)
  }

  send(message: string) {
    this.sent.push(JSON.parse(message))
  }

  open() {
    this.readyState = FakeWebSocket.OPEN
    this.emit("open")
  }

  receive(message: Record<string, unknown>) {
    this.emit("message", new MessageEvent("message", { data: JSON.stringify(message) }))
  }

  close() {
    if (this.readyState === FakeWebSocket.CLOSED) return
    this.readyState = FakeWebSocket.CLOSED
    this.emit("close")
  }

  private emit(type: string, event?: WsEventPayload) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event)
    }
  }
}


function makeFakeWebSocketPort(): WebSocketPort {
  return {
    CONNECTING: FakeWebSocket.CONNECTING,
    OPEN: FakeWebSocket.OPEN,
    CLOSING: FakeWebSocket.CLOSING,
    CLOSED: FakeWebSocket.CLOSED,
    create(url: string): WebSocketLike {
      return new FakeWebSocket(url)
    },
  }
}


class FakeTimers implements TimerPort {
  private nextId = 1
  readonly timeouts = new Map<number, () => void>()
  readonly intervals = new Map<number, () => void>()

  setTimeout(callback: () => void): number {
    const id = this.nextId++
    this.timeouts.set(id, callback)
    return id
  }

  clearTimeout(id: number): void {
    this.timeouts.delete(id)
  }

  setInterval(callback: () => void): number {
    const id = this.nextId++
    this.intervals.set(id, callback)
    return id
  }

  clearInterval(id: number): void {
    this.intervals.delete(id)
  }

  requestAnimationFrame(_callback: (timestamp: number) => void): number {
    return this.nextId++
  }

  cancelAnimationFrame(_id: number): void { }

  runTimeout(id: number) {
    const callback = this.timeouts.get(id)
    if (!callback) return
    this.timeouts.delete(id)
    callback()
  }

  runInterval(id: number) {
    this.intervals.get(id)?.()
  }
}


type DomHandler = (event?: Event) => void

class FakeDomPort implements DomPort {
  private readonly windowListeners = new Map<string, Set<DomHandler>>()
  private readonly documentListeners = new Map<string, Set<DomHandler>>()
  visibilityState: DocumentVisibilityState = "visible"
  href = "http://localhost/"
  lastSetHref: string | null = null

  getTitle(): string { return "" }
  setTitle(_title: string): void { }
  getVisibilityState(): DocumentVisibilityState { return this.visibilityState }
  hasFocus(): boolean { return true }
  getHref(): string { return this.href }
  getPathname(): string { return "/" }
  getSearch(): string { return "" }
  reload(): void { }
  getUserAgent(): string { return "FakeBrowser/1.0" }
  getInnerWidth(): number { return 1024 }
  getInnerHeight(): number { return 768 }
  setBodyStyle(_property: string, _value: string): void { }
  getBodyStyle(_property: string): string { return "" }

  setHref(href: string): void {
    this.lastSetHref = href
    this.href = href
  }

  addServiceWorkerMessageListener(_handler: (event: MessageEvent) => void): () => void {
    return () => { }
  }

  getActiveElement(): Element | null { return null }
  noteDrawerOpened(): void {}
  focusVisibleDrawerOpener(): void {}
  returnFocus(): boolean {
    return false
  }
  takeInvoker(): FocusReturnTarget | null {
    return null
  }
  getSelection(): Selection | null { return null }
  hasFocusOverlay(): boolean { return false }
  hasTypeaheadMenuOpen(): boolean { return false }

  addWindowCaptureListener<K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
  ): () => void {
    return this.addWindowListener(type, handler)
  }

  addWindowCustomListener(_type: string, _handler: () => void): () => void {
    return () => { }
  }


  upsertHeadMeta(_name: string, _content: string): void { }
  getComputedBackgroundColor(): string { return "" }
  setDocumentElementColorScheme(_scheme: "light" | "dark"): void { }
  setDocumentElementStyleProperty(_property: string, _value: string): void { }
  toggleDocumentElementClass(_className: string, _force: boolean): void { }
  matchesMediaQuery(_query: string): boolean { return false }
  addMediaQueryListener(_query: string, _handler: (matches: boolean) => void): () => void {
    return () => { }
  }

  isWebShareSupported(): boolean { return false }
  webShare(_data: { title?: string; url?: string }): Promise<void> { return Promise.resolve() }
  resolveUrl(path: string): string { return new URL(path, "http://localhost/").toString() }
  triggerDownload(_url: string, _filename: string): void { }
  getCssVar(_name: string, fallback: string): string { return fallback }
  measureTextWidth(): number | null { return null }
  whenFontsReady(): Promise<void> { return Promise.resolve() }
  getComputedStyle(_element: Element): ComputedStyleLike { return { paddingLeft: "", paddingRight: "", paddingTop: "", paddingBottom: "" } }
  getOrigin(): string { return "http://localhost" }
  openWindow(_url: string, _target: string, _features: string): void { }
  dispatchContextMenuEvent(_target: EventTarget, _clientX: number, _clientY: number): void { }
  isTouchDevice(): boolean { return false }
  isIOSStandalone(): boolean { return false }
  getBodyElement(): Element { return document.body }
  confirmDialog(_message: string): boolean { return true }
  dispatchCustomWindowEvent(_type: string): void { }
  createElement<K extends keyof HTMLElementTagNameMap>(tagName: K): HTMLElementTagNameMap[K] {
    return document.createElement(tagName)
  }

  addWindowListenerWithOptions<K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
    _options: AddEventListenerOptions,
  ): () => void {
    return this.addWindowListener(type, handler)
  }

  addWindowListener<K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
  ): () => void {
    let handlers = this.windowListeners.get(type as string)
    if (!handlers) {
      handlers = new Set()
      this.windowListeners.set(type as string, handlers)
    }
    handlers.add(handler as DomHandler)
    return () => {
      this.windowListeners.get(type as string)?.delete(handler as DomHandler)
    }
  }

  addDocumentListener<K extends keyof DocumentEventMap>(
    type: K,
    handler: (event: DocumentEventMap[K]) => void,
  ): () => void {
    let handlers = this.documentListeners.get(type as string)
    if (!handlers) {
      handlers = new Set()
      this.documentListeners.set(type as string, handlers)
    }
    handlers.add(handler as DomHandler)
    return () => {
      this.documentListeners.get(type as string)?.delete(handler as DomHandler)
    }
  }

  dispatchWindowEvent(type: string, event?: Event) {
    for (const handler of this.windowListeners.get(type) ?? []) {
      handler(event)
    }
  }

  dispatchDocumentEvent(type: string, event?: Event) {
    for (const handler of this.documentListeners.get(type) ?? []) {
      handler(event)
    }
  }
}


function makePorts() {
  const dom = new FakeDomPort()
  const timer = new FakeTimers()
  const webSocket = makeFakeWebSocketPort()
  return { dom, timer, webSocket }
}


describe("KannaSocket", () => {
  beforeEach(() => {
    FakeWebSocket.instances = []
  })

  afterEach(() => {
    FakeWebSocket.instances = []
  })

  test("does not ping when the connection is already fresh", async () => {
    const ports = makePorts()
    const socket = new KannaSocket("ws://localhost/ws", ports)
    socket.start()
    const ws = FakeWebSocket.instances[0]!
    ws.open()

    await socket.ensureHealthyConnection()

    expect(ws.sent).toHaveLength(0)
    socket.dispose()
  })

  test("pings a stale open connection and resolves when acked", async () => {
    const ports = makePorts()
    const socket = new KannaSocket("ws://localhost/ws", ports)
    socket.start()
    const ws = FakeWebSocket.instances[0]!
    ws.open()
    ;(socket as any).lastOpenAt = Date.now() - 30_000
    ;(socket as any).lastMessageAt = Date.now() - 30_000

    const healthCheck = socket.ensureHealthyConnection()
    const ping = ws.sent[0]

    expect(ping?.type).toBe("command")
    expect(ping?.command).toEqual({ type: "system.ping" })

    ws.receive({ v: 1, type: "ack", id: ping?.id })
    await healthCheck

    expect(FakeWebSocket.instances).toHaveLength(1)
    socket.dispose()
  })

  test("reconnects immediately when a stale ping times out", async () => {
    const ports = makePorts()
    const socket = new KannaSocket("ws://localhost/ws", ports)
    socket.start()
    const firstWs = FakeWebSocket.instances[0]!
    firstWs.open()
    ;(socket as any).lastOpenAt = Date.now() - 30_000
    ;(socket as any).lastMessageAt = Date.now() - 30_000

    const healthCheck = socket.ensureHealthyConnection()
    ports.timer.runTimeout((socket as any).pingTimeoutTimer)

    await expect(healthCheck).rejects.toThrow("Disconnected")
    expect(FakeWebSocket.instances).toHaveLength(2)
    expect(FakeWebSocket.instances[1]?.readyState).toBe(FakeWebSocket.CONNECTING)
    socket.dispose()
  })

  test("runs health checks on focus, visibility restore, and online", async () => {
    const ports = makePorts()
    const socket = new KannaSocket("ws://localhost/ws", ports)
    socket.start()
    const ws = FakeWebSocket.instances[0]!
    ws.open()

    ;(socket as any).lastOpenAt = Date.now() - 30_000
    ;(socket as any).lastMessageAt = Date.now() - 30_000
    ports.dom.dispatchWindowEvent("focus")
    let ping = ws.sent.pop()
    ws.receive({ v: 1, type: "ack", id: ping?.id })
    await Promise.resolve()

    ports.dom.visibilityState = "hidden"
    ports.dom.dispatchDocumentEvent("visibilitychange")
    ;(socket as any).lastOpenAt = Date.now() - 30_000
    ;(socket as any).lastMessageAt = Date.now() - 30_000
    ports.dom.visibilityState = "visible"
    ports.dom.dispatchDocumentEvent("visibilitychange")
    ping = ws.sent.pop()
    ws.receive({ v: 1, type: "ack", id: ping?.id })
    await Promise.resolve()

    ;(socket as any).lastOpenAt = Date.now() - 30_000
    ;(socket as any).lastMessageAt = Date.now() - 30_000
    ports.dom.dispatchWindowEvent("online")
    ping = ws.sent.pop()

    expect(ping?.command).toEqual({ type: "system.ping" })
    ws.receive({ v: 1, type: "ack", id: ping?.id })
    await Promise.resolve()
    socket.dispose()
  })

  test("keeps queued commands and flushes them once the socket opens", async () => {
    const ports = makePorts()
    const socket = new KannaSocket("ws://localhost/ws", ports)
    socket.start()
    const ws = FakeWebSocket.instances[0]!
    const pingPromise = socket.command({ type: "system.ping" })

    expect(ws.sent).toHaveLength(0)

    ws.open()
    const ping = ws.sent[0]
    ws.receive({ v: 1, type: "ack", id: ping?.id })

    await expect(pingPromise).resolves.toBeUndefined()
    expect(ws.sent).toHaveLength(1)
    socket.dispose()
  })

  test("notify sends a command without waiting for or tracking an ack", () => {
    const ports = makePorts()
    const socket = new KannaSocket("ws://localhost/ws", ports)
    socket.start()
    const ws = FakeWebSocket.instances[0]!
    ws.open()

    socket.notify({ type: "push.setFocusedChat", chatId: "chat-1" })

    expect(ws.sent).toHaveLength(1)
    expect(ws.sent[0]?.command).toEqual({ type: "push.setFocusedChat", chatId: "chat-1" })
    ws.receive({ v: 1, type: "ack", id: ws.sent[0]?.id })
    socket.dispose()
  })

  test("notify sent before the socket opens is flushed on open", () => {
    const ports = makePorts()
    const socket = new KannaSocket("ws://localhost/ws", ports)
    socket.start()
    const ws = FakeWebSocket.instances[0]!

    socket.notify({ type: "push.setFocusedChat", chatId: null })
    expect(ws.sent).toHaveLength(0)

    ws.open()
    expect(ws.sent[0]?.command).toEqual({ type: "push.setFocusedChat", chatId: null })
    socket.dispose()
  })

  test("reports every received frame with its size to the frame observer", () => {
    const ports = makePorts()
    const frames: Array<{ type: string; bytes: number }> = []
    const socket = new KannaSocket("ws://localhost/ws", {
      ...ports,
      onFrame: (frame, receipt) => frames.push({ type: frame.type, bytes: receipt.bytes }),
    })
    socket.start()
    const ws = FakeWebSocket.instances[0]!
    ws.open()

    ws.receive({ v: 1, type: "ack", id: "unknown" })

    expect(frames).toEqual([{ type: "ack", bytes: JSON.stringify({ v: 1, type: "ack", id: "unknown" }).length }])
    socket.dispose()
  })

  test("sends heartbeat checks while visible", async () => {
    const ports = makePorts()
    const socket = new KannaSocket("ws://localhost/ws", ports)
    socket.start()
    const ws = FakeWebSocket.instances[0]!
    ws.open()
    ;(socket as any).lastOpenAt = Date.now() - 30_000
    ;(socket as any).lastMessageAt = Date.now() - 30_000

    ports.timer.runInterval((socket as any).heartbeatTimer)

    expect(ws.sent[0]?.command).toEqual({ type: "system.ping" })
    ws.receive({ v: 1, type: "ack", id: ws.sent[0]?.id })
    await Promise.resolve()
    socket.dispose()
  })
})
