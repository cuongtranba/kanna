import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import { makeFakeDomPort, makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"
import { chooseProvider, chooseSetting, shownSettings } from "#client/lib/testing/composerSettings.ts"
import { buttonNamed, clickOn, mountView, richTextOf, typeInto, type MountedView } from "#client/lib/testing/mountView.tsx"
import { WORKSPACE_DATA } from "#client/lib/testing/workspaceFixture.ts"
import { uploadFile } from "#client/lib/uploadFile.adapter.ts"
import type { WebSocketLike, WebSocketPort } from "#client/ports/webSocketPort.ts"
import { currentModelFor, useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { defaultAppSettingsSnapshot } from "#server/app-settings.ts"
import { CLOUD_ENVIRONMENT_ID, defaultRunEnvironment, LOCAL_ENVIRONMENT_ID } from "#shared/run-environments/settings.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { FULL_ACCESS_HARNESS } from "#shared/harness-profile.ts"
import { CODEX_REASONING_OPTIONS, getProviderCatalog, type AgentProvider } from "#shared/types.ts"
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
  useAppSettingsStore.setState(useAppSettingsStore.getInitialState())
  window.sessionStorage.clear()
})

interface SentStart {
  projectId: string
  provider: string
  model: string
}

interface StartDetails {
  environmentId?: string
  modelOptions?: Record<string, { reasoningEffort?: string }>
  planMode?: boolean
  attachments?: Array<{ displayName: string }>
}

const NEVER_UPLOADS: typeof uploadFile = () => {
  throw new Error("this test attaches no file")
}

