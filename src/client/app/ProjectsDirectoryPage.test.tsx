import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import "../lib/testing/setupHappyDom"
import { buttonNamed, clickOn, mountView, type MountedView } from "../lib/testing/workspaceFixture"
import { ProjectsDirectoryView, type ProjectsDirectoryViewProps } from "./ProjectsDirectoryPage"

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
})

interface Recorded {
  navigations: string[]
  opened: string[]
  actions: string[]
}

function directoryProps(recorded: Recorded, overrides: Partial<ProjectsDirectoryViewProps> = {}): ProjectsDirectoryViewProps {
  return {
    projects: [
      { projectId: "p-alpha", label: "kanna-app · alpha", localPath: "/work/alpha/kanna-app", starred: true, sessionCount: 3 },
      { projectId: "p-beta", label: "kanna-app · beta", localPath: "/work/beta/kanna-app", starred: false, sessionCount: 1 },
    ],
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

test("stacks open their own page, and the directory offers Add project, Import and New stack", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectsDirectoryView, directoryProps(recorded)))
  await clickOn(buttonNamed(view.container, "Platform stack"))
  await clickOn(buttonNamed(view.container, "Add project"))
  await clickOn(buttonNamed(view.container, "Import Claude sessions"))
  await clickOn(buttonNamed(view.container, "New stack"))
  expect(recorded.navigations).toEqual(["/stacks/s1"])
  expect(recorded.actions).toEqual(["add", "import", "stack"])
})
