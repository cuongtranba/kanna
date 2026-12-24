import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement, useMemo } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import type { ChatDiffFile, ChatDiffSnapshot } from "#shared/git-diff-types.ts"
import type { ClientCommand, SubscriptionTopic } from "#shared/protocol.ts"
import { makeFakeCommandPort } from "#client/adapters/testing/makeFakePorts.ts"
import { buildSessionIndex, sessionsInProject } from "#client/lib/sessionIndex.ts"
import { buttonNamed, clickOn, mountView, typeInto, type MountedView } from "#client/lib/testing/mountView.tsx"
import { WORKSPACE_DATA, fixtureChat } from "#client/lib/testing/workspaceFixture.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { ProjectView, type ProjectSection } from "#client/app/ProjectPage.tsx"
import { DiffExcerptLines, ProjectChanges } from "#client/app/project/ProjectChanges.tsx"
import { EXCERPT_LOADING, fileChangeKey, NO_FILE_CHANGES } from "#client/app/project/projectFileChanges.ts"
import { DIFF_EXCERPT_CACHE_LIMIT, useDiffExcerptReads, useDiffExcerptStore, useProjectFileChanges, type ProjectChangesSocket } from "#client/app/project/useProjectFileChanges.ts"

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
  useDiffExcerptStore.setState({ slots: {}, generation: 0, claims: {} })
  useSessionScopeStore.getState().reset()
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
  const oldest = store.claim("view", ["old-0", "old-1"])
  for (const request of oldest) useDiffExcerptStore.getState().settle(request, null)
  for (let index = 0; index < DIFF_EXCERPT_CACHE_LIMIT; index += 1) {
    const [request] = useDiffExcerptStore.getState().claim("view", [`key-${index}`, "old-0"])
    if (request) useDiffExcerptStore.getState().settle(request, null)
  }
  const keys = Object.keys(useDiffExcerptStore.getState().slots)
  expect(keys).toHaveLength(DIFF_EXCERPT_CACHE_LIMIT)
  expect(keys).toContain("old-0")
  expect(keys).not.toContain("old-1")
  expect(keys).toContain(`key-${DIFF_EXCERPT_CACHE_LIMIT - 1}`)
})


function TwoViews({ socket, showFirst }: { readonly socket: ProjectChangesSocket; readonly showFirst: boolean }) {
  return createElement("div", null,
    showFirst ? createElement("section", { key: "first", "data-view": "first" }, createElement(LiveChanges, { socket, opened: NO_OPENED })) : null,
    createElement("section", { key: "second", "data-view": "second" }, createElement(LiveChanges, { socket, opened: NO_OPENED })),
  )
}

function cardIn(mounted: MountedView, viewName: string): HTMLElement {
  const card = mounted.container.querySelector(`[data-view="${viewName}"] [data-file-change="src/auth/session.ts"]`)
  if (!(card instanceof HTMLElement)) throw new Error(`no card in ${viewName}`)
  return card
}

test("two open Changes views of one project share a single patch read, and closing one while it is in flight still lets the other show the excerpt", async () => {
  const held = heldReads()
  const socket = fakeSocket(held.read)
  view = await mountView(createElement(TwoViews, { socket, showFirst: true }))
  socket.publish("wt1", readySnapshot([AUTH_FILE]))
  await view.render(createElement(TwoViews, { socket, showFirst: true }))
  expect(held.reads).toHaveLength(1)

  await view.render(createElement(TwoViews, { socket, showFirst: false }))
  await act(async () => held.reads[0]?.resolve(AUTH_PATCH))

  expect(held.reads).toHaveLength(1)
  expect(cardIn(view, "second").querySelector(".text-diff-add")?.textContent).toBe("+ Added: const TTL = 3600")
})

