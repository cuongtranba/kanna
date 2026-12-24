import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import { makeFakeDomPort } from "#client/adapters/testing/makeFakePorts.ts"
import { buttonNamed, clickOn, mountView, richTextOf, typeInto, type MountedView } from "#client/lib/testing/mountView.tsx"
import { chooseSetting, openSetting, shownSettings } from "#client/lib/testing/composerSettings.ts"
import { newSessionComposerId, useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { EMPTY_START_DRAFT, useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { fixtureChat } from "#client/lib/testing/workspaceFixture.ts"
import type { SidebarData } from "#shared/types.ts"
import { SessionStartComposer, type SessionStartComposerProps } from "#client/app/SessionStartComposer.tsx"
import { CommandOutcomeUnknownError, projectFolderUnavailable } from "#shared/errors.ts"

const PROJECTS = [
  { projectId: "p-alpha", label: "kanna-app · alpha", localPath: "/work/alpha/kanna-app", starred: false, folderMissing: false, displayPath: "/work/alpha/kanna-app" },
  { projectId: "p-beta", label: "kanna-app · beta", localPath: "/work/beta/kanna-app", starred: false, folderMissing: false, displayPath: "/work/beta/kanna-app" },
]

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useSessionScopeStore.getState().reset()
  useKannaStateStore.setState(useKannaStateStore.getInitialState())
  window.sessionStorage.clear()
  useChatPreferencesStore.setState(useChatPreferencesStore.getInitialState())
})

interface Deferred {
  promise: Promise<string>
  resolve: (chatId: string) => void
  reject: (error: Error) => void
}

function deferred(): Deferred {
  let resolve: (chatId: string) => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<string>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

function props(overrides: Partial<SessionStartComposerProps> = {}): SessionStartComposerProps {
  return {
    scope: "project:p-alpha",
    projects: PROJECTS,
    fixedProjectId: "p-alpha",
    onStart: async () => "chat-new",
    onOpen: () => {},
    ...overrides,
  }
}

function homeProps(overrides: Partial<SessionStartComposerProps> = {}): SessionStartComposerProps {
  return props({ scope: "home", fixedProjectId: undefined, stayAfterSend: true, ...overrides })
}

function draftField(container: HTMLElement): HTMLElement {
  const field = container.querySelector('[role="textbox"][aria-label="What should the session do?"]')
  if (!(field instanceof HTMLElement)) throw new Error("no draft field")
  return field
}

function alertText(container: HTMLElement): string | null {
  return container.querySelector('[role="alert"]')?.textContent ?? null
}

async function chooseProject(container: HTMLElement, projectId: string): Promise<void> {
  const picker = container.querySelector('select[aria-label="Project for the new session"]')
  if (!(picker instanceof HTMLSelectElement)) throw new Error("no project picker")
  await act(async () => {
    picker.value = projectId
    picker.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

function newSessionProvider(projectId: string): string {
  return useChatPreferencesStore.getState().getComposerState(newSessionComposerId(projectId)).provider
}

async function attach(container: HTMLElement, name: string): Promise<void> {
  const input = container.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) throw new Error("no file input")
  Object.defineProperty(input, "files", { configurable: true, value: [new File([name], name, { type: "text/plain" })] })
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

async function pressEnter(field: HTMLElement, init: KeyboardEventInit = {}): Promise<void> {
  await act(async () => {
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init }))
  })
}

function pressSubmitKeys(field: HTMLElement, isComposing = false): Promise<void> {
  return pressEnter(field, { metaKey: true, isComposing })
}

test("pressing Start and send twice while the first start is in flight starts one session", async () => {
  const starts: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, props({
    onStart: (projectId, content) => {
      starts.push(`${projectId}:${content}`)
      return pending.promise
    },
  })))
  await typeInto(draftField(view.container), "Fix the flaky test")
  await clickOn(buttonNamed(view.container, "Start and send"))
  await clickOn(buttonNamed(view.container, "Start and send"))
  await act(async () => pending.resolve("chat-1"))
  expect(starts).toEqual(["p-alpha:Fix the flaky test"])
})

