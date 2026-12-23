import { afterEach, beforeEach, expect, test } from "vite-plus/test"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import {
  makeFakeDomPort,
  makeFakeTimerPort,
  makeFakeWebSocketPort,
  type FakeTimerPort,
  type FakeWebSocketPort,
} from "#client/adapters/testing/makeFakePorts.ts"
import { KannaSocket } from "#client/app/socket.ts"
import { SharePopoverBody } from "#client/components/share/SharePopover.tsx"
import { useShareStore } from "#client/components/share/share-store.ts"
import { useChatShares } from "#client/components/share/useChatShares.ts"
import type { ShareSummary } from "#shared/session-share/types.ts"

const NOW = 1_700_000_000_000

function share(tokenId: string, chatId = "c1"): ShareSummary {
  return { tokenId, chatId, url: `https://kanna.test/share/${tokenId}`, expiresAt: NOW + 3_600_000, createdAt: NOW - 1, revoked: false }
}

let root: Root
let container: HTMLElement
let timer: FakeTimerPort
let webSocket: FakeWebSocketPort
let socket: KannaSocket
let serverShares: ShareSummary[]

function Shares({ chatId }: { chatId: string }) {
  const { shares, mintShare, revokeShare } = useChatShares(socket, chatId)
  return <SharePopoverBody chatId={chatId} shares={shares} now={NOW} onMint={mintShare} onRevoke={revokeShare} />
}

async function openChat(chatId: string) {
  await act(async () => { root.render(<Shares key={chatId} chatId={chatId} />) })
}

function connection() {
  const current = webSocket.instances.at(-1)
  if (!current) throw new Error("the socket never connected")
  return current
}

async function serverAnswers() {
  const connected = connection()
  await act(async () => {
    for (const raw of connected.sent.splice(0)) {
      const { id, command } = JSON.parse(raw)
      const { tokenId, chatId } = command.payload
      if (command.type === "share.revoke") serverShares = serverShares.filter((s) => s.tokenId !== tokenId)
      const result = command.type === "share.revoke"
        ? { ok: true, kind: "revoke", data: { tokenId } }
        : { ok: true, kind: "list", data: { shares: serverShares.filter((s) => s.chatId === chatId) } }
      connected.receiveRaw(JSON.stringify({ v: 1, type: "ack", id, result }))
    }
  })
}

const listedUrls = () => [...container.querySelectorAll("code")].map((code) => code.textContent)

beforeEach(() => {
  useShareStore.setState({ sharesByChat: {} })
  serverShares = []
  timer = makeFakeTimerPort()
  webSocket = makeFakeWebSocketPort()
  socket = new KannaSocket("ws://kanna.test/ws", { dom: makeFakeDomPort(), timer, webSocket })
  socket.start()
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  socket.dispose()
})

test("a share link minted before a page reload is listed when the chat opens and can be revoked", async () => {
  serverShares = [share("before-reload"), share("elsewhere", "c2")]
  await openChat("c1")
  expect(container.textContent).toContain("have not loaded yet")

  await act(async () => { connection().open() })
  await serverAnswers()
  expect(listedUrls()).toEqual(["https://kanna.test/share/before-reload"])

  await act(async () => { container.querySelector<HTMLButtonElement>("[data-share-revoke]")?.click() })
  await serverAnswers()
  expect(serverShares.map((s) => s.tokenId)).toEqual(["elsewhere"])
  expect(listedUrls()).toEqual([])
  expect(container.textContent).toContain("No active share links")
})

test("opening another chat lists that chat's share links", async () => {
  serverShares = [share("first"), share("second", "c2")]
  await act(async () => { connection().open() })
  await openChat("c1")
  await serverAnswers()
  await openChat("c2")
  await serverAnswers()
  expect(listedUrls()).toEqual(["https://kanna.test/share/second"])
})

test("a list request lost to a dropped connection is asked again after the reconnect", async () => {
  serverShares = [share("live")]
  await act(async () => { connection().open() })
  await openChat("c1")
  await act(async () => { connection().serverClose() })
  expect(listedUrls()).toEqual([])

  timer.flushTimeouts()
  await act(async () => { connection().open() })
  await serverAnswers()
  expect(listedUrls()).toEqual(["https://kanna.test/share/live"])
})
