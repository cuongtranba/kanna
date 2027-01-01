import { expect, test } from "vite-plus/test"
import { act } from "react"
import { makeFakeDomPort, makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"
import { usePushPresence, type PushPresencePorts } from "#client/app/usePushPresence.ts"
import type { KannaSocket } from "#client/app/socket.ts"
import { mountElement } from "#client/lib/testing/mountView.tsx"

type PresenceSocket = Pick<KannaSocket, "notify" | "onStatus">

function Presence({ socket, pathname, ports }: { socket: PresenceSocket; pathname: string; ports: PushPresencePorts }) {
  usePushPresence(socket, pathname, ports)
  return null
}

function scene(attention: { visibilityState: DocumentVisibilityState; focused: boolean }) {
  const reported: boolean[] = []
  const closed: string[] = []
  const timer = makeFakeTimerPort()
  const socket: PresenceSocket = {
    notify: (command) => { if (command.type === "push.setPresence") reported.push(command.inFront) },
    onStatus: (listener) => {
      listener("connected")
      return () => {}
    },
  }
  const ports: PushPresencePorts = {
    dom: makeFakeDomPort(attention),
    timer,
    push: { closeNotifications: async (path) => { closed.push(path) } },
  }
  return { reported, closed, timer, socket, ports }
}

test("regression: Kanna visible behind another window does not count as in front", async () => {
  const { reported, closed, socket, ports } = scene({ visibilityState: "visible", focused: false })
  const view = await mountElement(<Presence socket={socket} pathname="/chat/a" ports={ports} />)
  try {
    expect(reported).toEqual([false])
    expect(closed).toEqual([])
  } finally {
    view.unmount()
  }
})

test("Kanna in front keeps renewing its presence and stops once it loses focus", async () => {
  const attention = { visibilityState: "visible" as const, focused: true }
  const { reported, timer, socket, ports } = scene(attention)
  const view = await mountElement(<Presence socket={socket} pathname="/chat/a" ports={ports} />)
  try {
    act(() => { timer.flushIntervals() })
    expect(reported).toEqual([true, true])
    attention.focused = false
    act(() => { timer.flushIntervals() })
    expect(reported).toEqual([true, true])
  } finally {
    view.unmount()
  }
})

test("opening a chat closes the device notification of that chat", async () => {
  const { closed, socket, ports } = scene({ visibilityState: "visible", focused: true })
  const view = await mountElement(<Presence socket={socket} pathname="/" ports={ports} />)
  try {
    await view.render(<Presence socket={socket} pathname="/chat/a" ports={ports} />)
    expect(closed).toEqual(["/", "/chat/a"])
  } finally {
    view.unmount()
  }
})
