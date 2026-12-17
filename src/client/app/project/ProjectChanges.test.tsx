import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import "../../lib/testing/setupHappyDom"
import type { ChatDiffFile, ChatDiffSnapshot } from "../../../shared/git-diff-types"
import type { ClientCommand, SubscriptionTopic } from "../../../shared/protocol"
import { makeFakeCommandPort } from "../../adapters/testing/makeFakePorts"
import { buildSessionIndex, sessionsInProject } from "../../lib/sessionIndex"
import { WORKSPACE_DATA, buttonNamed, clickOn, mountView, type MountedView } from "../../lib/testing/workspaceFixture"
import { useKannaStateStore } from "../../stores/kannaStateStore"
import { ProjectChanges } from "./ProjectChanges"
import { fileChangeKey, NO_FILE_CHANGES } from "./projectFileChanges"
import { DIFF_EXCERPT_CACHE_LIMIT, useDiffExcerptStore, useProjectFileChanges, type ProjectChangesSocket } from "./useProjectFileChanges"

const MAIN_PATH = "/work/alpha/kanna-app"
const ALPHA_SESSIONS = sessionsInProject(buildSessionIndex(WORKSPACE_DATA).sessions, "p-alpha")
const AUTH_FILE: ChatDiffFile = { path: "src/auth/session.ts", changeType: "modified", isUntracked: false, additions: 1, deletions: 1, patchDigest: "digest-auth" }
const AUTH_PATCH = [
  "--- a/src/auth/session.ts",
  "+++ b/src/auth/session.ts",
  "@@ -1,3 +1,3 @@",
  " import { clock } from \"./clock\"",
  "-const TTL = 60",
  "+const TTL = 3600",
].join("\n")

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useKannaStateStore.getState().setDiffSnapshotsByKey({})
  useDiffExcerptStore.setState({ slots: {}, generation: 0 })
})

function readySnapshot(files: ChatDiffFile[]): ChatDiffSnapshot {
  return { status: "ready", files }
}

interface FakeSocket extends ProjectChangesSocket {
  readonly topics: SubscriptionTopic[]
  readonly commands: ClientCommand[]
  publish(chatId: string, snapshot: ChatDiffSnapshot): void
}

interface PatchRead {
  readonly command: ClientCommand
  resolve(patch: string): void
  reject(error: Error): void
}

interface HeldReads {
  readonly reads: PatchRead[]
  read(command: ClientCommand): Promise<{ patch: string }>
}

function heldReads(): HeldReads {
  const reads: PatchRead[] = []
  return {
    reads,
    read: (command) => new Promise((resolve, reject) => {
      reads.push({ command, resolve: (patch) => resolve({ patch }), reject })
    }),
  }
}

function fakeSocket(readPatch: (command: ClientCommand) => Promise<{ patch: string }> = async () => ({ patch: AUTH_PATCH })): FakeSocket {
  const topics: SubscriptionTopic[] = []
  const port = makeFakeCommandPort((command) => (command.type === "project.readDiffPatch" ? readPatch(command) : undefined))
  const listeners = new Map<string, (snapshot: ChatDiffSnapshot | null) => void>()
  return {
    topics,
    commands: port.calls,
    command: port.command,
    subscribe(topic, onSnapshot) {
      topics.push(topic)
      if (topic.type === "project-git" && topic.chatId !== undefined) listeners.set(topic.chatId, onSnapshot)
      return () => {}
    },
    publish(chatId, snapshot) {
      listeners.get(chatId)?.(snapshot)
    },
  }
}

function LiveChanges({ socket, opened, active = true }: { readonly socket: ProjectChangesSocket; readonly opened: string[]; readonly active?: boolean }) {
  const fileChanges = useProjectFileChanges(socket, "p-alpha", MAIN_PATH, ALPHA_SESSIONS, active)
  return createElement(ProjectChanges, {
    mainPath: MAIN_PATH,
    sessions: ALPHA_SESSIONS,
    homeDir: "",
    fileChanges,
    onOpenSession: (chatId: string) => opened.push(chatId),
    onReviewChanges: () => {},
  })
}

