import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import "../lib/testing/setupHappyDom"
import { buttonNamed, clickOn, mountView, typeInto, type MountedView } from "../lib/testing/workspaceFixture"
import { useSessionScopeStore } from "../stores/sessionScopeStore"
import { SessionStartComposer, type SessionStartComposerProps } from "./SessionStartComposer"

const PROJECTS = [
  { projectId: "p-alpha", label: "kanna-app · alpha", localPath: "/work/alpha/kanna-app", starred: false },
  { projectId: "p-beta", label: "kanna-app · beta", localPath: "/work/beta/kanna-app", starred: false },
]

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useSessionScopeStore.getState().reset()
})

function props(overrides: Partial<SessionStartComposerProps> = {}): SessionStartComposerProps {
  return {
    scope: "project:p-alpha",
    projects: PROJECTS,
    fixedProjectId: "p-alpha",
    onStart: async () => {},
    onCreateChat: async () => {},
    ...overrides,
  }
}

function draftField(container: HTMLElement): HTMLTextAreaElement {
  const field = container.querySelector('textarea[aria-label="What should the session do?"]')
  if (!(field instanceof HTMLTextAreaElement)) throw new Error("no draft field")
  return field
}

test("pressing New session twice while the first start is in flight starts one session", async () => {
  const starts: string[] = []
  let finish = () => {}
  view = await mountView(createElement(SessionStartComposer, props({
    onStart: (projectId, content) => {
      starts.push(`${projectId}:${content}`)
      return new Promise<void>((resolve) => { finish = resolve })
    },
  })))
  await typeInto(draftField(view.container), "Fix the flaky test")
  await clickOn(buttonNamed(view.container, "New session"))
  await clickOn(buttonNamed(view.container, "New session"))
  await act(async () => finish())
  expect(starts).toEqual(["p-alpha:Fix the flaky test"])
})

test("a start that fails keeps the typed draft so nothing is lost", async () => {
  view = await mountView(createElement(SessionStartComposer, props({ onStart: async () => { throw new Error("socket closed") } })))
  await typeInto(draftField(view.container), "Keep this text")
  await clickOn(buttonNamed(view.container, "New session"))
  expect(draftField(view.container).value).toBe("Keep this text")
  expect(buttonNamed(view.container, "New session").disabled).toBe(false)
})

test("a successful start clears that project's draft and leaves another project's draft alone", async () => {
  view = await mountView(createElement(SessionStartComposer, props({ scope: "project:p-beta", fixedProjectId: "p-beta" })))
  await typeInto(draftField(view.container), "Beta plan")
  await view.render(createElement(SessionStartComposer, props()))
  await typeInto(draftField(view.container), "Alpha plan")
  await clickOn(buttonNamed(view.container, "New session"))
  expect(draftField(view.container).value).toBe("")
  await view.render(createElement(SessionStartComposer, props({ scope: "project:p-beta", fixedProjectId: "p-beta" })))
  expect(draftField(view.container).value).toBe("Beta plan")
})

test("an empty draft opens a blank session in the chosen project instead of sending a turn", async () => {
  const created: string[] = []
  const starts: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({
    scope: "home",
    fixedProjectId: undefined,
    onCreateChat: async (projectId) => { created.push(projectId) },
    onStart: async (projectId) => { starts.push(projectId) },
  })))
  expect(buttonNamed(view.container, "New session").disabled).toBe(true)
  const picker = view.container.querySelector('select[aria-label="Project for the new session"]')
  if (!(picker instanceof HTMLSelectElement)) throw new Error("no project picker")
  await act(async () => {
    picker.value = "p-beta"
    picker.dispatchEvent(new Event("change", { bubbles: true }))
  })
  await clickOn(buttonNamed(view.container, "New session"))
  expect(created).toEqual(["p-beta"])
  expect(starts).toEqual([])
})

test("Cmd+Enter starts the session but Enter during an IME composition does not", async () => {
  const starts: string[] = []
  view = await mountView(createElement(SessionStartComposer, props({ onStart: async (_projectId, content) => { starts.push(content) } })))
  const field = draftField(view.container)
  await typeInto(field, "Xin chào")
  await act(async () => {
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, isComposing: true, bubbles: true, cancelable: true }))
  })
  expect(starts).toEqual([])
  await act(async () => {
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true, cancelable: true }))
  })
  expect(starts).toEqual(["Xin chào"])
})
