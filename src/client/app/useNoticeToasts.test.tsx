import { afterEach, expect, test } from "vite-plus/test"
import type { ReactElement } from "react"
import { MemoryRouter } from "react-router-dom"
import type { PushPreferences } from "#shared/types.ts"
import type { AppNotice } from "#client/app/notices.ts"
import { useNoticeToasts } from "#client/app/useNoticeToasts.ts"
import { mountElement, type MountedView } from "#client/lib/testing/mountView.tsx"
import type { NoticeToastPort, NoticeToastRequest } from "#client/stores/noticeToastStore.ts"

function notice(id: string, overrides: Partial<AppNotice> = {}): AppNotice {
  return { id, kind: "waiting_for_user", tone: "attention", label: "Needs you", title: `title-${id}`, source: "alpha", at: 100, unread: true, path: `/chat/${id}`, chatId: id, projectPath: "/work/alpha", ...overrides }
}

interface ProbeProps {
  notices: readonly AppNotice[]
  ready?: boolean
  preferences?: PushPreferences | null
}

function Probe({ notices, ready = true, preferences = null, port }: ProbeProps & { port: NoticeToastPort }) {
  useNoticeToasts(notices, ready, preferences, port)
  return null
}

const views: MountedView[] = []

async function mount(path: string, first: ProbeProps) {
  const shown: NoticeToastRequest[] = []
  const port: NoticeToastPort = { show: (request) => shown.push(request) }
  const tree = (props: ProbeProps): ReactElement => <MemoryRouter initialEntries={[path]}><Probe {...props} port={port} /></MemoryRouter>
  const view = await mountElement(tree(first))
  views.push(view)
  return { shown, receive: (props: ProbeProps) => view.render(tree(props)) }
}

afterEach(() => {
  for (const view of views.splice(0)) view.unmount()
})

test("stays quiet for what was already there and toasts what arrives afterwards, once", async () => {
  const { shown, receive } = await mount("/", { notices: [notice("a")] })
  expect(shown).toEqual([])
  await receive({ notices: [notice("a"), notice("b")] })
  expect(shown).toMatchObject([{ tone: "attention", title: "Needs you: title-b", description: "alpha", action: { label: "Open" } }])
  await receive({ notices: [notice("a"), notice("b")] })
  expect(shown).toHaveLength(1)
})

test("waits for the first full snapshot, so a slow source does not toast its whole backlog", async () => {
  const { shown, receive } = await mount("/", { notices: [], ready: false })
  await receive({ notices: [notice("a"), notice("b")], ready: false })
  await receive({ notices: [notice("a"), notice("b")], ready: true })
  expect(shown).toEqual([])
  await receive({ notices: [notice("a"), notice("b"), notice("c")], ready: true })
  expect(shown.map((request) => request.title)).toEqual(["Needs you: title-c"])
})

test("does not toast the session the reader is already looking at", async () => {
  const { shown, receive } = await mount("/chat/b", { notices: [] })
  await receive({ notices: [notice("b"), notice("c")] })
  expect(shown.map((request) => request.title)).toEqual(["Needs you: title-c"])
})

test("does not toast an inbox thread while any inbox page is open", async () => {
  const { shown, receive } = await mount("/inbox", { notices: [] })
  await receive({ notices: [notice("t", { path: "/inbox/t", chatId: null, projectPath: null })] })
  expect(shown).toEqual([])
})

test("a silenced session and a muted project stay out of the toasts", async () => {
  const preferences: PushPreferences = { globalEnabled: true, mutedChatIds: ["b"], mutedProjectPaths: ["/work/beta"] }
  const { shown, receive } = await mount("/", { notices: [], preferences })
  await receive({ notices: [notice("b"), notice("c", { projectPath: "/work/beta" }), notice("d")], preferences })
  expect(shown.map((request) => request.title)).toEqual(["Needs you: title-d"])
})

test("a failure arrives as a destructive toast", async () => {
  const { shown, receive } = await mount("/", { notices: [] })
  await receive({ notices: [notice("f", { kind: "failed", tone: "destructive", label: "Failed" })] })
  expect(shown).toMatchObject([{ tone: "destructive", title: "Failed: title-f" }])
})