test("a file changed in the worktree only one session works in becomes a card with that session's diff excerpt, status and title, and Open session opens that chat", async () => {
  const socket = fakeSocket()
  const opened: string[] = []
  view = await mountView(createElement(LiveChanges, { socket, opened }))
  expect(socket.topics).toEqual([{ type: "project-git", projectId: "p-alpha", chatId: "wt1" }])
  expect(view.container.querySelector("[data-file-change]")).toBeNull()

  await view.render(createElement(LiveChanges, { socket, opened }))
  socket.publish("wt1", readySnapshot([AUTH_FILE]))
  await view.render(createElement(LiveChanges, { socket, opened }))

  const cards = [...view.container.querySelectorAll("[data-file-change]")]
  expect(cards.map((card) => [card.getAttribute("data-file-change"), card.getAttribute("data-session")])).toEqual([["src/auth/session.ts", "wt1"]])
  const card = cards[0]
  if (!(card instanceof HTMLElement)) throw new Error("no card")
  expect(socket.commands).toContainEqual({ type: "project.readDiffPatch", projectId: "p-alpha", chatId: "wt1", path: "src/auth/session.ts" })
  expect(card.querySelector(".text-diff-del")?.textContent).toBe("− Removed: const TTL = 60")
  expect(card.querySelector(".text-diff-add")?.textContent).toBe("+ Added: const TTL = 3600")
  expect(card.textContent).toContain("Feature X on a worktree")
  expect(card.textContent).toContain("Idle")

  await clickOn(buttonNamed(card, "Open session Feature X on a worktree"))
  expect(opened).toEqual(["wt1"])
  expect(view.container.querySelector('[data-checkout="/work/alpha/kanna-app-wt/feature-x"]')).toBeNull()
  expect(view.container.querySelector('[data-checkout="/work/alpha/kanna-app"]')).not.toBeNull()
})

test("changes in the main checkout are not attributed to any of its sessions, so the page keeps the checkout list", async () => {
  useKannaStateStore.getState().setDiffSnapshotsByKey({ w1: readySnapshot([AUTH_FILE]), "p-alpha": readySnapshot([AUTH_FILE]) })
  const socket = fakeSocket()
  view = await mountView(createElement(LiveChanges, { socket, opened: [] }))
  expect(view.container.querySelector("[data-file-change]")).toBeNull()
  expect([...view.container.querySelectorAll("[data-checkout]")].map((node) => node.getAttribute("data-checkout"))).toEqual(["/work/alpha/kanna-app", "/work/alpha/kanna-app-wt/feature-x"])
  expect(socket.topics.every((topic) => topic.type === "project-git" && topic.chatId === "wt1")).toBe(true)
})

test("without any session attribution the Changes view is the checkout list it always was", async () => {
  const reviewed: string[] = []
  view = await mountView(createElement(ProjectChanges, { mainPath: MAIN_PATH, sessions: ALPHA_SESSIONS, homeDir: "", fileChanges: NO_FILE_CHANGES, onOpenSession: () => {}, onReviewChanges: (chatId: string) => reviewed.push(chatId) }))
  expect(view.container.querySelector("[data-file-change]")).toBeNull()
  expect(buttonNamed(view.container, "Review changes from Feature X on a worktree")).toBeTruthy()
  expect([...view.container.querySelectorAll("[data-checkout]")]).toHaveLength(2)
})

const NO_OPENED: string[] = []
const AUTH_FILE_V2: ChatDiffFile = { ...AUTH_FILE, patchDigest: "digest-auth-v2" }
const AUTH_PATCH_V2 = [
  "--- a/src/auth/session.ts",
  "+++ b/src/auth/session.ts",
  "@@ -1,3 +1,3 @@",
  "-const TTL = 3600",
  "+const TTL = 7200",
].join("\n")

async function settleReads(): Promise<void> {
  await act(async () => {})
}

function patchReadCount(socket: FakeSocket): number {
  return socket.commands.filter((command) => command.type === "project.readDiffPatch").length
}

function authCard(mounted: MountedView): HTMLElement {
  const card = mounted.container.querySelector('[data-file-change="src/auth/session.ts"]')
  if (!(card instanceof HTMLElement)) throw new Error("no auth card")
  return card
}

async function openChangesWith(socket: FakeSocket, file: ChatDiffFile): Promise<MountedView> {
  const mounted = await mountView(createElement(LiveChanges, { socket, opened: NO_OPENED }))
  socket.publish("wt1", readySnapshot([file]))
  await mounted.render(createElement(LiveChanges, { socket, opened: NO_OPENED }))
  return mounted
}

