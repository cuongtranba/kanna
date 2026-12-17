
import type { NotificationPort, NotificationPermission } from "#client/ports/notificationPort.ts"

export const notificationAdapter: NotificationPort = {
  isSupported(): boolean {
    return typeof Notification !== "undefined"
  },

  getPermission(): NotificationPermission {
    if (typeof Notification === "undefined") return "default"
    return Notification.permission
  },

  async requestPermission(): Promise<NotificationPermission> {
    if (typeof Notification === "undefined") return "default"
    return Notification.requestPermission()
  },
}