test("Cmd+Enter pressed twice while the first start is in flight starts one session", async () => {
  const starts: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, props({
    onStart: (_projectId, content) => {
      starts.push(content)
      return pending.promise
    },
  })))
  const field = draftField(view.container)
  await typeInto(field, "Only once")
  await pressSubmitKeys(field)
  await pressSubmitKeys(field)
  await act(async () => pending.resolve("chat-1"))
  expect(starts).toEqual(["Only once"])
})

test("a start that fails keeps the typed draft and says why", async () => {
  view = await mountView(createElement(SessionStartComposer, props({ onStart: async () => { throw new Error("socket closed") } })))
  await typeInto(draftField(view.container), "Keep this text")
  await clickOn(buttonNamed(view.container, "Start and send"))
  expect(richTextOf(draftField(view.container))).toBe("Keep this text")
  expect(alertText(view.container)).toContain("socket closed")
  expect(buttonNamed(view.container, "Start and send").disabled).toBe(false)
})

test("a blank session that fails to open says why instead of failing silently", async () => {
  view = await mountView(createElement(SessionStartComposer, props({ onStart: async () => { throw new Error("project is gone") } })))
  await clickOn(buttonNamed(view.container, "Create empty session"))
  expect(alertText(view.container)).toContain("project is gone")
})

test("a successful start clears that project's draft and leaves another project's draft alone", async () => {
  view = await mountView(createElement(SessionStartComposer, props({ scope: "project:p-beta", fixedProjectId: "p-beta" })))
  await typeInto(draftField(view.container), "Beta plan")
  await view.render(createElement(SessionStartComposer, props()))
  await typeInto(draftField(view.container), "Alpha plan")
  await clickOn(buttonNamed(view.container, "Start and send"))
  expect(richTextOf(draftField(view.container))).toBe("")
  await view.render(createElement(SessionStartComposer, props({ scope: "project:p-beta", fixedProjectId: "p-beta" })))
  expect(richTextOf(draftField(view.container))).toBe("Beta plan")
})

test("an empty draft starts a blank session in the chosen project", async () => {
  const starts: string[] = []
  view = await mountView(createElement(SessionStartComposer, homeProps({
    onStart: async (projectId, content) => {
      starts.push(`${projectId}:${content}`)
      return "chat-blank"
    },
  })))
  expect(buttonNamed(view.container, "Create empty session").disabled).toBe(true)
  await chooseProject(view.container, "p-beta")
  await clickOn(buttonNamed(view.container, "Create empty session"))
  expect(starts).toEqual(["p-beta:"])
})

test("Cmd+Enter starts the session but Enter during an IME composition does not", async () => {
  const starts: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({ onStart: async (_projectId, content) => { starts.push(content); return "chat-1" } })))
  const field = draftField(view.container)
  await typeInto(field, "Xin chào")
  await pressSubmitKeys(field, true)
  expect(starts).toEqual([])
  await pressSubmitKeys(field)
  expect(starts).toEqual(["Xin chào"])
})

test("Enter sends the message typed on Home, but Shift+Enter and an Enter that ends an IME composition do not", async () => {
  const starts: string[] = []
  view = await mountView(createElement(SessionStartComposer, homeProps({
    onRoute: async () => ({ projectIds: ["p-beta"], sure: true }),
    onStart: async (projectId, content) => {
      starts.push(`${projectId}:${content}`)
      return "chat-1"
    },
  })))
  const field = draftField(view.container)
  await typeInto(field, "Xin chào")
  await pressEnter(field, { shiftKey: true })
  await pressEnter(field, { isComposing: true })
  await pressEnter(field, { keyCode: 229 })
  expect(starts).toEqual([])
  await pressEnter(field)
  expect(starts).toEqual(["p-beta:Xin chào"])
})

test("Enter on a touch keyboard does not send, so a phone can type a newline", async () => {
  const starts: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({
    dom: makeFakeDomPort({ touchDevice: true }),
    onStart: async (_projectId, content) => { starts.push(content); return "chat-1" },
  })))
  const field = draftField(view.container)
  await typeInto(field, "First line")
  await pressEnter(field)
  expect(starts).toEqual([])
})

test("Enter in a blank field does not create an empty session", async () => {
  const starts: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({ onStart: async (projectId) => { starts.push(projectId); return "chat-1" } })))
  await pressEnter(draftField(view.container))
  expect(starts).toEqual([])
})