test("a failed patch read shows a notice with a Retry button instead of an empty diff, never re-reads on its own, and reads again on Retry and when the Changes view is reopened", async () => {
  const held = heldReads()
  const socket = fakeSocket(held.read)
  view = await openChangesWith(socket, AUTH_FILE)
  expect(patchReadCount(socket)).toBe(1)

  await act(async () => held.reads[0]?.reject(new Error("socket closed")))
  expect(authCard(view).textContent).toContain("Could not load this change.")
  expect(authCard(view).querySelector(".text-diff-add")).toBeNull()
  await view.render(createElement(LiveChanges, { socket, opened: NO_OPENED }))
  await settleReads()
  expect(patchReadCount(socket)).toBe(1)

  await clickOn(buttonNamed(authCard(view), "Retry loading the change to src/auth/session.ts"))
  expect(patchReadCount(socket)).toBe(2)
  expect(authCard(view).querySelector("[data-excerpt-failed]")).toBeNull()
  await act(async () => held.reads[1]?.reject(new Error("socket closed")))
  expect(authCard(view).textContent).toContain("Could not load this change.")
  expect(patchReadCount(socket)).toBe(2)

  await view.render(createElement(LiveChanges, { socket, opened: NO_OPENED, active: false }))
  await view.render(createElement(LiveChanges, { socket, opened: NO_OPENED, active: true }))
  expect(patchReadCount(socket)).toBe(3)
  await act(async () => held.reads[2]?.resolve(AUTH_PATCH))
  expect(authCard(view).querySelector("[data-excerpt-failed]")).toBeNull()
  expect(authCard(view).querySelector(".text-diff-add")?.textContent).toBe("+ Added: const TTL = 3600")
})

test("a read for a digest the session has since moved past is dropped when it lands late, and the current digest shows its own excerpt", async () => {
  const held = heldReads()
  const socket = fakeSocket(held.read)
  view = await openChangesWith(socket, AUTH_FILE)
  expect(held.reads).toHaveLength(1)

  socket.publish("wt1", readySnapshot([AUTH_FILE_V2]))
  await view.render(createElement(LiveChanges, { socket, opened: NO_OPENED }))
  expect(held.reads).toHaveLength(2)
  await act(async () => held.reads[1]?.resolve(AUTH_PATCH_V2))
  await act(async () => held.reads[0]?.resolve(AUTH_PATCH))

  expect(authCard(view).querySelector(".text-diff-add")?.textContent).toBe("+ Added: const TTL = 7200")
  expect(useDiffExcerptStore.getState().slots[fileChangeKey("p-alpha", "wt1", AUTH_FILE)]).toBeUndefined()
})

test("a read superseded by reopening the view cannot mark the newer read failed when its failure lands first", async () => {
  const held = heldReads()
  const socket = fakeSocket(held.read)
  view = await openChangesWith(socket, AUTH_FILE)
  await view.render(createElement(LiveChanges, { socket, opened: NO_OPENED, active: false }))
  await view.render(createElement(LiveChanges, { socket, opened: NO_OPENED, active: true }))
  expect(held.reads).toHaveLength(2)

  await act(async () => held.reads[0]?.reject(new Error("socket closed")))
  expect(authCard(view).querySelector("[data-excerpt-failed]")).toBeNull()
  await act(async () => held.reads[1]?.resolve(AUTH_PATCH))

  expect(authCard(view).querySelector("[data-excerpt-failed]")).toBeNull()
  expect(authCard(view).querySelector(".text-diff-add")?.textContent).toBe("+ Added: const TTL = 3600")
})

test("the excerpt cache keeps at most its limit of files, evicting the oldest reads but never a file the open view shows", () => {
  const store = useDiffExcerptStore.getState()
  const oldest = store.claim(["old-0", "old-1"])
  for (const request of oldest) useDiffExcerptStore.getState().settle(request, null)
  for (let index = 0; index < DIFF_EXCERPT_CACHE_LIMIT; index += 1) {
    const [request] = useDiffExcerptStore.getState().claim([`key-${index}`, "old-0"])
    if (request) useDiffExcerptStore.getState().settle(request, null)
  }
  const keys = Object.keys(useDiffExcerptStore.getState().slots)
  expect(keys).toHaveLength(DIFF_EXCERPT_CACHE_LIMIT)
  expect(keys).toContain("old-0")
  expect(keys).not.toContain("old-1")
  expect(keys).toContain(`key-${DIFF_EXCERPT_CACHE_LIMIT - 1}`)
})
