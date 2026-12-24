import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import { buildSessionIndex, NO_PROJECT_ACTIVITY, projectActivityById } from "#client/lib/sessionIndex.ts"
import { buttonNamed, clickOn, mountView, typeInto, type MountedView } from "#client/lib/testing/mountView.tsx"
import { WORKSPACE_DATA } from "#client/lib/testing/workspaceFixture.ts"
import { useProjectsDirectoryStore } from "#client/stores/projectsDirectoryStore.ts"
import { useProjectsLayoutStore } from "#client/app/projects/projectsLayoutStore.ts"
import { ProjectsDirectoryView, type ProjectsDirectoryViewProps } from "#client/app/ProjectsDirectoryPage.tsx"

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useProjectsDirectoryStore.getState().setQuery("")
  useProjectsLayoutStore.setState({ layout: "gallery" })
})

function searchBox(container: HTMLElement): HTMLInputElement {
  const field = container.querySelector('input[type="search"]')
  if (!(field instanceof HTMLInputElement)) throw new Error("no directory search field")
  return field
}

function results(container: HTMLElement): string[] {
  return [...container.querySelectorAll("[data-directory-result]")].map((node) => node.getAttribute("data-directory-result") ?? "")
}

async function press(target: Element, key: string) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
  })
}

interface Recorded {
  navigations: string[]
  opened: string[]
  actions: string[]
}

const ACTIVITY = projectActivityById(buildSessionIndex(WORKSPACE_DATA).sessions)
const NOW_MS = 950 + 5 * 60_000

function directoryProps(recorded: Recorded, overrides: Partial<ProjectsDirectoryViewProps> = {}): ProjectsDirectoryViewProps {
  return {
    projects: [
      { projectId: "p-alpha", label: "kanna-app · alpha", localPath: "/work/alpha/kanna-app", starred: true, activity: ACTIVITY.get("p-alpha") ?? NO_PROJECT_ACTIVITY },
      { projectId: "p-beta", label: "kanna-app · beta", localPath: "/work/beta/kanna-app", starred: false, activity: ACTIVITY.get("p-beta") ?? NO_PROJECT_ACTIVITY },
    ],
    nowMs: NOW_MS,
    discovered: [{ localPath: "/work/new-tool", title: "new-tool" }],
    stacks: [{ stackId: "s1", title: "Platform stack", memberLabels: ["kanna-app · alpha", "kanna-app · beta"] }],
    onNavigate: (path) => recorded.navigations.push(path),
    onOpenDiscovered: async (localPath) => {
      recorded.opened.push(localPath)
      return "p-new"
    },
    onAddProject: () => recorded.actions.push("add"),
    onImportSessions: () => recorded.actions.push("import"),
    onCreateStack: () => recorded.actions.push("stack"),
    ...overrides,
  }
}

function recorder(): Recorded {
  return { navigations: [], opened: [], actions: [] }
}

test("same-named repositories are told apart by label and full path and open their own project page", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectsDirectoryView, directoryProps(recorded)))
  const text = view.container.textContent ?? ""
  expect(text).toContain("/work/alpha/kanna-app")
  expect(text).toContain("/work/beta/kanna-app")
  await clickOn(buttonNamed(view.container, "kanna-app · beta"))
  expect(recorded.navigations).toEqual(["/projects/p-beta"])
})

test("opening a discovered folder twice registers it once and lands on the project id the server assigned", async () => {
  const recorded = recorder()
  let finish = (_projectId: string) => {}
  view = await mountView(createElement(ProjectsDirectoryView, directoryProps(recorded, {
    onOpenDiscovered: (localPath) => {
      recorded.opened.push(localPath)
      return new Promise<string>((resolve) => { finish = resolve })
    },
  })))
  await clickOn(buttonNamed(view.container, "new-tool"))
  await clickOn(buttonNamed(view.container, "new-tool"))
  await act(async () => finish("p-new"))
  expect(recorded.opened).toEqual(["/work/new-tool"])
  expect(recorded.navigations).toEqual(["/projects/p-new"])
})

test("stacks open their own page, and the directory offers New project, Import and New stack", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectsDirectoryView, directoryProps(recorded)))
  await clickOn(buttonNamed(view.container, "Platform stack"))
  await clickOn(buttonNamed(view.container, "New project"))
  await clickOn(buttonNamed(view.container, "Import Claude sessions"))
  await clickOn(buttonNamed(view.container, "New stack"))
  expect(recorded.navigations).toEqual(["/stacks/s1"])
  expect(recorded.actions).toEqual(["add", "import", "stack"])
})

