import { expect, test } from "vite-plus/test"
import { fixtureChat, WORKSPACE_DATA } from "../lib/testing/workspaceFixture"
import { displayedProject, workspaceCommands } from "./workspaceCommands"

function commandTarget(id: string, project: ReturnType<typeof displayedProject>) {
  return workspaceCommands(project).find((command) => command.id === id)
}

test("a project page is the current project for New session, whatever chat was open before", () => {
  const shown = displayedProject("/projects/p-beta/sessions", WORKSPACE_DATA)
  expect(shown).toEqual({ projectId: "p-beta", label: "kanna-app · beta" })
  expect(commandTarget("new-session-current", shown)?.target).toEqual({ kind: "new-session", projectId: "p-beta" })
})

test("an open chat makes its own project current", () => {
  const chatId = WORKSPACE_DATA.projectGroups[0]?.chats[0]?.chatId ?? ""
  expect(displayedProject(`/chat/${chatId}`, WORKSPACE_DATA)?.projectId).toBe("p-alpha")
})

test("Home, Settings and the directory have no current project, so New session says to pick one", () => {
  for (const path of ["/", "/settings/general", "/projects", "/automations"]) {
    const shown = displayedProject(path, WORKSPACE_DATA)
    expect(shown).toBeNull()
    expect(commandTarget("new-session-current", shown)?.target).toBeNull()
  }
})

test("a chat or project that is no longer listed is not treated as current", () => {
  expect(displayedProject("/chat/missing-chat", WORKSPACE_DATA)).toBeNull()
  expect(displayedProject("/projects/missing-project", WORKSPACE_DATA)).toBeNull()
  expect(fixtureChat("x", "y").chatId).toBe("x")
})

test("the palette can go to Projects and Automations", () => {
  const paths = workspaceCommands(null).flatMap((command) => command.target?.kind === "path" ? [command.target.path] : [])
  expect(paths).toContain("/projects")
  expect(paths).toContain("/automations")
})