test("text typed for one project stays with it when Home switches to a same-named project", async () => {
  view = await mountView(createElement(SessionStartComposer, homeProps()))
  await chooseProject(view.container, "p-alpha")
  await typeInto(draftField(view.container), "Alpha only")
  await chooseProject(view.container, "p-beta")
  expect(richTextOf(draftField(view.container))).toBe("")
  await typeInto(draftField(view.container), "Beta only")
  await chooseProject(view.container, "p-alpha")
  expect(richTextOf(draftField(view.container))).toBe("Alpha only")
})

test("text typed before choosing a project goes to the first project chosen without overwriting that project's own draft", async () => {
  view = await mountView(createElement(SessionStartComposer, homeProps()))
  await chooseProject(view.container, "p-beta")
  await typeInto(draftField(view.container), "Beta draft")
  await chooseProject(view.container, "")
  await typeInto(draftField(view.container), "Loose idea")
  await chooseProject(view.container, "p-alpha")
  expect(richTextOf(draftField(view.container))).toBe("Loose idea")
  await chooseProject(view.container, "")
  expect(richTextOf(draftField(view.container))).toBe("")
  await typeInto(draftField(view.container), "Second idea")
  await chooseProject(view.container, "p-beta")
  expect(richTextOf(draftField(view.container))).toBe("Beta draft")
  await chooseProject(view.container, "")
  expect(richTextOf(draftField(view.container))).toBe("Second idea")
})

test("a start that is still on screen when it is acknowledged opens the new session", async () => {
  const opened: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({ onStart: async () => "chat-7", onOpen: (projectId, chatId) => { opened.push(`${projectId}:${chatId}`) } })))
  await typeInto(draftField(view.container), "Go")
  await clickOn(buttonNamed(view.container, "Start and send"))
  expect(opened).toEqual(["p-alpha:chat-7"])
})

test("a start acknowledged after Home moved to another project neither navigates nor touches that project's draft, and stays reachable", async () => {
  const opened: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, homeProps({
    onStart: () => pending.promise,
    onOpen: (projectId, chatId) => { opened.push(`${projectId}:${chatId}`) },
  })))
  await chooseProject(view.container, "p-alpha")
  await typeInto(draftField(view.container), "Alpha task")
  await clickOn(buttonNamed(view.container, "Start and send"))
  await chooseProject(view.container, "p-beta")
  await typeInto(draftField(view.container), "Beta words")
  await act(async () => pending.resolve("chat-alpha"))
  expect(opened).toEqual([])
  expect(richTextOf(draftField(view.container))).toBe("Beta words")
  expect(alertText(view.container)).toBeNull()
  await chooseProject(view.container, "p-alpha")
  expect(richTextOf(draftField(view.container))).toBe("")
  await clickOn(buttonNamed(view.container, "Open session"))
  expect(opened).toEqual(["p-alpha:chat-alpha"])
})

test("a start that fails after Home moved to another project shows its error only on the project it was for", async () => {
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, homeProps({ onStart: () => pending.promise })))
  await chooseProject(view.container, "p-alpha")
  await typeInto(draftField(view.container), "Alpha task")
  await clickOn(buttonNamed(view.container, "Start and send"))
  await chooseProject(view.container, "p-beta")
  await act(async () => pending.reject(new Error("rate limited")))
  expect(alertText(view.container)).toBeNull()
  await chooseProject(view.container, "p-alpha")
  expect(alertText(view.container)).toContain("rate limited")
  expect(richTextOf(draftField(view.container))).toBe("Alpha task")
})

test("editing the draft while its start is in flight keeps the page, keeps the text and offers Open session instead of navigating", async () => {
  const opened: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, props({ onStart: () => pending.promise, onOpen: (projectId, chatId) => { opened.push(`${projectId}:${chatId}`) } })))
  await typeInto(draftField(view.container), "First thought")
  await clickOn(buttonNamed(view.container, "Start and send"))
  await typeInto(draftField(view.container), "First thought, then a follow-up")
  await act(async () => pending.resolve("chat-1"))
  expect(opened).toEqual([])
  expect(richTextOf(draftField(view.container))).toBe("First thought, then a follow-up")
  await clickOn(buttonNamed(view.container, "Open session"))
  expect(opened).toEqual(["p-alpha:chat-1"])
})