test("one search narrows saved projects, stacks and discovered folders by name or path, telling same-named repositories apart", async () => {
  view = await mountView(createElement(ProjectsDirectoryView, directoryProps(recorder())))
  const search = searchBox(view.container)
  expect(search.getAttribute("aria-label")).toBe("Search projects, stacks and folders")
  expect(results(view.container)).toEqual(["project:p-alpha", "project:p-beta", "stack:s1", "folder:/work/new-tool"])
  await typeInto(search, "beta/")
  expect(results(view.container)).toEqual(["project:p-beta"])
  await typeInto(search, "kanna-app")
  expect(results(view.container)).toEqual(["project:p-alpha", "project:p-beta", "stack:s1"])
  await typeInto(search, "tool")
  expect(results(view.container)).toEqual(["folder:/work/new-tool"])
  await typeInto(search, "zzz")
  expect(results(view.container)).toEqual([])
  expect(view.container.textContent).toContain("No matching projects.")
})

test("a typed search offers a Clear search button that empties the field, restores every result and keeps focus in the field", async () => {
  view = await mountView(createElement(ProjectsDirectoryView, directoryProps(recorder())))
  const search = searchBox(view.container)
  expect([...view.container.querySelectorAll("button")].some((node) => node.getAttribute("aria-label") === "Clear search")).toBe(false)
  await typeInto(search, "beta/")
  expect(results(view.container)).toEqual(["project:p-beta"])
  const clear = [...view.container.querySelectorAll("button")].find((node) => node.getAttribute("aria-label") === "Clear search")
  if (!clear) throw new Error("no Clear search button")
  await clickOn(clear)
  expect(searchBox(view.container).value).toBe("")
  expect(results(view.container)).toEqual(["project:p-alpha", "project:p-beta", "stack:s1", "folder:/work/new-tool"])
  expect(document.activeElement).toBe(searchBox(view.container))
})

test("the directory search is usable from the keyboard: arrows walk the matches, Enter opens the first, Escape clears", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectsDirectoryView, directoryProps(recorded)))
  const search = searchBox(view.container)
  await typeInto(search, "alpha")
  expect(results(view.container)).toEqual(["project:p-alpha", "stack:s1"])
  await press(search, "ArrowDown")
  expect(document.activeElement?.getAttribute("data-directory-result")).toBe("project:p-alpha")
  await press(document.activeElement ?? search, "ArrowDown")
  expect(document.activeElement?.getAttribute("data-directory-result")).toBe("stack:s1")
  await press(document.activeElement ?? search, "ArrowUp")
  expect(document.activeElement?.getAttribute("data-directory-result")).toBe("project:p-alpha")
  await press(search, "Enter")
  expect(recorded.navigations).toEqual(["/projects/p-alpha"])
  await press(search, "Escape")
  expect(searchBox(view.container).value).toBe("")
  expect(results(view.container)).toHaveLength(4)
})

test("while reconnecting the directory keeps its projects, stacks and folders but offers no changes", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectsDirectoryView, directoryProps(recorded, { offline: true })))
  expect(results(view.container)).toEqual(["project:p-alpha", "project:p-beta", "stack:s1", "folder:/work/new-tool"])
  expect(view.container.querySelector('[role="status"]')?.textContent).toContain("Reconnecting")
  for (const name of ["New project", "New stack", "Import Claude sessions", "new-tool"]) {
    expect(buttonNamed(view.container, name).disabled).toBe(true)
  }
  await clickOn(buttonNamed(view.container, "new-tool"))
  await clickOn(buttonNamed(view.container, "kanna-app · alpha"))
  expect(recorded.opened).toEqual([])
  expect(recorded.navigations).toEqual(["/projects/p-alpha"])
})

function activityText(container: HTMLElement, projectId: string): string {
  return container.querySelector(`[data-directory-result="project:${projectId}"] [data-project-activity]`)?.textContent ?? ""
}

test("each saved row shows waiting, running, total and last activity counted from its own project's sessions, and says when a project has none", async () => {
  const recorded = recorder()
  const empty = { projectId: "p-empty", label: "empty-tool", localPath: "/work/empty-tool", starred: false, activity: ACTIVITY.get("p-empty") ?? NO_PROJECT_ACTIVITY }
  const base = directoryProps(recorded)
  view = await mountView(createElement(ProjectsDirectoryView, { ...base, projects: [...base.projects, empty] }))
  expect(activityText(view.container, "p-alpha")).toBe("4 sessions1 waiting1 running5m ago")
  expect(activityText(view.container, "p-beta")).toBe("1 session1 waiting5m ago")
  expect(activityText(view.container, "p-empty")).toBe("0 sessionsNew")
  const list = buttonNamed(view.container, "List")
  expect(list.getAttribute("aria-pressed")).toBe("false")
  await clickOn(list)
  expect(buttonNamed(view.container, "List").getAttribute("aria-pressed")).toBe("true")
  expect(activityText(view.container, "p-alpha")).toBe("1 waiting1 running4 sessions5m ago")
  expect(activityText(view.container, "p-beta")).toBe("1 waiting1 session5m ago")
  expect(activityText(view.container, "p-empty")).toBe("0 sessionsNew")
  await typeInto(searchBox(view.container), "beta/")
  expect(results(view.container)).toEqual(["project:p-beta"])
  expect(activityText(view.container, "p-beta")).toBe("1 waiting1 session5m ago")
})
