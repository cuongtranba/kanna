import { afterEach, expect, test } from "vite-plus/test"
import { createElement } from "react"
import "../lib/testing/setupHappyDom"
import { buildSessionIndex, sessionsInProject } from "../lib/sessionIndex"
import { WORKSPACE_DATA, buttonNamed, clickOn, mountView, sessionRowIds, type MountedView } from "../lib/testing/workspaceFixture"
import { useSessionScopeStore } from "../stores/sessionScopeStore"
import { ProjectView, type ProjectSection, type ProjectViewProps } from "./ProjectPage"

const INDEX = buildSessionIndex(WORKSPACE_DATA)

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useSessionScopeStore.getState().reset()
})

interface Recorded {
  navigations: string[]
  reviewed: string[]
}

function projectProps(projectId: "p-alpha" | "p-beta", section: ProjectSection, recorded: Recorded): ProjectViewProps {
  const label = projectId === "p-alpha" ? "kanna-app · alpha" : "kanna-app · beta"
  const localPath = projectId === "p-alpha" ? "/work/alpha/kanna-app" : "/work/beta/kanna-app"
  return {
    project: { projectId, label, localPath, starred: false, folderMissing: false, displayPath: localPath },
    section,
    sessions: sessionsInProject(INDEX.sessions, projectId),
    stacks: [{ stackId: "s1", title: "Platform stack" }],
    nowMs: 1_000,
    onNavigate: (path) => recorded.navigations.push(path),
    onOpenChat: () => {},
    onStart: async () => "chat-new",
    onOpenStarted: () => {},
    onReviewChanges: (chatId) => recorded.reviewed.push(chatId),
    onToggleStar: async () => {},
  }
}

function recorder(): Recorded {
  return { navigations: [], reviewed: [] }
}

function pressedFilter(container: HTMLElement): string {
  const pressed = container.querySelector("[data-session-filters] [aria-pressed='true']")
  return pressed?.textContent?.replace(/\d+/g, "").trim() ?? ""
}

test("the section bar moves between Overview, Sessions and Changes by URL and marks the current one", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectView, projectProps("p-alpha", "overview", recorded)))
  expect(buttonNamed(view.container, "Overview").getAttribute("aria-current")).toBe("page")
  await clickOn(buttonNamed(view.container, "Sessions"))
  await clickOn(buttonNamed(view.container, "Changes"))
  expect(recorded.navigations).toEqual(["/projects/p-alpha/sessions", "/projects/p-alpha/changes"])
})

test("Sessions lists this project's own sessions and none from the same-named project", async () => {
  view = await mountView(createElement(ProjectView, projectProps("p-alpha", "sessions", recorder())))
  expect(sessionRowIds(view.container).sort()).toEqual(["i1", "st1", "w1", "wt1"])
})

test("a filter chosen in project A is still chosen after visiting B and coming back", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectView, projectProps("p-alpha", "sessions", recorded)))
  await clickOn(buttonNamed(view.container.querySelector("[data-session-filters]") ?? view.container, "Needs you"))
  expect(sessionRowIds(view.container)).toEqual(["w1"])
  await view.render(createElement(ProjectView, projectProps("p-beta", "sessions", recorded)))
  expect(pressedFilter(view.container)).toBe("All")
  await view.render(createElement(ProjectView, projectProps("p-alpha", "sessions", recorded)))
  expect(pressedFilter(view.container)).toBe("Needs you")
  expect(sessionRowIds(view.container)).toEqual(["w1"])
})

test("Changes groups sessions by checkout and reviews the session chosen for that checkout", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectView, projectProps("p-alpha", "changes", recorded)))
  const groups = [...view.container.querySelectorAll("[data-checkout]")]
  expect(groups.map((node) => node.getAttribute("data-checkout"))).toEqual(["/work/alpha/kanna-app", "/work/alpha/kanna-app-wt/feature-x"])
  expect(groups[0]?.textContent).toContain("Main checkout")
  expect(groups[1]?.textContent).toContain("feature-x")
  const worktree = groups[1]
  if (!(worktree instanceof HTMLElement)) throw new Error("no worktree group")
  await clickOn(buttonNamed(worktree, "Review changes"))
  expect(recorded.reviewed).toEqual(["wt1"])
})

test("Overview links to the project's boards and to the stacks it belongs to", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectView, projectProps("p-alpha", "overview", recorded)))
  await clickOn(buttonNamed(view.container, "Boards"))
  await clickOn(buttonNamed(view.container, "Platform stack"))
  expect(recorded.navigations).toEqual(["/boards/p-alpha", "/stacks/s1"])
})

test("while reconnecting the project page keeps its sessions and holds New session", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectView, { ...projectProps("p-alpha", "overview", recorded), offline: true }))
  expect(sessionRowIds(view.container).sort()).toEqual(["i1", "st1", "w1", "wt1"])
  expect(view.container.querySelector('[role="status"]')?.textContent).toContain("Reconnecting")
  expect(buttonNamed(view.container, "New session").disabled).toBe(true)
})
