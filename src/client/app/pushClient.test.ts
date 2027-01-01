import { describe, expect, test } from "vite-plus/test"
import {
  bindNotificationNavigation,
  bindPushDevice,
  detectPushSupport,
  getStoredPushDeviceId,
  setStoredPushDeviceId,
  subscribePush,
  unsubscribePush,
  urlBase64ToUint8Array,
  type PushSocket,
  type PushSubscribeServerCall,
} from "#client/app/pushClient.ts"
import { makeFakePushPort } from "#client/adapters/testing/makeFakePushPort.ts"
import { makeFakeCommandPort, makeFakeNotificationPort, makeFakeStoragePort } from "#client/adapters/testing/makeFakePorts.ts"
import { waitFor } from "#client/lib/testing/waitFor.ts"
import type { PushRegistration } from "#shared/commands/push.ts"
import type { ServiceWorkerRegistrationLike } from "#client/ports/pushPort.ts"

const VAPID_KEY = "BPg4MhSNQjK4FjoUf4f9Ye_K2gM4ahK_5BWj9rYjZ8sHbqJj9oKkrFHBwZJh1XJF8AaXh"

const supportedNotification = makeFakeNotificationPort("default", true)
const grantedNotification = makeFakeNotificationPort("granted", true)
const deniedNotification = makeFakeNotificationPort("denied", true)

