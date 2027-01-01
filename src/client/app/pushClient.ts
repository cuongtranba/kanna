import { errorMessage } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { localStorageAdapter } from "#client/adapters/storage.adapter.ts"
import { pushAdapter } from "#client/adapters/push.adapter.ts"
import { notificationAdapter } from "#client/adapters/notification.adapter.ts"
import type { PushPermissionState } from "#client/stores/pushSettingsStore.ts"
import type { StoragePort } from "#client/ports/storagePort.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { KannaSocket } from "#client/app/socket.ts"
import type { PushPort } from "#client/ports/pushPort.ts"
import type { NotificationPort } from "#client/ports/notificationPort.ts"

export interface PushSupportSnapshot {
  state: PushPermissionState
}

export interface PushClientPorts {
  storage?: StoragePort
  push?: PushPort
  notification?: NotificationPort
}

const PUSH_DEVICE_ID_STORAGE_KEY = "pushDeviceId"
const SERVICE_WORKER_URL = "/sw.js"

export function getStoredPushDeviceId(ports: PushClientPorts = {}): string | null {
  const storage = ports.storage ?? localStorageAdapter
  return storage.getItem(PUSH_DEVICE_ID_STORAGE_KEY)
}

export type PushSocket = Pick<KannaSocket, "onStatus" | "command">

export async function enablePushOnDevice(socket: Pick<PushSocket, "command">, vapidPublicKey: string, ports: PushClientPorts = {}): Promise<string> {
  const id = await subscribePush({
    vapidPublicKey,
    ...ports,
    sendToServer: (payload) => socket.command({ type: "push.subscribe", ...payload }),
  })
  setStoredPushDeviceId(id, ports)
  return id
}

async function hasBrowserSubscription(push: PushPort): Promise<boolean> {
  const registration = await push.registerServiceWorker(SERVICE_WORKER_URL)
  return await registration.pushManager.getSubscription() !== null
}

async function needsNewSubscription(socket: Pick<PushSocket, "command">, pushDeviceId: string, ports: PushClientPorts): Promise<{ vapidPublicKey: string } | null> {
  const { registration, vapidPublicKey } = await socket.command({ type: "push.identifyDevice", pushDeviceId })
  if (registration === "removed") {
    clearStoredPushDeviceId(ports)
    return null
  }
  const push = ports.push ?? pushAdapter
  if (detectPushSupport(ports).state !== "granted") return null
  if (registration === "active" && await hasBrowserSubscription(push)) return null
  return { vapidPublicKey }
}

export interface PushDeviceListener {
  restored(pushDeviceId: string): void
  lost(turnOnAgain: () => Promise<void>): void
}

export function bindPushDevice(socket: PushSocket, listener: PushDeviceListener, ports: PushClientPorts = {}): () => void {
  let connected = false
  const restore = async () => {
    const pushDeviceId = getStoredPushDeviceId(ports)
    if (pushDeviceId === null) return
    const wanted = await needsNewSubscription(socket, pushDeviceId, ports)
    if (wanted === null) return
    const subscribe = async () => { listener.restored(await enablePushOnDevice(socket, wanted.vapidPublicKey, ports)) }
    try {
      await subscribe()
    } catch (error) {
      log.warn("[kanna/push] could not subscribe again", errorMessage(error))
      if (connected) listener.lost(subscribe)
    }
  }
  return socket.onStatus((status) => {
    connected = status === "connected"
    if (connected) runDetached("push device check", restore())
  })
}

export function bindNotificationNavigation(dom: Pick<DomPort, "addServiceWorkerMessageListener" | "setHref">): () => void {
  return dom.addServiceWorkerMessageListener((event: MessageEvent) => {
    const data: { type?: string; url?: string } = event.data
    if (data?.type === "kanna.navigate" && typeof data.url === "string") {
      dom.setHref(data.url)
    }
  })
}

export function setStoredPushDeviceId(id: string, ports: PushClientPorts = {}): void {
  const storage = ports.storage ?? localStorageAdapter
  storage.setItem(PUSH_DEVICE_ID_STORAGE_KEY, id)
}

export function clearStoredPushDeviceId(ports: PushClientPorts = {}): void {
  const storage = ports.storage ?? localStorageAdapter
  storage.removeItem(PUSH_DEVICE_ID_STORAGE_KEY)
}

function isFeatureSupported(push: PushPort, notification: NotificationPort): boolean {
  if (!notification.isSupported()) return false
  if (!push.isServiceWorkerSupported()) return false
  if (!push.isPushManagerSupported()) return false
  return true
}

