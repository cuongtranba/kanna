import { afterEach, expect, test } from "vite-plus/test"
import { StrictMode, act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import type { ChatDiffSnapshot, SidebarProjectGroup } from "#shared/types.ts"
import { RightSidebar } from "#client/components/chat-ui/RightSidebar.tsx"
import { AppDialogProvider } from "#client/components/ui/app-dialog.tsx"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { makeFakeDomPort, makeFakeTimerPort } from "#client/lib/testing/fakePorts.ts"
import { typeInto } from "#client/lib/testing/workspaceFixture.ts"
import type { WebSocketLike, WebSocketPort } from "#client/ports/webSocketPort.ts"
import { useDiffCommitStore } from "#client/stores/diffCommitStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useRightSidebarStore } from "#client/stores/rightSidebarStore.ts"
import { useRightSidebarUiStore } from "#client/stores/rightSidebarUiStore.ts"
import { KannaSocket } from "#client/app/socket.ts"
import { useRightSidebarProps, type RightSidebarSessionState } from "#client/app/ChatPage/useRightSidebarProps.ts"

const MAIN_PATH = "/work/app"
const WORKTREE_PATH = "/work/.kanna-worktrees/app/feature-x"

const APP_GROUP: SidebarProjectGroup = { groupKey: "p-app", localPath: MAIN_PATH, chats: [], previewChats: [], olderChats: [], defaultCollapsed: false }

const DIFFS: ChatDiffSnapshot = {
  status: "ready",
  branchName: "main",
  defaultBranchName: "main",
  files: [{ path: "src/app.ts", changeType: "modified", isUntracked: false, additions: 1, deletions: 1, patchDigest: "d1" }],
  branchHistory: { entries: [] },
}

function recordingSocket() {
  const sent: string[] = []
  const ws: WebSocketLike = { readyState: 1, send: (data) => { sent.push(data) }, close: () => {}, addEventListener: () => {} }
  const webSocket: WebSocketPort = { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3, create: () => ws }
  const socket = new KannaSocket("ws://localhost/ws", { dom: makeFakeDomPort(), timer: makeFakeTimerPort(), webSocket })
  socket.start()
  return { socket, sent }
}

const GIT_MUTATIONS = new Set(["chat.discardDiffFile", "chat.checkoutBranch", "chat.mergeBranch", "chat.ignoreDiffFile"])

function sentMutations(sent: string[]): Array<{ type: string; chatId?: string; path?: string }> {
  return sent.map((frame) => JSON.parse(frame)).filter((envelope) => envelope.type === "command" && GIT_MUTATIONS.has(envelope.command.type)).map((envelope) => envelope.command)
}

interface Mounted {
  root: Root
  container: HTMLElement
  socket: KannaSocket
  sent: string[]
  props: () => NonNullable<ReturnType<typeof useRightSidebarProps>["props"]>
  show: (chatId: string, localPath: string, options?: ShowOptions) => Promise<void>
  removePane: () => Promise<void>
}

interface ShowOptions {
  readonly visible?: boolean
  readonly strict?: boolean
}

let mounted: Mounted | null = null

afterEach(async () => {
  if (mounted) {
    const { root, container, socket } = mounted
    await act(async () => root.unmount())
    container.remove()
    socket.dispose()
  }
  mounted = null
  useDiffCommitStore.setState({ checkedPathsByProjectId: {} })
  useRightSidebarStore.setState({ projectUi: {}, projects: {} })
  useRightSidebarUiStore.setState({ mergeModalOpen: false, branchSwitcherOpen: false })
})

async function mount(): Promise<Mounted> {
  useKannaStateStore.setState({ sidebarData: { starredProjectGroups: [], projectGroups: [APP_GROUP], stacks: [] } })
  const { socket, sent } = recordingSocket()
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  const latest: { props: ReturnType<typeof useRightSidebarProps>["props"] } = { props: null }
  const ports = { dom: makeFakeDomPort(), timer: makeFakeTimerPort() }

  function Harness({ state, visible }: { state: RightSidebarSessionState; visible: boolean }) {
    const { props } = useRightSidebarProps({ state, projectId: "p-app", showRightSidebar: visible, ports })
    latest.props = props
    return props && visible ? createElement(RightSidebar, props) : null
  }

  const stateFor = (chatId: string, localPath: string): RightSidebarSessionState => ({
    activeChatId: chatId,
    runtime: { localPath },
    navbarLocalPath: localPath,
    socket,
    chatDiffSnapshot: DIFFS,
    isProcessing: false,
    editorLabel: "Cursor",
    handleOpenLocalLink: async () => {},
    handleCopyPath: async () => {},
    handleOpenExternalPath: async () => {},
  })

  const show = async (chatId: string, localPath: string, options: ShowOptions = {}) => {
    const harness = createElement(Harness, { state: stateFor(chatId, localPath), visible: options.visible ?? true })
    const pane = options.strict ? createElement(StrictMode, null, harness) : harness
    await act(async () => {
      root.render(createElement(AppDialogProvider, null, createElement(TooltipProvider, null, pane)))
    })
  }

  const removePane = async () => {
    await act(async () => {
      root.render(createElement(AppDialogProvider, null, createElement(TooltipProvider, null)))
    })
  }

  mounted = {
    root,
    container,
    socket,
    sent,
    show,
    removePane,
    props: () => {
      if (!latest.props) throw new Error("no sidebar props")
      return latest.props
    },
  }
  return mounted
}

function openDialogTitles(): string[] {
  return [...document.body.querySelectorAll('[role="dialog"], [role="alertdialog"]')].map((node) => node.querySelector("h2")?.textContent ?? "")
}

async function showChangesView(container: HTMLElement) {
  const changesTab = [...container.querySelectorAll("button")].find((node) => node.textContent === "Changes")
  if (!changesTab) return
  await act(async () => {
    changesTab.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  })
}

function commitMessage(container: HTMLElement): HTMLInputElement {
  const field = container.querySelector('input[placeholder="Commit message (override)"]')
  if (!(field instanceof HTMLInputElement)) throw new Error("no commit message field")
  return field
}

async function confirmOpenDialog(label: string) {
  const button = [...document.body.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].find((node) => node.textContent?.trim() === label)
  if (!button) throw new Error(`no dialog button ${label}`)
  await act(async () => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  })
}