test("a start whose draft was edited and then failed keeps the newer text and says why", async () => {
  const opened: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, props({ onStart: () => pending.promise, onOpen: (_projectId, chatId) => { opened.push(chatId) } })))
  await typeInto(draftField(view.container), "Draft one")
  await clickOn(buttonNamed(view.container, "Start and send"))
  await typeInto(draftField(view.container), "Draft two")
  await act(async () => pending.reject(new Error("rate limited")))
  expect(opened).toEqual([])
  expect(richTextOf(draftField(view.container))).toBe("Draft two")
  expect(alertText(view.container)).toContain("rate limited")
})

test("switching Home from A to B and back to A while A's start is in flight does not navigate when it lands", async () => {
  const opened: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, homeProps({ onStart: () => pending.promise, onOpen: (projectId, chatId) => { opened.push(`${projectId}:${chatId}`) } })))
  await chooseProject(view.container, "p-alpha")
  await typeInto(draftField(view.container), "Alpha task")
  await clickOn(buttonNamed(view.container, "Start and send"))
  await chooseProject(view.container, "p-beta")
  await chooseProject(view.container, "p-alpha")
  await act(async () => pending.resolve("chat-alpha"))
  expect(opened).toEqual([])
  await clickOn(buttonNamed(view.container, "Open session"))
  expect(opened).toEqual(["p-alpha:chat-alpha"])
})

test("moving focus to another pane while the start is in flight does not navigate when it lands", async () => {
  const opened: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, props({ onStart: () => pending.promise, onOpen: (_projectId, chatId) => { opened.push(chatId) } })))
  const otherPane = document.createElement("button")
  otherPane.textContent = "Other pane"
  document.body.appendChild(otherPane)
  await typeInto(draftField(view.container), "Alpha task")
  await clickOn(buttonNamed(view.container, "Start and send"))
  const field = draftField(view.container)
  await act(async () => {
    field.focus()
    otherPane.focus()
  })
  await act(async () => pending.resolve("chat-alpha"))
  otherPane.remove()
  expect(opened).toEqual([])
  expect(view.container.textContent).toContain("Open session")
})

test("an edit to another project's draft does not stop a start that is still wanted from opening", async () => {
  const opened: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, props({ onStart: () => pending.promise, onOpen: (_projectId, chatId) => { opened.push(chatId) } })))
  await typeInto(draftField(view.container), "Alpha task")
  await clickOn(buttonNamed(view.container, "Start and send"))
  await act(async () => useSessionScopeStore.getState().editDraft("p-beta", "Beta elsewhere"))
  await act(async () => pending.resolve("chat-alpha"))
  expect(opened).toEqual(["chat-alpha"])
})

test("leaving the page before the start is acknowledged does not navigate", async () => {
  const opened: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, props({ onStart: () => pending.promise, onOpen: (_projectId, chatId) => { opened.push(chatId) } })))
  await typeInto(draftField(view.container), "Background work")
  await clickOn(buttonNamed(view.container, "Start and send"))
  view.unmount()
  view = null
  await act(async () => pending.resolve("chat-bg"))
  expect(opened).toEqual([])
  view = await mountView(createElement(SessionStartComposer, props()))
  await clickOn(buttonNamed(view.container, "Open session"))
})

test("the project page for another project does not inherit a start still in flight", async () => {
  const opened: string[] = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, props({ onStart: () => pending.promise, onOpen: (_projectId, chatId) => { opened.push(chatId) } })))
  await typeInto(draftField(view.container), "Alpha work")
  await clickOn(buttonNamed(view.container, "Start and send"))
  await view.render(createElement(SessionStartComposer, props({ scope: "project:p-beta", fixedProjectId: "p-beta", onStart: () => pending.promise, onOpen: (_projectId, chatId) => { opened.push(chatId) } })))
  expect(buttonNamed(view.container, "Create empty session").disabled).toBe(false)
  await act(async () => pending.resolve("chat-alpha"))
  expect(opened).toEqual([])
  expect(view.container.textContent).not.toContain("Open session")
})


function withAlphaFolder(folderMissing: boolean): SessionStartComposerProps["projects"] {
  return PROJECTS.map((project) => project.projectId === "p-alpha" ? { ...project, folderMissing } : project)
}

