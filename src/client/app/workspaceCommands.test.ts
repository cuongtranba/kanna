import { expect, test } from "vite-plus/test"
import { WORKSPACE_DATA } from "#client/lib/testing/workspaceFixture.ts"
import { runKeyCommand } from "#client/lib/keybindings.ts"
import { FIXED_PAGE_PATHS, resolvePageRoute } from "#client/lib/paneTree/index.ts"
import { displayedProject, navigationKeyCommands, workspaceCommands, type WorkspacePages } from "#client/app/workspaceCommands.ts"
import { visibleSettingsSidebarItems } from "#client/app/settingsSections.ts"

function commandTarget(id: string, project: ReturnType<typeof displayedProject>) {
  return workspaceCommands(project).find((command) => command.id === id)
}

test("a project page is the current project for New session, whatever chat was open before", () => {
  const shown = displayedProject("/projects/p-beta/sessions", WORKSPACE_DATA)
  expect(shown).toEqual({ projectId: "p-beta", label: "kanna-app · beta" })
  expect(commandTarget("createChatInCurrentProject", shown)?.target).toEqual({ kind: "new-session", projectId: "p-beta" })
})

test("an open chat makes its own project current", () => {
  const chatId = WORKSPACE_DATA.projectGroups[0]?.chats[0]?.chatId ?? ""
  expect(displayedProject(`/chat/${chatId}`, WORKSPACE_DATA)?.projectId).toBe("p-alpha")
})

test("Home, Settings and the directory have no current project, so New session says to pick one", () => {
  for (const path of ["/", "/settings/general", "/projects", "/automations"]) {
    const shown = displayedProject(path, WORKSPACE_DATA)
    expect(shown).toBeNull()
    expect(commandTarget("createChatInCurrentProject", shown)?.target).toBeNull()
  }
})

test("a chat or project that is no longer listed is not treated as current", () => {
  expect(displayedProject("/chat/missing-chat", WORKSPACE_DATA)).toBeNull()
  expect(displayedProject("/projects/missing-project", WORKSPACE_DATA)).toBeNull()
})

test("the palette can go to Projects and Automations", () => {
  const paths = workspaceCommands(null).flatMap((command) => command.target?.kind === "path" ? [command.target.path] : [])
  expect(paths).toContain("/projects")
  expect(paths).toContain("/automations")
})

function commandPaths(pages?: WorkspacePages): string[] {
  return workspaceCommands(null, pages).flatMap((command) => command.target?.kind === "path" ? [command.target.path] : [])
}

test("every page with a fixed address has a command, so a new page cannot ship without a bindable shortcut", () => {
  const reachable = new Set(commandPaths().map((path) => resolvePageRoute(path)?.page))
  const unreachable = FIXED_PAGE_PATHS.filter((path) => !reachable.has(resolvePageRoute(path)?.page))
  expect(unreachable).toEqual([])
})

test("every settings section and plugin page becomes a command of its own", () => {
  const pages: WorkspacePages = {
    settingsSections: visibleSettingsSidebarItems(true),
    pluginItems: [{ pluginId: "notes", id: "board", title: "Notes board", icon: "note", surface: "main" }],
  }
  const commands = workspaceCommands(null, pages)
  expect(commands.find((command) => command.id === "settings.keybindings")?.target).toEqual({ kind: "path", path: "/settings/keybindings" })
  expect(commands.find((command) => command.id === "plugin.notes.board")).toMatchObject({
    label: "Open Notes board",
    target: { kind: "path", path: "/plugins/notes/main" },
  })
  expect(commandPaths(pages).filter((path) => path === "/settings/general")).toHaveLength(1)
})

function pressOnPage(init: KeyboardEventInit, bindings: Record<string, string[]> | null = null): string[] {
  const visited: string[] = []
  const commands = workspaceCommands(null, { settingsSections: visibleSettingsSidebarItems(true), pluginItems: [] })
  const snapshot = bindings === null ? null : { bindings, warning: null, filePathDisplay: "" }
  runKeyCommand(navigationKeyCommands(commands, (path) => visited.push(path)), snapshot, new KeyboardEvent("keydown", { ...init, cancelable: true }))
  return visited
}

test("the default Home shortcut goes to Home on macOS and on Linux or Windows", () => {
  expect(pressOnPage({ key: "h", code: "KeyH", metaKey: true, ctrlKey: true })).toEqual(["/"])
  expect(pressOnPage({ key: "h", code: "KeyH", ctrlKey: true, altKey: true })).toEqual(["/"])
})

test("a shortcut the user gives a settings section opens that section", () => {
  const bindings = { "settings.models": ["cmd+ctrl+m"] }
  expect(pressOnPage({ key: "m", code: "KeyM", metaKey: true, ctrlKey: true }, bindings)).toEqual(["/settings/models"])
})

test("a page whose shortcut the user removed no longer answers its old default", () => {
  expect(pressOnPage({ key: "h", code: "KeyH", metaKey: true, ctrlKey: true }, { goHome: [] })).toEqual([])
})