test("confirming a discard while the panel still shows checkout A sends one discard for A", async () => {
  const view = await mount()
  await view.show("chat-a", MAIN_PATH)
  await act(async () => { void view.props().fileActions.onDiscardFile("src/app.ts") })
  expect(openDialogTitles()).toEqual(["Discard Changes"])
  await confirmOpenDialog("Discard")
  expect(sentMutations(view.sent)).toEqual([expect.objectContaining({ type: "chat.discardDiffFile", chatId: "chat-a", path: "src/app.ts" })])
})

test("a discard confirmation opened for A is dismissed when the panel moves to B, and nothing is discarded in either checkout", async () => {
  const view = await mount()
  await view.show("chat-a", MAIN_PATH)
  await act(async () => { void view.props().fileActions.onDiscardFile("src/app.ts") })
  expect(openDialogTitles()).toEqual(["Discard Changes"])
  await view.show("chat-b", WORKTREE_PATH)
  expect(openDialogTitles()).toEqual([])
  expect(sentMutations(view.sent)).toEqual([])
})

test("a discard confirmation opened for A is dismissed after A → B → A, A's draft and selection survive, and nothing is discarded", async () => {
  const view = await mount()
  await view.show("chat-a", MAIN_PATH)
  await showChangesView(view.container)
  await typeInto(commitMessage(view.container), "fix: rail spacing")
  const ownerA = `p-app@${MAIN_PATH}`
  await act(async () => { useDiffCommitStore.getState().toggleChecked(ownerA, "src/app.ts") })
  await act(async () => { void view.props().fileActions.onDiscardFile("src/app.ts") })
  await view.show("chat-b", WORKTREE_PATH)
  await view.show("chat-a", MAIN_PATH)
  expect(openDialogTitles()).toEqual([])
  expect(sentMutations(view.sent)).toEqual([])
  expect(commitMessage(view.container).value).toBe("fix: rail spacing")
  expect(useDiffCommitStore.getState().checkedPathsByProjectId[ownerA]).toEqual({ "src/app.ts": false })
})

test("a bring-changes confirmation for a branch checkout in A is dismissed when the panel moves to B, and no checkout runs", async () => {
  const view = await mount()
  await view.show("chat-a", MAIN_PATH)
  await act(async () => {
    void view.props().onCheckoutBranch({ id: "local:feature-y", kind: "local", name: "feature-y", displayName: "feature-y" })
  })
  expect(openDialogTitles()).toEqual(["Bring Changes?"])
  await view.show("chat-b", WORKTREE_PATH)
  expect(openDialogTitles()).toEqual([])
  expect(sentMutations(view.sent)).toEqual([])
})

