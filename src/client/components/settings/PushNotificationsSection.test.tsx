import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import {
  AllDevicesNotifications,
  ThisDeviceNotifications,
  type AllDevicesNotificationsProps,
  type ThisDeviceNotificationsProps,
} from "#client/components/settings/PushNotificationsSection.tsx"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { usePushSettingsStore } from "#client/stores/pushSettingsStore.ts"

const thisDevice: ThisDeviceNotificationsProps = {
  permissionState: "default",
  isSubscribed: false,
  onEnable: async () => {},
  onDisable: async () => {},
  onTest: async () => {},
}

const allDevices: AllDevicesNotificationsProps = {
  config: {
    vapidPublicKey: "key",
    preferences: { globalEnabled: true, mutedProjectPaths: ["/tmp/a"], mutedChatIds: [] },
    devices: [{ id: "d1", label: "iPhone", userAgent: "ua", createdAt: 0, lastSeenAt: 0, isCurrentDevice: true }],
  },
  projects: [
    { localPath: "/tmp/a", title: "a", source: "saved", chatCount: 0 },
    { localPath: "/tmp/b", title: "b", source: "saved", chatCount: 0 },
  ],
  contactSubject: "mailto:kanna@example.com",
  contactSubjectDraft: "mailto:kanna@example.com",
  onContactSubjectDraftChange: () => {},
  onMuteToggle: async () => {},
  onRemoveDevice: async () => {},
  onContactSubjectSave: async () => {},
}

describe("ThisDeviceNotifications", () => {
  test("each permission state says what to do next", () => {
    const shown = (permissionState: ThisDeviceNotificationsProps["permissionState"], isSubscribed = false) =>
      renderToStaticMarkup(<ThisDeviceNotifications {...thisDevice} permissionState={permissionState} isSubscribed={isSubscribed} />)
    expect(shown("unsupported")).toMatch(/Add to Home Screen/)
    expect(shown("insecure-context")).toMatch(/kanna --share/)
    expect(shown("denied")).toMatch(/blocked notifications/)
    expect(shown("default")).toMatch(/Turn on for this device/)
    expect(shown("granted", true)).toMatch(/Send test/)
  })

  test("shows a push failure inline under the button", async () => {
    usePushSettingsStore.getState().setError("Could not register the service worker: boom")
    const { container, cleanup } = await renderClientMarkup(<ThisDeviceNotifications {...thisDevice} />)
    try {
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(
        "Could not register the service worker: boom",
      )
    } finally {
      await cleanup()
      usePushSettingsStore.getState().setError(null)
    }
  })
})

describe("AllDevicesNotifications", () => {
  test("lists the devices and clears the box of a silenced project", async () => {
    const { container, cleanup } = await renderClientMarkup(<AllDevicesNotifications {...allDevices} />)
    try {
      expect(container.textContent).toContain("iPhone")
      expect([...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((box) => box.checked)).toEqual([false, true])
    } finally {
      await cleanup()
    }
  })

  test("flags an invalid contact subject draft", () => {
    const html = renderToStaticMarkup(<AllDevicesNotifications {...allDevices} contactSubjectDraft="mailto:kanna@localhost" />)
    expect(html).toMatch(/routable domain/i)
    expect(html).toMatch(/aria-invalid="true"/)
  })
})