function makeSubscription() {
  return {
    endpoint: "https://push.example/abc",
    toJSON: () => ({ endpoint: "https://push.example/abc", keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: async () => true,
  }
}

function makeReg(overrides?: Partial<ServiceWorkerRegistrationLike["pushManager"]>): ServiceWorkerRegistrationLike {
  return {
    pushManager: {
      subscribe: async () => makeSubscription(),
      getSubscription: async () => null,
      ...overrides,
    },
  }
}

describe("detectPushSupport", () => {
  test("unsupported when service workers not supported", () => {
    const push = makeFakePushPort({ serviceWorkerSupported: false })
    expect(detectPushSupport({ push, notification: supportedNotification }).state).toBe("unsupported")
  })

  test("unsupported when PushManager not supported", () => {
    const push = makeFakePushPort({ pushManagerSupported: false })
    expect(detectPushSupport({ push, notification: supportedNotification }).state).toBe("unsupported")
  })

  test("insecure-context when not secure and not localhost", () => {
    const push = makeFakePushPort({ isSecureContext: false, hostname: "foo.example" })
    expect(detectPushSupport({ push, notification: supportedNotification }).state).toBe("insecure-context")
  })

  test("default when localhost over http", () => {
    const push = makeFakePushPort({ isSecureContext: false, hostname: "localhost" })
    expect(detectPushSupport({ push, notification: supportedNotification }).state).toBe("default")
  })

  test("granted when permission is granted", () => {
    const push = makeFakePushPort()
    expect(detectPushSupport({ push, notification: grantedNotification }).state).toBe("granted")
  })

  test("denied when permission is denied", () => {
    const push = makeFakePushPort()
    expect(detectPushSupport({ push, notification: deniedNotification }).state).toBe("denied")
  })
})

describe("urlBase64ToUint8Array", () => {
  test("decodes an unpadded URL-safe key to its exact bytes", () => {
    expect([...urlBase64ToUint8Array("-_8")]).toEqual([251, 255])
  })
})

describe("subscribePush", () => {
  test("requests permission, registers SW, subscribes, calls server, returns id", async () => {
    const reg = makeReg()
    const push = makeFakePushPort({ registration: reg })
    const notification = makeFakeNotificationPort("default", true)

    const calls: PushSubscribeServerCall[] = []
    const id = await subscribePush({
      vapidPublicKey: VAPID_KEY,
      push,
      notification,
      sendToServer: async (payload) => {
        calls.push(payload)
        return { id: "device-1" }
      },
    })

    expect(id).toBe("device-1")
    expect(calls).toHaveLength(1)
    expect(calls[0].subscription.endpoint).toBe("https://push.example/abc")
  })

  test("throws when permission previously denied", async () => {
    const push = makeFakePushPort()
    await expect(
      subscribePush({
        vapidPublicKey: VAPID_KEY,
        push,
        notification: deniedNotification,
        sendToServer: async () => ({ id: "x" }),
      }),
    ).rejects.toThrow(/permission/i)
  })

  test("a blocked permission prompt rejects with iPhone Settings guidance", async () => {
    const notification = {
      ...makeFakeNotificationPort("default", true),
      requestPermission: async (): Promise<NotificationPermission> => "denied",
    }
    await expect(
      subscribePush({
        vapidPublicKey: VAPID_KEY,
        push: makeFakePushPort(),
        notification,
        sendToServer: async () => ({ id: "x" }),
      }),
    ).rejects.toThrow("Notifications are blocked for Kanna. On iPhone, allow them in Settings → Notifications → Kanna, then try again.")
  })

  test("a failing browser push subscription names the subscribe step and keeps the browser message", async () => {
    const reg = makeReg({
      subscribe: async () => {
        throw new Error("push service unreachable")
      },
    })
    await expect(
      subscribePush({
        vapidPublicKey: VAPID_KEY,
        push: makeFakePushPort({ registration: reg }),
        notification: makeFakeNotificationPort("default", true),
        sendToServer: async () => ({ id: "x" }),
      }),
    ).rejects.toThrow("Could not subscribe with the browser push service: push service unreachable")
  })

  test("replaces a stale subscription made with a different VAPID key before subscribing", async () => {
    const staleKey = new Uint8Array(urlBase64ToUint8Array(VAPID_KEY)).fill(7).buffer
    const stale = { unsubscribed: false }
    const existing = {
      endpoint: "https://push.example/stale",
      options: { applicationServerKey: staleKey },
      toJSON: () => ({ endpoint: "https://push.example/stale", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: async () => { stale.unsubscribed = true; return true },
    }
    const replacement = {
      endpoint: "https://push.example/fresh",
      toJSON: () => ({ endpoint: "https://push.example/fresh", keys: { p256dh: "p2", auth: "a2" } }),
      unsubscribe: async () => true,
    }
    const reg = makeReg({
      getSubscription: async () => (stale.unsubscribed ? null : existing),
      subscribe: async () => {
        if (!stale.unsubscribed) throw new Error("Provided applicationServerKey does not match the key in the existing subscription.")
        return replacement
      },
    })

    const calls: PushSubscribeServerCall[] = []
    const id = await subscribePush({
      vapidPublicKey: VAPID_KEY,
      push: makeFakePushPort({ registration: reg }),
      notification: makeFakeNotificationPort("default", true),
      sendToServer: async (payload) => {
        calls.push(payload)
        return { id: "device-2" }
      },
    })

    expect(stale.unsubscribed).toBe(true)
    expect(id).toBe("device-2")
    expect(calls[0].subscription.endpoint).toBe("https://push.example/fresh")
  })

  test("keeps an existing subscription whose key already matches the VAPID key", async () => {
    const state = { unsubscribed: false }
    const existing = {
      endpoint: "https://push.example/current",
      options: { applicationServerKey: new Uint8Array(urlBase64ToUint8Array(VAPID_KEY)).buffer },
      toJSON: () => ({ endpoint: "https://push.example/current", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: async () => { state.unsubscribed = true; return true },
    }
    const reg = makeReg({ getSubscription: async () => existing, subscribe: async () => existing })

    await subscribePush({
      vapidPublicKey: VAPID_KEY,
      push: makeFakePushPort({ registration: reg }),
      notification: makeFakeNotificationPort("default", true),
      sendToServer: async () => ({ id: "device-3" }),
    })

    expect(state.unsubscribed).toBe(false)
  })
})

describe("unsubscribePush", () => {
  test("calls subscription.unsubscribe and notifies server", async () => {
    let unsubscribed = false
    const sub = {
      endpoint: "https://push.example/abc",
      toJSON: () => ({ endpoint: "https://push.example/abc", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: async () => { unsubscribed = true; return true },
    }
    const reg = makeReg({ getSubscription: async () => sub })
    const push = makeFakePushPort({ registration: reg })

    let told: string | null = null
    await unsubscribePush({
      pushDeviceId: "device-1",
      push,
      sendToServer: async (id) => { told = id },
    })

    expect(unsubscribed).toBe(true)
    expect(told!).toBe("device-1")
  })
})

describe("bindPushDevice", () => {
  interface Scene {
    registration: PushRegistration
    browser?: Partial<ServiceWorkerRegistrationLike["pushManager"]>
  }

  function connect({ registration, browser }: Scene) {
    const storage = makeFakeStoragePort()
    setStoredPushDeviceId("device-1", { storage })
    const restored: string[] = []
    const lost: Array<() => Promise<void>> = []
    const fake = makeFakeCommandPort((command) => command.type === "push.identifyDevice"
      ? { registration, vapidPublicKey: VAPID_KEY }
      : { id: "device-2" })
    const socket: PushSocket = {
      command: fake.command,
      onStatus: (listener) => {
        listener("connected")
        return () => {}
      },
    }
    bindPushDevice(
      socket,
      { restored: (id) => { restored.push(id) }, lost: (turnOnAgain) => { lost.push(turnOnAgain) } },
      { storage, notification: grantedNotification, push: makeFakePushPort({ registration: makeReg(browser) }) },
    )
    return { storage, restored, lost }
  }

  test("regression: a device whose subscription expired subscribes again by itself", async () => {
    const { storage, restored } = connect({ registration: "expired" })
    await waitFor(() => restored.length > 0)
    expect(getStoredPushDeviceId({ storage })).toBe("device-2")
  })

  test("a subscription the browser dropped is replaced although the server still lists the device", async () => {
    const { restored } = connect({ registration: "active" })
    await waitFor(() => restored.length > 0)
    expect(restored).toEqual(["device-2"])
  })

  test("a device removed in Settings is forgotten and not added back", async () => {
    const { storage, restored } = connect({ registration: "removed" })
    await waitFor(() => getStoredPushDeviceId({ storage }) === null)
    expect(restored).toEqual([])
  })

  test("when the browser refuses, the reader can turn notifications on again", async () => {
    let refuse = true
    const { restored, lost } = connect({
      registration: "expired",
      browser: {
        subscribe: async () => {
          if (refuse) throw new Error("needs a tap")
          return makeSubscription()
        },
      },
    })
    await waitFor(() => lost.length === 1)
    refuse = false
    await lost[0]()
    expect(restored).toEqual(["device-2"])
  })
})

describe("bindNotificationNavigation", () => {
  function makeNavigationDom() {
    const hrefs: string[] = []
    let deliver: (event: MessageEvent) => void = () => {}
    return {
      hrefs,
      deliver: (data: object) => deliver(new MessageEvent("message", { data })),
      dom: {
        setHref: (href: string) => { hrefs.push(href) },
        addServiceWorkerMessageListener: (handler: (event: MessageEvent) => void) => {
          deliver = handler
          return () => {}
        },
      },
    }
  }

  test("navigates when the service worker asks the page to open a url", () => {
    const harness = makeNavigationDom()
    bindNotificationNavigation(harness.dom)

    harness.deliver({ type: "kanna.navigate", url: "/chat/abc" })

    expect(harness.hrefs).toEqual(["/chat/abc"])
  })

  test("ignores unrelated service worker messages", () => {
    const harness = makeNavigationDom()
    bindNotificationNavigation(harness.dom)

    harness.deliver({ type: "other", url: "/chat/abc" })
    harness.deliver({ type: "kanna.navigate" })

    expect(harness.hrefs).toEqual([])
  })
})