test("a chosen project whose folder disappears keeps the draft and the target, says so, and starts there once the folder is back", async () => {
  const starts: string[] = []
  const onStart = async (projectId: string, content: string) => {
    starts.push(`${projectId}:${content}`)
    return "chat-1"
  }
  view = await mountView(createElement(SessionStartComposer, homeProps({ onStart })))
  await chooseProject(view.container, "p-alpha")
  await typeInto(draftField(view.container), "Plan the release")
  await view.render(createElement(SessionStartComposer, homeProps({ onStart, projects: withAlphaFolder(true) })))
  expect(view.container.querySelector('[role="status"]')?.textContent).toBe("/work/alpha/kanna-app is missing or is not a folder. Your text is kept. Restore the folder and try again, or choose another project.")
  expect(richTextOf(draftField(view.container))).toBe("Plan the release")
  const picker = view.container.querySelector('select[aria-label="Project for the new session"]')
  if (!(picker instanceof HTMLSelectElement)) throw new Error("no project picker")
  expect(picker.value).toBe("p-alpha")
  expect(picker.selectedOptions[0]?.textContent).toBe("kanna-app · alpha (folder missing)")
  await view.render(createElement(SessionStartComposer, homeProps({ onStart, projects: withAlphaFolder(false) })))
  expect(view.container.querySelector('[role="status"]')).toBeNull()
  await clickOn(buttonNamed(view.container, "Start and send"))
  expect(starts).toEqual(["p-alpha:Plan the release"])
})

test("a start the server refuses because the folder is gone shows one recovery notice, no second error, keeps the text and the target, and clears once the folder is back", async () => {
  const onStart = async (): Promise<string> => { throw projectFolderUnavailable("kanna-app · alpha", "/private/tmp/home/work/alpha/kanna-app") }
  view = await mountView(createElement(SessionStartComposer, homeProps({ projects: withAlphaFolder(true), onStart })))
  await chooseProject(view.container, "p-alpha")
  await typeInto(draftField(view.container), "Keep me")
  await clickOn(buttonNamed(view.container, "Start and send"))
  expect(alertText(view.container)).toBeNull()
  expect([...view.container.querySelectorAll('[role="status"]')].map((node) => node.textContent)).toEqual(["/work/alpha/kanna-app is missing or is not a folder. Your text is kept. Restore the folder and try again, or choose another project."])
  expect(richTextOf(draftField(view.container))).toBe("Keep me")
  await view.render(createElement(SessionStartComposer, homeProps({ projects: withAlphaFolder(false), onStart })))
  expect(view.container.querySelector('[role="status"]')).toBeNull()
  expect(alertText(view.container)).toBeNull()
})

test("a missing folder in one project leaves a same-named project in another folder startable", async () => {
  view = await mountView(createElement(SessionStartComposer, homeProps({ projects: withAlphaFolder(true) })))
  await chooseProject(view.container, "p-beta")
  expect(view.container.querySelector('[role="status"]')).toBeNull()
  expect(buttonNamed(view.container, "Create empty session").disabled).toBe(false)
})

test("a chosen project that gets hidden keeps the draft and the target, cannot start, and is back once reopened", async () => {
  const starts: string[] = []
  const onStart = async (projectId: string, content: string) => {
    starts.push(`${projectId}:${content}`)
    return "chat-1"
  }
  view = await mountView(createElement(SessionStartComposer, homeProps({ onStart })))
  await chooseProject(view.container, "p-alpha")
  await typeInto(draftField(view.container), "Hidden then back")
  await view.render(createElement(SessionStartComposer, homeProps({ onStart, projects: PROJECTS.filter((project) => project.projectId !== "p-alpha") })))
  expect(view.container.querySelector('[role="status"]')?.textContent).toBe("This project is hidden or no longer saved. Your text is kept. Reopen its folder from Projects, or choose another project.")
  expect(richTextOf(draftField(view.container))).toBe("Hidden then back")
  expect(buttonNamed(view.container, "Start and send").disabled).toBe(true)
  await clickOn(buttonNamed(view.container, "Start and send"))
  expect(starts).toEqual([])
  await view.render(createElement(SessionStartComposer, homeProps({ onStart })))
  await clickOn(buttonNamed(view.container, "Start and send"))
  expect(starts).toEqual(["p-alpha:Hidden then back"])
})

