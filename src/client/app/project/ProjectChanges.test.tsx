import { afterEach, expect, test } from "vite-plus/test"
import { createElement } from "react"
import "../../lib/testing/setupHappyDom"
import type { ChatDiffFile, ChatDiffSnapshot } from "../../../shared/git-diff-types"
import type { ClientCommand, SubscriptionTopic } from "../../../shared/protocol"
import { makeFakeCommandPort } from "../../adapters/testing/makeFakePorts"
import { buildSessionIndex, sessionsInProject } from "../../lib/sessionIndex"
import { WORKSPACE_DATA, buttonNamed, clickOn, mountView, type MountedView } from "../../lib/testing/workspaceFixture"
import { useKannaStateStore } from "../../stores/kannaStateStore"
import { ProjectChanges } from "./ProjectChanges"
import { NO_FILE_CHANGES } from "./projectFileChanges"
import { useDiffExcerptStore, useProjectFileChanges, type ProjectChangesSocket } from "./useProjectFileChanges"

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
  useDiffExcerptStore.setState({ excerpts: {}, requested: {} })
})

function readySnapshot(files: ChatDiffFile[]): ChatDiffSnapshot {
  return { status: "ready", files }
}

interface FakeSocket extends ProjectChangesSocket {
  readonly topics: SubscriptionTopic[]
  readonly commands: ClientCommand[]
  publish(chatId: string, snapshot: ChatDiffSnapshot): void
}

function fakeSocket(): FakeSocket {
  const topics: SubscriptionTopic[] = []
  const port = makeFakeCommandPort((command) => (command.type === "project.readDiffPatch" ? { patch: AUTH_PATCH } : undefined))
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

function LiveChanges({ socket, opened }: { readonly socket: ProjectChangesSocket; readonly opened: string[] }) {
  const fileChanges = useProjectFileChanges(socket, "p-alpha", MAIN_PATH, ALPHA_SESSIONS, true)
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
