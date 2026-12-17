import { afterEach, expect, test } from "vite-plus/test"
import { createElement } from "react"
import "../lib/testing/setupHappyDom"
import type { SidebarData } from "../../shared/types"
import { buildSessionIndex, sessionsInProject, type SessionEntry } from "../lib/sessionIndex"
import { WORKSPACE_DATA, buttonNamed, clickOn, fixtureChat, mountView, sessionRowIds, typeInto, type MountedView } from "../lib/testing/workspaceFixture"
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
  opened: string[]
}

function projectProps(projectId: "p-alpha" | "p-beta", section: ProjectSection, recorded: Recorded, sessions: readonly SessionEntry[] = sessionsInProject(INDEX.sessions, projectId)): ProjectViewProps {
  const label = projectId === "p-alpha" ? "kanna-app · alpha" : "kanna-app · beta"
  const localPath = projectId === "p-alpha" ? "/work/alpha/kanna-app" : "/work/beta/kanna-app"
  return {
    project: { projectId, label, localPath, starred: false, folderMissing: false, displayPath: localPath },
    section,
    sessions,
    stacks: [{ stackId: "s1", title: "Platform stack" }],
    nowMs: 1_000,
    onNavigate: (path) => recorded.navigations.push(path),
    onOpenChat: (chatId) => recorded.opened.push(chatId),
    onStart: async () => "chat-new",
    onOpenStarted: () => {},
    onReviewChanges: (chatId) => recorded.reviewed.push(chatId),
    onToggleStar: async () => {},
  }
}

function recorder(): Recorded {
  return { navigations: [], reviewed: [], opened: [] }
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

const ALPHA_PATH = "/work/alpha/kanna-app"
const BUSY_ALPHA: SidebarData = {
  starredProjectGroups: [],
  projectGroups: [
    {
      groupKey: "p-alpha",
      localPath: ALPHA_PATH,
      chats: [
        fixtureChat("old-wait", "Pick the retry policy", "waiting_for_user", ALPHA_PATH, 10),
        fixtureChat("dup-wait", "Review sidebar layout", "waiting_for_user", ALPHA_PATH, 20),
        fixtureChat("dup-idle", "Review sidebar layout", "idle", ALPHA_PATH, 600),
        fixtureChat("run", "Long build", "running", ALPHA_PATH, 500),
        fixtureChat("fail", "Broken migration", "failed", ALPHA_PATH, 400),
        fixtureChat("i3", "Idle three", "idle", ALPHA_PATH, 300),
        fixtureChat("i2", "Idle two", "idle", ALPHA_PATH, 200),
        fixtureChat("i1", "Idle one", "idle", ALPHA_PATH, 100),
      ],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
    },
    {
      groupKey: "p-beta",
      localPath: "/work/beta/kanna-app",
      chats: [fixtureChat("beta-dup", "Review sidebar layout", "idle", "/work/beta/kanna-app", 700)],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
    },
  ],
  stacks: [],
}
const BUSY_INDEX = buildSessionIndex(BUSY_ALPHA)

function busyProps(section: ProjectSection, recorded: Recorded): ProjectViewProps {
  return projectProps("p-alpha", section, recorded, sessionsInProject(BUSY_INDEX.sessions, "p-alpha"))
}

function rowsIn(container: HTMLElement, headingId: string): string[] {
  const section = container.querySelector(`section[aria-labelledby="${headingId}"]`)
  return section instanceof HTMLElement ? sessionRowIds(section) : []
}

test("with more than five sessions, every waiting one is under Waiting for you even when older than the recent five, and no session is listed twice", async () => {
  view = await mountView(createElement(ProjectView, busyProps("overview", recorder())))
  expect(rowsIn(view.container, "project-waiting-heading")).toEqual(["dup-wait", "old-wait"])
  expect(rowsIn(view.container, "project-recent-heading")).toEqual(["dup-idle", "run", "fail", "i3", "i2"])
  const shown = sessionRowIds(view.container)
  expect(new Set(shown).size).toBe(shown.length)
  expect(buttonNamed(view.container, "View all 8")).toBeTruthy()
})

test("each status count opens this project's Sessions with that filter chosen, and View all opens it unfiltered", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectView, busyProps("overview", recorded)))
  const tile = (filter: string) => {
    const node = view?.container.querySelector(`[data-status-count="${filter}"]`)
    if (!(node instanceof HTMLElement)) throw new Error(`no ${filter} count`)
    return node
  }
  expect(["needs_you", "running", "failed", "idle"].map((filter) => tile(filter).textContent)).toEqual(["Needs you2", "Running1", "Failed1", "Idle4"])
  await clickOn(tile("needs_you"))
  expect(recorded.navigations).toEqual(["/projects/p-alpha/sessions"])
  await view.render(createElement(ProjectView, busyProps("sessions", recorded)))
  expect(pressedFilter(view.container)).toBe("Needs you")
  expect(sessionRowIds(view.container)).toEqual(["dup-wait", "old-wait"])
  await view.render(createElement(ProjectView, busyProps("overview", recorded)))
  await clickOn(buttonNamed(view.container, "View all 8"))
  await view.render(createElement(ProjectView, busyProps("sessions", recorded)))
  expect(pressedFilter(view.container)).toBe("All")
  expect(sessionRowIds(view.container)).toHaveLength(8)
})

test("two sessions with the same title in one project carry different short id tags and each opens its own chat", async () => {
  const recorded = recorder()
  view = await mountView(createElement(ProjectView, busyProps("overview", recorded)))
  const tagOf = (chatId: string) => view?.container.querySelector(`[data-session-row="${chatId}"]`)?.textContent ?? ""
  const waitingTag = /#\w{4,}/.exec(tagOf("dup-wait"))?.[0]
  const idleTag = /#\w{4,}/.exec(tagOf("dup-idle"))?.[0]
  expect(waitingTag).toBeDefined()
  expect(idleTag).toBeDefined()
  expect(waitingTag).not.toBe(idleTag)
  expect(tagOf("i1")).not.toMatch(/#\w{4,}/)
  for (const chatId of ["dup-idle", "dup-wait"]) {
    const row = view.container.querySelector(`[data-session-row="${chatId}"]`)
    if (!(row instanceof HTMLElement)) throw new Error(`no row ${chatId}`)
    await clickOn(row)
  }
  expect(recorded.opened).toEqual(["dup-idle", "dup-wait"])
})

test("a draft typed on one project's overview is still there after visiting another project, which keeps its own empty draft", async () => {
  const recorded = recorder()
  const composer = () => {
    const field = view?.container.querySelector("textarea")
    if (!(field instanceof HTMLTextAreaElement)) throw new Error("no composer")
    return field
  }
  view = await mountView(createElement(ProjectView, busyProps("overview", recorded)))
  await typeInto(composer(), "Plan the alpha release")
  await view.render(createElement(ProjectView, projectProps("p-beta", "overview", recorded)))
  expect(composer().value).toBe("")
  await view.render(createElement(ProjectView, busyProps("overview", recorded)))
  expect(composer().value).toBe("Plan the alpha release")
  expect(rowsIn(view.container, "project-waiting-heading")).toEqual(["dup-wait", "old-wait"])
})