function isSecure(push: PushPort): boolean {
  if (push.isSecureContext()) return true
  const host = push.getHostname()
  return host === "localhost" || host === "127.0.0.1" || host === "::1"
}

export function detectPushSupport(ports: PushClientPorts = {}): PushSupportSnapshot {
  const push = ports.push ?? pushAdapter
  const notification = ports.notification ?? notificationAdapter
  if (!isFeatureSupported(push, notification)) return { state: "unsupported" }
  if (!isSecure(push)) return { state: "insecure-context" }
  switch (notification.getPermission()) {
    case "granted": return { state: "granted" }
    case "denied": return { state: "denied" }
    default: return { state: "default" }
  }
}

export interface PushSubscribeServerCall {
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } }
  label: string
  userAgent: string
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i)
  }
  return bytes
}

function deriveLabel(userAgent: string): string {
  const ua = userAgent || ""
  if (/iPhone|iPad/i.test(ua)) return "iPhone / iPad"
  if (/Android/i.test(ua)) return "Android"
  if (/Macintosh/i.test(ua)) return "Mac"
  if (/Windows/i.test(ua)) return "Windows PC"
  return ua || "Browser"
}

const PERMISSION_DENIED_MESSAGE =
  "Notifications are blocked for Kanna. On iPhone, allow them in Settings → Notifications → Kanna, then try again."
const PERMISSION_DISMISSED_MESSAGE =
  "Notification permission was dismissed. Tap Turn on again and choose Allow."

async function withStep<T>(label: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    throw new Error(`${label}: ${errorMessage(error)}`, { cause: error })
  }
}

function sameKeyBytes(existing: ArrayBuffer | null | undefined, wanted: Uint8Array): boolean {
  if (!existing || existing.byteLength !== wanted.length) return false
  const bytes = new Uint8Array(existing)
  return wanted.every((byte, index) => bytes[index] === byte)
}

export async function subscribePush(args: {
  vapidPublicKey: string
  sendToServer: (payload: PushSubscribeServerCall) => Promise<{ id: string }>
} & PushClientPorts): Promise<string> {
  const push = args.push ?? pushAdapter
  const notification = args.notification ?? notificationAdapter

  const support = detectPushSupport({ push, notification })
  if (support.state === "unsupported") throw new Error("Push not supported in this browser")
  if (support.state === "insecure-context") throw new Error("Push requires a secure context (HTTPS)")
  if (support.state === "denied") throw new Error("Notification permission previously denied")

  if (support.state !== "granted") {
    const result = await notification.requestPermission()
    if (result === "denied") throw new Error(PERMISSION_DENIED_MESSAGE)
    if (result !== "granted") throw new Error(PERMISSION_DISMISSED_MESSAGE)
  }

  const reg = await withStep("Could not register the service worker", async () => {
    const registration = await push.registerServiceWorker(SERVICE_WORKER_URL)
    await push.getReadyServiceWorkerRegistration()
    return registration
  })
  const applicationServerKey = urlBase64ToUint8Array(args.vapidPublicKey)
  await withStep("Could not replace the previous push subscription", async () => {
    const existing = await reg.pushManager.getSubscription()
    if (existing && !sameKeyBytes(existing.options?.applicationServerKey, applicationServerKey)) {
      await existing.unsubscribe()
    }
  })
  const subscription = await withStep("Could not subscribe with the browser push service", () =>
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }),
  )

  const json = subscription.toJSON()
  const endpoint = json.endpoint ?? subscription.endpoint
  const keys: { p256dh?: string; auth?: string } = json.keys ?? {}
  if (!endpoint || !keys.p256dh || !keys.auth) {
    throw new Error("Subscription returned without endpoint or keys")
  }
  const ua = push.getUserAgent() ?? ""
  const { id } = await args.sendToServer({
    subscription: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
    label: deriveLabel(ua),
    userAgent: ua,
  })
  return id
}

export async function unsubscribePush(args: {
  pushDeviceId: string
  sendToServer: (pushDeviceId: string) => Promise<void>
} & PushClientPorts): Promise<void> {
  const push = args.push ?? pushAdapter
  const reg = await push.getReadyServiceWorkerRegistration()
  const sub = await reg.pushManager.getSubscription()
  if (sub) await sub.unsubscribe()
  await args.sendToServer(args.pushDeviceId)
}
