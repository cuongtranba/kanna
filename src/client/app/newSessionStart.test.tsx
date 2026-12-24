import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import { makeFakeDomPort, makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"
import { buttonNamed, clickOn, mountView, typeInto, type MountedView } from "#client/lib/testing/mountView.tsx"
import { WORKSPACE_DATA } from "#client/lib/testing/workspaceFixture.ts"
import type { WebSocketLike, WebSocketPort } from "#client/ports/webSocketPort.ts"
import { useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { FULL_ACCESS_HARNESS } from "#shared/harness-profile.ts"
import { getProviderCatalog, type AgentProvider } from "#shared/types.ts"
import { KannaSocketProvider } from "#client/app/KannaSocketProvider.tsx"
import { SessionStartComposer } from "#client/app/SessionStartComposer.tsx"
import { KannaSocket } from "#client/app/socket.ts"
import { useSessionStarter } from "#client/app/useSessionStarter.ts"

const PROJECTS = [
  { projectId: "p-alpha", label: "kanna-app · alpha", localPath: "/work/alpha/kanna-app", starred: false, folderMissing: false, displayPath: "/work/alpha/kanna-app" },
  { projectId: "p-beta", label: "kanna-app · beta", localPath: "/work/beta/kanna-app", starred: false, folderMissing: false, displayPath: "/work/beta/kanna-app" },
]

let view: MountedView | null = null
let socket: KannaSocket | null = null

afterEach(() => {
  view?.unmount()
  view = null
  socket?.dispose()
  socket = null
  useSessionScopeStore.getState().reset()
  useKannaStateStore.setState(useKannaStateStore.getInitialState())
  useChatPreferencesStore.setState(useChatPreferencesStore.getInitialState())
  window.sessionStorage.clear()
})

interface SentStart {
  projectId: string
  provider: string
  model: string
}

function serverThatFinds(projectId: string) {
  const starts: SentStart[] = []
  let deliver: (event: MessageEvent) => void = () => {}
  const answerTo = (command: { type: string } & SentStart) => {
    if (command.type === "project.route") return { sure: true, projectIds: [projectId] }
    if (command.type !== "chat.send") return null
    starts.push({ projectId: command.projectId, provider: command.provider, model: command.model })
    return { chatId: "chat-1" }
  }
  const ws: WebSocketLike = {
    readyState: 1,
    send: (data) => {
      const envelope = JSON.parse(String(data))
      if (envelope.type !== "command") return
      const result = answerTo(envelope.command)
      queueMicrotask(() => deliver(new MessageEvent("message", { data: JSON.stringify({ v: 1, type: "ack", id: envelope.id, result }) })))
    },
    close: () => {},
    addEventListener: (type: string, listener: (event: MessageEvent) => void) => {
      if (type === "message") deliver = listener
    },
  }
  const webSocket: WebSocketPort = { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3, create: () => ws }
  socket = new KannaSocket("ws://localhost/ws", { dom: makeFakeDomPort(), timer: makeFakeTimerPort(), webSocket })
  socket.start()
  return { starts, socket }
}

function HomeComposer() {
  const starter = useSessionStarter()
  return createElement(SessionStartComposer, { scope: "home", projects: PROJECTS, onRoute: starter.route, onStart: starter.start, onOpen: () => {} })
}

async function mountHome(foundProjectId: string, betaModel?: string) {
  const harness = betaModel === undefined ? FULL_ACCESS_HARNESS : { ...FULL_ACCESS_HARNESS, defaults: { claude: { model: betaModel } } }
  useKannaStateStore.setState({
    sidebarData: { ...WORKSPACE_DATA, projectGroups: WORKSPACE_DATA.projectGroups.map((group) => (group.groupKey === "p-beta" ? { ...group, harness } : group)) },
  })
  const server = serverThatFinds(foundProjectId)
  view = await mountView(createElement(KannaSocketProvider, { socket: server.socket, children: createElement(HomeComposer) }))
  return { container: view.container, starts: server.starts }
}

function select(container: HTMLElement, label: string): HTMLSelectElement {
  const found = container.querySelector(`select[aria-label="${label}"]`)
  if (!(found instanceof HTMLSelectElement)) throw new Error(`no ${label} picker`)
  return found
}

async function choose(picker: HTMLSelectElement, value: string) {
  await act(async () => {
    picker.value = value
    picker.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

function modelTrigger(container: HTMLElement): HTMLButtonElement {
  const trigger = container.querySelector('button[aria-haspopup="dialog"]')
  if (!(trigger instanceof HTMLButtonElement)) throw new Error("no model picker")
  return trigger
}

async function chooseModel(container: HTMLElement, provider: AgentProvider, label: string) {
  await clickOn(modelTrigger(container))
  await clickOn(buttonNamed(document.body, `${label}${getProviderCatalog(provider).label}`))
}

async function send(container: HTMLElement, text: string) {
  const field = container.querySelector("textarea")
  if (!field) throw new Error("no draft field")
  await typeInto(field, text)
  await clickOn(buttonNamed(container, "Start and send"))
}

function modelOf(provider: AgentProvider, differentFrom: string) {
  const model = getProviderCatalog(provider).models.find((candidate) => candidate.id !== differentFrom)
  if (!model) throw new Error(`${provider} needs a second model`)
  return model
}

test("on Home with Auto, a model picked before sending is the model the session starts with, whichever project Kanna finds", async () => {
  const own = useChatPreferencesStore.getState().providerDefaults.claude.model
  const picked = modelOf("codex", useChatPreferencesStore.getState().providerDefaults.codex.model)
  const { container, starts } = await mountHome("p-beta", own)
  await chooseModel(container, "codex", picked.label)
  expect(select(container, "Agent").value).toBe("codex")
  expect(modelTrigger(container).textContent).toBe(picked.label)
  await send(container, "Fix the beta importer")
  expect(starts).toEqual([{ projectId: "p-beta", provider: "codex", model: picked.id }])
})

test("on Home with Auto and nothing picked, or the pick undone, the session starts with the found project's own agent and model", async () => {
  const projectModel = modelOf("claude", useChatPreferencesStore.getState().providerDefaults.claude.model)
  const { container, starts } = await mountHome("p-beta", projectModel.id)
  const own = { projectId: "p-beta", provider: "claude", model: projectModel.id }
  await send(container, "Fix the beta importer")
  expect(starts).toEqual([own])
  await choose(select(container, "Agent"), "codex")
  await choose(select(container, "Agent"), "")
  await send(container, "Fix the beta exporter")
  expect(starts).toEqual([own, own])
})

test("regression: a model picked for a project that has its own default model is not replaced by that default when the session starts", async () => {
  const projectModel = modelOf("claude", useChatPreferencesStore.getState().providerDefaults.claude.model)
  const picked = modelOf("claude", projectModel.id)
  const { container, starts } = await mountHome("p-alpha", projectModel.id)
  await choose(select(container, "Project for the new session"), "p-beta")
  expect(modelTrigger(container).textContent).toBe(projectModel.label)
  await chooseModel(container, "claude", picked.label)
  await send(container, "Plan the release")
  expect(starts).toEqual([{ projectId: "p-beta", provider: "claude", model: picked.id }])
})
