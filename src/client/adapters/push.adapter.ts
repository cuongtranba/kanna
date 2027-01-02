import { isJsonObject, type JsonValue } from "#shared/json.ts"
import type { PushPort, ServiceWorkerRegistrationLike } from "#client/ports/pushPort.ts"

export const pushAdapter: PushPort = {
  isServiceWorkerSupported(): boolean {
    return typeof navigator !== "undefined" && "serviceWorker" in navigator
  },

  isPushManagerSupported(): boolean {
    return typeof Reflect.get(globalThis, "PushManager") !== "undefined"
  },

  isSecureContext(): boolean {
    return window.isSecureContext
  },

  getHostname(): string {
    return window.location?.hostname ?? ""
  },

  getUserAgent(): string {
    return navigator.userAgent
  },

  async registerServiceWorker(url: string): Promise<ServiceWorkerRegistrationLike> {
    return navigator.serviceWorker.register(url)
  },

  async getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistrationLike> {
    return navigator.serviceWorker.ready
  },

  async closeNotifications(path: string): Promise<void> {
    if (!pushAdapter.isServiceWorkerSupported()) return
    const registration = await navigator.serviceWorker.getRegistration()
    for (const notification of await registration?.getNotifications() ?? []) {
      const data: JsonValue = notification.data
      if (isJsonObject(data) && data.chatUrl === path) notification.close()
    }
  },
}