test("the agent picker offers the provider catalogue and choosing one sets this project's new-session agent without starting a session", async () => {
  const starts: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({
    onStart: async (projectId) => {
      starts.push(projectId)
      return "chat-new"
    },
  })))
  const agents = await openSetting(view.container, "Claude Code")
  expect([...agents.querySelectorAll(".font-medium")].map((option) => option.textContent)).toEqual(["Claude Code", "Codex", "Antigravity", "OpenRouter"])
  await clickOn(buttonNamed(agents, "Codex"))
  expect(shownSettings(view.container).at(-1)).toBe("Codex")
  expect(newSessionProvider("p-alpha")).toBe("codex")
  expect(newSessionProvider("p-beta")).toBe("claude")
  expect(starts).toEqual([])
  expect(buttonNamed(view.container, "Create empty session").disabled).toBe(false)
})

test("on Home an agent picked with Auto stays with Auto, and choosing a project shows that project's own agent", async () => {
  useChatPreferencesStore.getState().resetChatComposerFromProvider(newSessionComposerId("p-beta"), "codex")
  view = await mountView(createElement(SessionStartComposer, homeProps()))
  const agent = () => shownSettings(view?.container ?? document.body).at(-1)
  expect(agent()).toBe("Claude Code")
  await chooseSetting(view.container, "Claude Code", "Antigravity")
  await chooseProject(view.container, "p-beta")
  expect(agent()).toBe("Codex")
  await chooseProject(view.container, "")
  expect(agent()).toBe("Antigravity")
  await chooseProject(view.container, "p-alpha")
  expect(agent()).toBe("Claude Code")
  expect(useSessionScopeStore.getState().views.home?.projectId).toBe("p-alpha")
})

test("Add project in the project picker opens it and leaves the chosen project and the draft alone", async () => {
  let asked = 0
  view = await mountView(createElement(SessionStartComposer, homeProps({ onAddProject: () => { asked += 1 } })))
  await chooseProject(view.container, "p-beta")
  await typeInto(draftField(view.container), "Keep me")
  await chooseProject(view.container, "+add-project")
  expect(asked).toBe(1)
  expect(useSessionScopeStore.getState().views.home?.projectId).toBe("p-beta")
  expect(richTextOf(draftField(view.container))).toBe("Keep me")
})

test("files attached on Auto follow the message to the project chosen for it, and a sent message takes only its own files", async () => {
  const sent: Array<{ projectId: string; names: string[] }> = []
  const pending = deferred()
  view = await mountView(createElement(SessionStartComposer, homeProps({
    onStart: (projectId, _content, _owner, files) => {
      sent.push({ projectId, names: files.map((file) => file.name) })
      return pending.promise
    },
  })))
  await attach(view.container, "crash.log")
  await chooseProject(view.container, "p-beta")
  await clickOn(buttonNamed(view.container, "Start and send"))
  await attach(view.container, "next.log")
  await act(async () => pending.resolve("chat-1"))
  expect(sent).toEqual([{ projectId: "p-beta", names: ["crash.log"] }])
  expect(useSessionScopeStore.getState().drafts["p-beta"]?.files.map((held) => held.file.name)).toEqual(["next.log"])
})

const SENT_AT = 5_000

function startedChat(chatId: string, title: string, createdAt: number) {
  return { ...fixtureChat(chatId, title, "running", "/work/alpha/kanna-app", createdAt), _creationTime: createdAt }
}

function sidebarWith(chats: ReturnType<typeof startedChat>[]): SidebarData {
  return { starredProjectGroups: [], projectGroups: [{ groupKey: "p-alpha", localPath: "/work/alpha/kanna-app", chats, previewChats: [], olderChats: [], defaultCollapsed: false }] }
}

function seedUnconfirmed(text: string, sent: { sendId: string; text: string | null; revision: number }) {
  useSessionScopeStore.setState({ drafts: { "p-alpha": { ...EMPTY_START_DRAFT, text, revision: sent.revision + (sent.text === text ? 0 : 1), unconfirmed: { ...sent, fileIds: [], projectId: "p-alpha", newestChatAt: SENT_AT } } } })
}