test("a merge dialog opened for A closes when the panel moves to B, so its Merge button can never act on B", async () => {
  const view = await mount()
  await view.show("chat-a", MAIN_PATH)
  await act(async () => { useRightSidebarUiStore.getState().setMergeModalOpen(true) })
  expect(openDialogTitles().length).toBe(1)
  await view.show("chat-b", WORKTREE_PATH)
  expect(openDialogTitles()).toEqual([])
  expect(sentMutations(view.sent)).toEqual([])
})

function dialogButton(label: string): HTMLButtonElement {
  const button = [...document.body.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].find((node) => node.textContent?.trim() === label)
  if (!(button instanceof HTMLButtonElement)) throw new Error(`no dialog button ${label}`)
  return button
}

async function pressLate(button: HTMLButtonElement) {
  await act(async () => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  })
}

test("under StrictMode a confirmed discard still sends exactly one discard for the checkout on screen", async () => {
  const view = await mount()
  await view.show("chat-a", MAIN_PATH, { strict: true })
  await act(async () => { void view.props().fileActions.onDiscardFile("src/app.ts") })
  await view.show("chat-a", MAIN_PATH, { strict: true })
  expect(openDialogTitles()).toEqual(["Discard Changes"])
  await confirmOpenDialog("Discard")
  expect(sentMutations(view.sent)).toEqual([expect.objectContaining({ type: "chat.discardDiffFile", chatId: "chat-a", path: "src/app.ts" })])
})

test("removing the pane dismisses a pending discard, and pressing its stale Discard button afterwards discards nothing", async () => {
  const view = await mount()
  await view.show("chat-a", MAIN_PATH)
  await act(async () => { void view.props().fileActions.onDiscardFile("src/app.ts") })
  const staleDiscard = dialogButton("Discard")
  await view.removePane()
  expect(openDialogTitles()).toEqual([])
  await pressLate(staleDiscard)
  expect(sentMutations(view.sent)).toEqual([])
})

test("removing the pane dismisses pending ignore-file, ignore-folder and bring-changes prompts, and late presses send nothing", async () => {
  const view = await mount()
  await view.show("chat-a", MAIN_PATH)
  await act(async () => { void view.props().fileActions.onIgnoreFile("src/app.ts") })
  const staleIgnore = dialogButton("Ignore")
  await view.removePane()
  await pressLate(staleIgnore)
  await view.show("chat-a", MAIN_PATH)
  await act(async () => { void view.props().fileActions.onIgnoreFolder("src/nested/app.ts") })
  const staleFolder = dialogButton("Ignore")
  await view.removePane()
  await pressLate(staleFolder)
  await view.show("chat-a", MAIN_PATH)
  await act(async () => {
    void view.props().onCheckoutBranch({ id: "local:feature-y", kind: "local", name: "feature-y", displayName: "feature-y" })
  })
  const staleBring = dialogButton("Bring Changes")
  await view.removePane()
  await pressLate(staleBring)
  expect(openDialogTitles()).toEqual([])
  expect(sentMutations(view.sent)).toEqual([])
})

test("closing the Changes panel dismisses a pending discard and a merge dialog; reopening shows neither, keeps the draft and selection, and discards nothing", async () => {
  const view = await mount()
  await view.show("chat-a", MAIN_PATH)
  await showChangesView(view.container)
  await typeInto(commitMessage(view.container), "fix: rail spacing")
  const ownerA = `p-app@${MAIN_PATH}`
  await act(async () => { useDiffCommitStore.getState().toggleChecked(ownerA, "src/app.ts") })
  await act(async () => { void view.props().fileActions.onDiscardFile("src/app.ts") })
  const staleDiscard = dialogButton("Discard")
  await view.show("chat-a", MAIN_PATH, { visible: false })
  expect(openDialogTitles()).toEqual([])
  await pressLate(staleDiscard)
  await view.show("chat-a", MAIN_PATH)
  await act(async () => { useRightSidebarUiStore.getState().setMergeModalOpen(true) })
  await view.show("chat-a", MAIN_PATH, { visible: false })
  await view.show("chat-a", MAIN_PATH)
  await showChangesView(view.container)
  expect(openDialogTitles()).toEqual([])
  expect(sentMutations(view.sent)).toEqual([])
  expect(commitMessage(view.container).value).toBe("fix: rail spacing")
  expect(useDiffCommitStore.getState().checkedPathsByProjectId[ownerA]).toEqual({ "src/app.ts": false })
})
