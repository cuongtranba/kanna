import { expect, test } from "vite-plus/test"
import { act } from "react"
import { MemoryRouter } from "react-router-dom"
import { makeFakeDomPort, makeFakeTimerPort, makeFakeWebSocketPort, type FakeWebSocketLike } from "#client/adapters/testing/makeFakePorts.ts"
import { AppGlobalProvider } from "#client/app/AppGlobalProvider.tsx"
import { KannaSocket } from "#client/app/socket.ts"
import { AppDialogProvider } from "#client/components/ui/app-dialog.tsx"
import { createDefaultLayout } from "#client/lib/paneTree/index.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { WORKSPACE_DATA } from "#client/lib/testing/workspaceFixture.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import type { ServerEnvelope } from "#shared/protocol.ts"
import type { SidebarData } from "#shared/types.ts"

interface SentFrame {
  id: string
  type: string
  topic?: { type: string; projectId?: string; chatId?: string }
}

function frames(ws: FakeWebSocketLike): SentFrame[] {
  return ws.sent.map((frame) => JSON.parse(frame))
}

function projectTopics(sent: readonly SentFrame[]): string[] {
  return sent.flatMap(({ type, topic }) =>
    type === "subscribe" && (topic?.type === "project-git" || topic?.type === "project-commands")
      ? [`${topic.type}:${topic.chatId ?? topic.projectId ?? ""}`]
      : [])
}

function pushSidebar(ws: FakeWebSocketLike, data: SidebarData) {
  const id = frames(ws).find((frame) => frame.type === "subscribe" && frame.topic?.type === "sidebar")?.id
  if (id === undefined) throw new Error("the client never subscribed to the sidebar")
  const envelope: ServerEnvelope = { v: 1, type: "snapshot", id, snapshot: { type: "sidebar", data } }
  ws.receiveRaw(JSON.stringify(envelope))
}

function withRunningChat(chatId: string): SidebarData {
  return {
    ...WORKSPACE_DATA,
    projectGroups: WORKSPACE_DATA.projectGroups.map((group) => ({
      ...group,
      chats: group.chats.map((chat) => (chat.chatId === chatId ? { ...chat, status: "running", unread: true } : chat)),
    })),
  }
}

test("switching sessions and sidebar updates reuse the open tabs' git and command feeds; only a tab that opens or closes changes them", async () => {
  usePaneLayoutStore.setState({ layout: createDefaultLayout(), nodeSequence: 0 })
  usePaneLayoutStore.getState().openTab({ kind: "chat", chatId: "w1" })
  usePaneLayoutStore.getState().openTab({ kind: "chat", chatId: "w2" })
  const timer = makeFakeTimerPort()
  const webSocket = makeFakeWebSocketPort()
  const socket = new KannaSocket("ws://localhost/ws", { dom: makeFakeDomPort(), timer, webSocket })
  socket.start()
  const view = await renderClientMarkup(
    <MemoryRouter>
      <AppDialogProvider ports={{ timer }}>
        <AppGlobalProvider ports={{ socket }}>{null}</AppGlobalProvider>
      </AppDialogProvider>
    </MemoryRouter>,
  )
  const ws = webSocket.instances[0]
  if (!ws) throw new Error("the client never connected")
  await act(async () => {
    ws.open()
    pushSidebar(ws, WORKSPACE_DATA)
  })
  const opened = projectTopics(frames(ws))
  const afterOpen = ws.sent.length

  await act(async () => { pushSidebar(ws, withRunningChat("i1")) })
  await act(async () => { useKannaStateStore.getState().setSelectedProjectId("p-beta") })
  await act(async () => { useKannaStateStore.getState().setSelectedProjectId("p-alpha") })
  const whileSwitching = frames(ws).slice(afterOpen).filter((frame) => frame.type === "unsubscribe" || projectTopics([frame]).length > 0)

  const beforeThird = ws.sent.length
  await act(async () => { usePaneLayoutStore.getState().openTab({ kind: "chat", chatId: "i1" }) })
  const third = frames(ws).slice(beforeThird)
  const thirdTopics = projectTopics(third)
  const thirdFeed = third.find((frame) => frame.topic?.chatId === "i1")?.id

  const beforeClose = ws.sent.length
  await act(async () => { usePaneLayoutStore.getState().closeTabsFor({ chatIds: ["i1"], boardIds: [] }) })
  const closed = frames(ws).slice(beforeClose)

  await view.cleanup()
  socket.dispose()

  expect([...opened].sort()).toEqual([
    "project-commands:p-alpha",
    "project-commands:p-beta",
    "project-git:p-alpha",
    "project-git:p-beta",
    "project-git:w1",
    "project-git:w2",
  ])
  expect(whileSwitching).toEqual([])
  expect(thirdTopics).toEqual(["project-git:i1"])
  expect(closed.map(({ type, id }) => ({ type, id }))).toEqual([{ type: "unsubscribe", id: thirdFeed }])
})