function openButtons(container: HTMLElement): HTMLButtonElement[] {
  const list = container.querySelector('[aria-label="New sessions in kanna-app · alpha"]')
  return list ? [...list.querySelectorAll("button")] : []
}

test("every session that appeared since an unconfirmed start is offered, each Open has a name that tells same-titled sessions apart, and the one pressed is the one opened", async () => {
  const ids = ["dup00000-0001", "dup00000-0002", "dup00000-0003", "aaaa1111-0004", "bbbb2222-0005", "cccc3333-0006", "dddd4444-0007"]
  useKannaStateStore.setState({ sidebarData: sidebarWith(ids.map((chatId, index) => startedChat(chatId, "Fix the flaky test", SENT_AT + 10 + index))) })
  seedUnconfirmed("Fix the flaky test", { sendId: "send-a", text: "Fix the flaky test", revision: 3 })
  const opened: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({ onOpen: (projectId, chatId) => opened.push(`${projectId}:${chatId}`) })))
  const buttons = openButtons(view.container)
  expect(buttons).toHaveLength(ids.length)
  const names = buttons.map((button) => button.textContent ?? "")
  expect(new Set(names).size).toBe(ids.length)
  for (const name of names) expect(name).toMatch(/^Open “Fix the flaky test” #[0-9a-z]{8,}$/)
  expect(buttons.every((button) => !button.disabled && button.tabIndex !== -1)).toBe(true)
  const target = buttons.find((button) => button.textContent?.includes("dup000000003")) ?? null
  if (!target) throw new Error("the third same-prefixed session has no distinct Open")
  await clickOn(target)
  expect(opened).toEqual(["p-alpha:dup00000-0003"])
})

test("an Open pressed after its start was resolved elsewhere does not open anything", async () => {
  useKannaStateStore.setState({ sidebarData: sidebarWith([startedChat("chat-held-1", "Held start", SENT_AT + 1)]) })
  seedUnconfirmed("Held start", { sendId: "send-a", text: "Held start", revision: 3 })
  const opened: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({ onOpen: (_projectId, chatId) => opened.push(chatId) })))
  const [stale] = openButtons(view.container)
  if (!stale) throw new Error("no Open button")
  useSessionScopeStore.setState({ drafts: { "p-alpha": { ...EMPTY_START_DRAFT, text: "Held start", revision: 3, unconfirmed: { sendId: "send-b", fileIds: [], projectId: "p-alpha", text: "Held start", revision: 3, newestChatAt: SENT_AT + 5 } } } })
  stale.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  expect(opened).toEqual([])
})

test("regression: a draft stored by R14f whose sent text was not kept renders, never offers it back, and unlocks Start once dismissed", async () => {
  window.sessionStorage.setItem("session-scopes", JSON.stringify({ version: 1, state: { views: {}, drafts: { "p-alpha": { text: "", revision: 7, error: null, startedChatId: null, pending: null, unconfirmed: { revision: 6, newestChatAt: SENT_AT } } } } }))
  await useSessionScopeStore.persist.rehydrate()
  view = await mountView(createElement(SessionStartComposer, props()))
  const notice = view.container.querySelector('[role="group"][aria-label="Unconfirmed start"]')
  expect(notice?.textContent).toContain("no longer has the text of that send")
  expect([...view.container.querySelectorAll("button")].map((button) => button.textContent)).not.toContain("Put the sent text back")
  expect(buttonNamed(view.container, "Create empty session").disabled).toBe(true)
  await clickOn(buttonNamed(view.container, "Dismiss this notice"))
  expect(richTextOf(draftField(view.container))).toBe("")
  expect(buttonNamed(view.container, "Create empty session").disabled).toBe(false)
})

test("regression: a draft stored by R14e is not locked: it renders with its text and can be sent", async () => {
  window.sessionStorage.setItem("session-scopes", JSON.stringify({ version: 1, state: { views: {}, drafts: { "p-alpha": { text: "typed in R14e", revision: 4, error: null, startedChatId: null, sentRevision: null } } } }))
  await useSessionScopeStore.persist.rehydrate()
  const starts: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({ onStart: async (_projectId, content) => { starts.push(content); return "chat-new" } })))
  expect(richTextOf(draftField(view.container))).toBe("typed in R14e")
  await clickOn(buttonNamed(view.container, "Start and send"))
  expect(starts).toEqual(["typed in R14e"])
})