test("a view that moves on to other files never abandons a read another view is still waiting for", () => {
  const store = useDiffExcerptStore.getState()
  const [first] = store.claim("first", ["p-alpha\u0000wt1\u0000a.ts\u0000d1"])
  const [second] = useDiffExcerptStore.getState().claim("second", ["p-beta\u0000wt9\u0000b.ts\u0000d2"])
  useDiffExcerptStore.getState().claim("first", [])
  useDiffExcerptStore.getState().release("first")
  if (!first || !second) throw new Error("no reads started")
  useDiffExcerptStore.getState().settle(second, null)

  const slots = useDiffExcerptStore.getState().slots
  expect(slots[second.key]?.read).toEqual({ status: "loaded", excerpt: null })
  expect(slots[first.key]).toBeUndefined()
})

const BETA_MAIN_PATH = "/work/beta/kanna-app"
const BETA_SESSIONS = sessionsInProject(buildSessionIndex(WORKSPACE_DATA).sessions, "p-beta")

function LiveProject({ socket, projectId, section }: { readonly socket: ProjectChangesSocket; readonly projectId: "p-alpha" | "p-beta"; readonly section: ProjectSection }) {
  const alpha = projectId === "p-alpha"
  const mainPath = alpha ? MAIN_PATH : BETA_MAIN_PATH
  const sessions = alpha ? ALPHA_SESSIONS : BETA_SESSIONS
  const fileChanges = useProjectFileChanges(socket, projectId, mainPath, sessions, section === "changes")
  return createElement(ProjectView, {
    project: { projectId, label: alpha ? "kanna-app · alpha" : "kanna-app · beta", localPath: mainPath, starred: false, folderMissing: false, displayPath: mainPath },
    section,
    sessions,
    stacks: [],
    nowMs: 1_000,
    onNavigate: () => {},
    onOpenChat: () => {},
    onStart: async () => "chat-new",
    onOpenStarted: () => {},
    onReviewChanges: () => {},
    onToggleStar: async () => {},
    fileChanges,
  })
}

function composerOf(mounted: MountedView): HTMLTextAreaElement {
  const field = mounted.container.querySelector("textarea")
  if (!(field instanceof HTMLTextAreaElement)) throw new Error("no composer")
  return field
}

test("switching the Changes view to another project mid-read drops the late result, reads the first project's file once more on return without looping, keeps the card on its own session, and keeps each project's draft", async () => {
  const held = heldReads()
  const socket = fakeSocket(held.read)
  view = await mountView(createElement(LiveProject, { socket, projectId: "p-alpha", section: "overview" }))
  await typeInto(composerOf(view), "Ship the alpha auth change")
  await view.render(createElement(LiveProject, { socket, projectId: "p-alpha", section: "changes" }))
  socket.publish("wt1", readySnapshot([AUTH_FILE]))
  await view.render(createElement(LiveProject, { socket, projectId: "p-alpha", section: "changes" }))
  expect(held.reads).toHaveLength(1)

  await view.render(createElement(LiveProject, { socket, projectId: "p-beta", section: "changes" }))
  await act(async () => held.reads[0]?.resolve(AUTH_PATCH))
  expect(view.container.querySelector("[data-file-change]")).toBeNull()
  expect(useDiffExcerptStore.getState().slots[fileChangeKey("p-alpha", "wt1", AUTH_FILE)]).toBeUndefined()
  await view.render(createElement(LiveProject, { socket, projectId: "p-beta", section: "overview" }))
  expect(composerOf(view).value).toBe("")

  await view.render(createElement(LiveProject, { socket, projectId: "p-alpha", section: "changes" }))
  await settleReads()
  expect(held.reads).toHaveLength(2)
  await act(async () => held.reads[1]?.resolve(AUTH_PATCH))
  await settleReads()
  expect(held.reads).toHaveLength(2)
  expect(authCard(view).getAttribute("data-session")).toBe("wt1")
  expect(authCard(view).querySelector(".text-diff-add")?.textContent).toBe("+ Added: const TTL = 3600")

  await view.render(createElement(LiveProject, { socket, projectId: "p-alpha", section: "overview" }))
  expect(composerOf(view).value).toBe("Ship the alpha auth change")
})