function serverThatFinds(projectId: string) {
  const starts: SentStart[] = []
  const details: StartDetails[] = []
  let deliver: (event: MessageEvent) => void = () => {}
  const answerTo = (command: { type: string } & SentStart & StartDetails) => {
    if (command.type === "project.route") return { sure: true, projectIds: [projectId] }
    if (command.type !== "chat.send") return null
    starts.push({ projectId: command.projectId, provider: command.provider, model: command.model })
    details.push({ environmentId: command.environmentId, modelOptions: command.modelOptions, planMode: command.planMode, attachments: command.attachments })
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
  return { starts, details, socket }
}

function HomeComposer({ upload }: { upload: typeof uploadFile }) {
  const starter = useSessionStarter(upload)
  return createElement(SessionStartComposer, { scope: "home", projects: PROJECTS, onRoute: starter.route, onStart: starter.start, onOpen: () => {} })
}

async function mountHome(foundProjectId: string, betaModel?: string, upload = NEVER_UPLOADS) {
  const harness = betaModel === undefined ? FULL_ACCESS_HARNESS : { ...FULL_ACCESS_HARNESS, defaults: { claude: { model: betaModel } } }
  useKannaStateStore.setState({
    sidebarData: { ...WORKSPACE_DATA, projectGroups: WORKSPACE_DATA.projectGroups.map((group) => (group.groupKey === "p-beta" ? { ...group, harness } : group)) },
  })
  const server = serverThatFinds(foundProjectId)
  view = await mountView(createElement(KannaSocketProvider, { socket: server.socket, children: createElement(HomeComposer, { upload }) }))
  return { container: view.container, starts: server.starts, details: server.details }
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

function draftField(container: HTMLElement): Element {
  const field = container.querySelector('[role="textbox"]')
  if (!field) throw new Error("no draft field")
  return field
}

async function attach(container: HTMLElement, name: string) {
  const input = container.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) throw new Error("no file input")
  Object.defineProperty(input, "files", { configurable: true, value: [new File([name], name, { type: "text/plain" })] })
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

function modelLabel(provider: AgentProvider, id: string): string {
  return getProviderCatalog(provider).models.find((model) => model.id === id)?.label ?? id
}

async function send(container: HTMLElement, text: string) {
  await typeInto(draftField(container), text)
  await clickOn(buttonNamed(container, "Start and send"))
}

function modelOf(provider: AgentProvider, differentFrom: string) {
  const model = getProviderCatalog(provider).models.find((candidate) => candidate.id !== differentFrom)
  if (!model) throw new Error(`${provider} needs a second model`)
  return model
}

test("on Home with Auto, the agent, model, effort and mode set in the composer are what the session starts with, whichever project Kanna finds", async () => {
  const own = useChatPreferencesStore.getState().providerDefaults
  const codexModel = currentModelFor("codex", own.codex.model)
  const picked = modelOf("codex", codexModel)
  const effort = CODEX_REASONING_OPTIONS.find((option) => option.id !== own.codex.modelOptions.reasoningEffort)
  if (!effort) throw new Error("codex needs a second effort")
  const { container, starts, details } = await mountHome("p-beta")
  await chooseProvider(container, "Codex")
  await chooseSetting(container, modelLabel("codex", codexModel), picked.label)
  await chooseSetting(container, shownSettings(container)[1] ?? "", effort.label)
  await chooseSetting(container, "Full access", "Plan mode")
  await send(container, "Fix the beta importer")
  expect(starts).toEqual([{ projectId: "p-beta", provider: "codex", model: picked.id }])
  expect(details[0]?.modelOptions?.codex?.reasoningEffort).toBe(effort.id)
  expect(details[0]?.planMode).toBe(true)
})

test("on Home with Auto and nothing picked, the session starts with the defaults the composer shows, not with the found project's own model", async () => {
  const own = currentModelFor("claude", useChatPreferencesStore.getState().providerDefaults.claude.model)
  const { container, starts } = await mountHome("p-beta", modelOf("claude", own).id)
  expect(shownSettings(container)[0]).toBe(modelLabel("claude", own))
  await send(container, "Fix the beta importer")
  expect(starts).toEqual([{ projectId: "p-beta", provider: "claude", model: own }])
})

test("regression: a model picked for a project that has its own default model is not replaced by that default when the session starts", async () => {
  const projectModel = modelOf("claude", useChatPreferencesStore.getState().providerDefaults.claude.model)
  const picked = modelOf("claude", projectModel.id)
  const { container, starts } = await mountHome("p-alpha", projectModel.id)
  await choose(select(container, "Project for the new session"), "p-beta")
  await chooseSetting(container, projectModel.label, picked.label)
  await send(container, "Plan the release")
  expect(starts).toEqual([{ projectId: "p-beta", provider: "claude", model: picked.id }])
})

test("a file attached on Auto is uploaded to the project Kanna finds and sent with the message", async () => {
  const uploads: string[] = []
  const { container, details } = await mountHome("p-beta", undefined, ({ projectId, file }) => {
    uploads.push(`${projectId}:${file.name}`)
    return { promise: Promise.resolve({ attachments: [{ id: "up-1", kind: "file", displayName: file.name, absolutePath: "", relativePath: "", contentUrl: "", mimeType: file.type, size: file.size }] }), abort: () => {} }
  })
  await attach(container, "crash.log")
  expect(buttonNamed(container, "Start and send").disabled).toBe(true)
  expect(uploads).toEqual([])
  await send(container, "Explain this crash")
  expect(uploads).toEqual(["p-beta:crash.log"])
  expect(details[0]?.attachments?.map((attachment) => attachment.displayName)).toEqual(["crash.log"])
  expect(container.textContent).not.toContain("crash.log")
})

test("a file that cannot be uploaded stops the start, names the file, and keeps it with the message", async () => {
  const { container, starts } = await mountHome("p-beta", undefined, () => ({ promise: Promise.reject(new Error("disk full")), abort: () => {} }))
  await attach(container, "crash.log")
  await send(container, "Explain this crash")
  expect(starts).toEqual([])
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("crash.log: disk full")
  expect(richTextOf(draftField(container))).toBe("Explain this crash")
  expect(buttonNamed(container, "Start and send").disabled).toBe(false)
})

test("a session started in Claude cloud runs there, and the next one is back on this machine", async () => {
  useAppSettingsStore.getState().setFromServer({
    ...defaultAppSettingsSnapshot(),
    runEnvironments: [defaultRunEnvironment("local"), defaultRunEnvironment("cloud")],
  })
  const { container, details } = await mountHome("p-alpha")
  await chooseProvider(container, "Claude")
  await chooseSetting(container, "This machine", "Claude cloud")
  await send(container, "first")
  await send(container, "second")
  expect(details.map((start) => start.environmentId)).toEqual([CLOUD_ENVIRONMENT_ID, undefined])
})

test("a new session shows the default environment and names it only when another one is chosen", async () => {
  useAppSettingsStore.getState().setFromServer({
    ...defaultAppSettingsSnapshot(),
    runEnvironments: [{ ...defaultRunEnvironment("local"), isDefault: false }, { ...defaultRunEnvironment("cloud"), isDefault: true }],
  })
  const { container, details } = await mountHome("p-alpha")
  await chooseProvider(container, "Claude")
  await send(container, "first")
  await chooseSetting(container, "Claude cloud", "This machine")
  await send(container, "second")
  expect(details.map((start) => start.environmentId)).toEqual([undefined, LOCAL_ENVIRONMENT_ID])
})

test("an environment that is turned off is not offered to a new session", async () => {
  useAppSettingsStore.getState().setFromServer({
    ...defaultAppSettingsSnapshot(),
    runEnvironments: [defaultRunEnvironment("local"), { ...defaultRunEnvironment("cloud"), enabled: false }],
  })
  const { container } = await mountHome("p-alpha")
  await chooseProvider(container, "Claude")
  expect(container.textContent).not.toContain("This machine")
})