async function autoComposer(overrides: Partial<SessionStartComposerProps>) {
  const starts: string[] = []
  const opened: string[] = []
  view = await mountView(createElement(SessionStartComposer, homeProps({
    onStart: async (projectId, content) => {
      starts.push(`${projectId}:${content}`)
      return "chat-auto"
    },
    onOpen: (projectId, chatId) => opened.push(`${projectId}:${chatId}`),
    ...overrides,
  })))
  return { container: view.container, starts, opened }
}

test("with Auto, a message Kanna is sure about starts in that project, stays on Home, and leaves the project's own unsent draft alone", async () => {
  useSessionScopeStore.getState().editDraft("p-beta", "Unsent beta idea")
  const { container, starts, opened } = await autoComposer({ onRoute: async () => ({ sure: true, projectIds: ["p-beta", "p-alpha"] }) })
  expect(buttonNamed(container, "Create empty session").disabled).toBe(true)
  await typeInto(draftField(container), "Fix the beta importer")
  await pressSubmitKeys(draftField(container))
  expect(starts).toEqual(["p-beta:Fix the beta importer"])
  expect(opened).toEqual([])
  expect(richTextOf(draftField(container))).toBe("")
  await clickOn(buttonNamed(container, "Open session"))
  expect(opened).toEqual(["p-beta:chat-auto"])
  await chooseProject(container, "p-beta")
  expect(richTextOf(draftField(container))).toBe("Unsent beta idea")
})

test("with Auto, an unsure answer starts nothing until one of the offered projects is clicked", async () => {
  const { container, starts, opened } = await autoComposer({ onRoute: async () => ({ sure: false, projectIds: ["p-beta", "p-alpha"] }) })
  await typeInto(draftField(container), "Make it faster")
  await clickOn(buttonNamed(container, "Start and send"))
  expect(starts).toEqual([])
  expect(container.textContent).toContain("Which project is this for?")
  await clickOn(buttonNamed(container, "/work/alpha/kanna-app"))
  expect(starts).toEqual(["p-alpha:Make it faster"])
  expect(container.textContent).not.toContain("Which project is this for?")
  await clickOn(buttonNamed(container, "Open session"))
  expect(opened).toEqual(["p-alpha:chat-auto"])
})

test("with Auto, editing the message or choosing a project while Kanna is still looking starts nothing", async () => {
  const interruptions: Array<(container: HTMLElement) => Promise<void>> = [
    (container) => typeInto(draftField(container), "Another thought"),
    (container) => chooseProject(container, "p-alpha"),
  ]
  for (const interrupt of interruptions) {
    let answer: () => void = () => {}
    const looking = new Promise<void>((resolve) => { answer = resolve })
    const { container, starts } = await autoComposer({
      onRoute: async () => {
        await looking
        return { sure: true, projectIds: ["p-beta"] }
      },
    })
    await typeInto(draftField(container), "First thought")
    await clickOn(buttonNamed(container, "Start and send"))
    await interrupt(container)
    await act(async () => answer())
    expect(starts).toEqual([])
    view?.unmount()
    view = null
    useSessionScopeStore.getState().reset()
  }
})

test("with Auto, a failed project lookup keeps the text and says why", async () => {
  const { container, starts } = await autoComposer({ onRoute: async () => { throw new Error("socket closed") } })
  await typeInto(draftField(container), "Keep this text")
  await clickOn(buttonNamed(container, "Start and send"))
  expect(starts).toEqual([])
  expect(richTextOf(draftField(container))).toBe("Keep this text")
  expect(alertText(container)).toContain("socket closed")
})

test("with Auto, a start that lost its connection says which project to check instead of locking the composer silently", async () => {
  const { container } = await autoComposer({
    onRoute: async () => ({ sure: true, projectIds: ["p-beta", "p-alpha"] }),
    onStart: async () => { throw new CommandOutcomeUnknownError("no answer") },
  })
  await typeInto(draftField(container), "Fix the beta importer")
  await clickOn(buttonNamed(container, "Start and send"))
  const notice = container.querySelector('[role="group"][aria-label="Unconfirmed start"]')
  expect(notice?.textContent).toContain("kanna-app · beta")
})