function PinnedFileReads({ socket, label }: { readonly socket: ProjectChangesSocket; readonly label: string }) {
  const key = fileChangeKey("p-alpha", "wt1", AUTH_FILE)
  const targets = useMemo(() => [{ key, chatId: "wt1", path: AUTH_FILE.path }], [key])
  useDiffExcerptReads(socket, "p-alpha", targets, true)
  const excerpt = useDiffExcerptStore((store) => store.slots[key]?.read ?? EXCERPT_LOADING)
  return createElement("div", { "data-pane": label }, createElement(DiffExcerptLines, { change: { key, file: AUTH_FILE, excerpt } }))
}

function paneOf(mounted: MountedView, label: string): HTMLElement {
  const pane = mounted.container.querySelector(`[data-pane="${label}"]`)
  if (!(pane instanceof HTMLElement)) throw new Error(`no pane ${label}`)
  return pane
}

test("Retry in a view whose file list never changes after a failed read issues exactly one new read and shows the excerpt, even with a second view of the same file open", async () => {
  const held = heldReads()
  const socket = fakeSocket(held.read)
  const panes = () => createElement("div", null, createElement(PinnedFileReads, { socket, label: "a" }), createElement(PinnedFileReads, { socket, label: "b" }))
  view = await mountView(panes())
  expect(patchReadCount(socket)).toBe(1)

  await act(async () => held.reads[0]?.reject(new Error("socket closed")))
  expect(paneOf(view, "a").textContent).toContain("Could not load this change.")
  expect(paneOf(view, "b").textContent).toContain("Could not load this change.")
  await view.render(panes())
  await settleReads()
  expect(patchReadCount(socket)).toBe(1)

  await clickOn(buttonNamed(paneOf(view, "b"), "Retry loading the change to src/auth/session.ts"))
  expect(patchReadCount(socket)).toBe(2)
  await act(async () => held.reads[1]?.resolve(AUTH_PATCH))
  for (const label of ["a", "b"]) {
    expect(paneOf(view, label).querySelector("[data-excerpt-failed]")).toBeNull()
    expect(paneOf(view, label).querySelector(".text-diff-add")?.textContent).toBe("+ Added: const TTL = 3600")
  }
  await settleReads()
  expect(patchReadCount(socket)).toBe(2)
})

test("change cards list the most recently active session first, as the Sessions list does, whatever order the checkout paths sort in", async () => {
  const older = { ...fixtureChat("wt2", "Bugfix Y on a worktree", "idle", MAIN_PATH, 300), checkoutPath: "/work/alpha/kanna-app-wt/a-bugfix" }
  const sessions = sessionsInProject(buildSessionIndex({ ...WORKSPACE_DATA, projectGroups: WORKSPACE_DATA.projectGroups.map((group) => (group.groupKey === "p-alpha" ? { ...group, chats: [...group.chats, older] } : group)) }).sessions, "p-alpha")
  const socket = fakeSocket()
  function Cards() {
    const fileChanges = useProjectFileChanges(socket, "p-alpha", MAIN_PATH, sessions, true)
    return createElement(ProjectChanges, { mainPath: MAIN_PATH, sessions, homeDir: "", fileChanges, onOpenSession: () => {}, onReviewChanges: () => {} })
  }
  view = await mountView(createElement(Cards))
  socket.publish("wt2", readySnapshot([{ ...AUTH_FILE, path: "src/bugfix.ts", patchDigest: "digest-bugfix" }]))
  socket.publish("wt1", readySnapshot([AUTH_FILE]))
  await view.render(createElement(Cards))
  expect([...view.container.querySelectorAll("[data-file-change]")].map((card) => card.getAttribute("data-session"))).toEqual(["wt1", "wt2"])
})
