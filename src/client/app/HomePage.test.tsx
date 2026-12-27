import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import { EMPTY_CHAT_ACTIVITY, type KannaStatus, type SidebarChatRow, type SidebarData } from "#shared/types.ts"
import { buttonNamed, clickOn, mountView, richTextOf, typeInto } from "#client/lib/testing/mountView.tsx"
import { buildSessionIndex } from "#client/lib/sessionIndex.ts"
import { useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { HomeView, type HomeViewProps } from "#client/app/HomePage.tsx"

function chat(chatId: string, title: string, status: KannaStatus, localPath: string, lastMessageAt: number): SidebarChatRow {
  return { _id: chatId, _creationTime: 0, chatId, title, status, unread: false, localPath, provider: "claude", lastMessageAt, activity: EMPTY_CHAT_ACTIVITY }
}

const DATA: SidebarData = {
  starredProjectGroups: [],
  projectGroups: [
    {
      groupKey: "p-alpha",
      localPath: "/work/alpha/kanna-app",
      chats: [
        chat("w1", "Review sidebar layout", "waiting_for_user", "/work/alpha/kanna-app", 900),
        chat("r1", "Build the renderer", "running", "/work/alpha/kanna-app", 800),
        chat("i1", "Old idle work", "idle", "/work/alpha/kanna-app", 100),
      ],
      previewChats: [chat("w1", "Review sidebar layout", "waiting_for_user", "/work/alpha/kanna-app", 900)],
      olderChats: [],
      defaultCollapsed: false,
    },
    {
      groupKey: "p-beta",
      localPath: "/work/beta/kanna-app",
      chats: [
        chat("w2", "Review sidebar spacing", "waiting_for_user", "/work/beta/kanna-app", 700),
        chat("f1", "Broken import", "failed", "/work/beta/kanna-app", 600),
        chat("s1", "Starting up", "starting", "/work/beta/kanna-app", 500),
      ],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
    },
  ],
}

interface Harness {
  container: HTMLElement
  opened: string[]
  created: string[]
  navigations: string[]
}

afterEach(() => {
  useSessionScopeStore.getState().reset()
})

async function mount(overrides: Partial<HomeViewProps> = {}): Promise<Harness> {
  const opened: string[] = []
  const created: string[] = []
  const navigations: string[] = []
  const index = buildSessionIndex(DATA)
  const props: HomeViewProps = {
    sessions: index.sessions,
    projects: [
      { projectId: "p-alpha", label: "kanna-app · alpha", localPath: "/work/alpha/kanna-app", starred: false, folderMissing: false, displayPath: "/work/alpha/kanna-app" },
      { projectId: "p-beta", label: "kanna-app · beta", localPath: "/work/beta/kanna-app", starred: false, folderMissing: false, displayPath: "/work/beta/kanna-app" },
    ],
    nowMs: 1_000,
    onOpenChat: (chatId) => opened.push(chatId),
    onStart: async (projectId) => {
      created.push(projectId)
      return `chat-in-${projectId}`
    },
    onOpenStarted: () => {},
    onOpenProjects: () => navigations.push("projects"),
    onCreateProject: () => navigations.push("create-project"),
    onImportSessions: () => navigations.push("import"),
    ...overrides,
  }
  const { container } = await mountView(createElement(HomeView, props))
  return { container, opened, created, navigations }
}

function sessionRowIds(container: HTMLElement): string[] {
  return [...container.querySelectorAll("[data-session-row]")].map((node) => node.getAttribute("data-session-row") ?? "")
}

test("the attention link counts distinct waiting sessions and narrows the list to them", async () => {
  const harness = await mount()
  const waiting = buttonNamed(harness.container, "need your attention")
  expect(waiting.textContent).toBe("2 sessions need your attention")
  await clickOn(waiting)
  expect(sessionRowIds(harness.container)).toEqual(["w1", "w2"])
})

test("each filter shows exactly as many rows as its count, with starting counted as running", async () => {
  const harness = await mount()
  const expectations: Array<[string, number]> = [["All", 6], ["Needs you", 2], ["Running", 2], ["Failed", 1], ["Idle", 1]]
  for (const [label, count] of expectations) {
    const tab = buttonNamed(harness.container.querySelector("[data-session-filters]") ?? harness.container, label)
    expect(tab.textContent).toContain(String(count))
    await clickOn(tab)
    expect(sessionRowIds(harness.container).length).toBe(count)
  }
  expect(harness.container.textContent).not.toContain("Completed")
})

test("selecting a waiting session from another project opens that exact session", async () => {
  const harness = await mount()
  const row = harness.container.querySelector('[data-session-row="w2"]')
  if (!(row instanceof HTMLElement)) throw new Error("no w2 row")
  await clickOn(row)
  expect(harness.opened).toEqual(["w2"])
})

test("rows from same-name repositories carry owner labels that tell them apart", async () => {
  const harness = await mount()
  const alpha = harness.container.querySelector('[data-session-row="w1"]')?.textContent ?? ""
  const beta = harness.container.querySelector('[data-session-row="w2"]')?.textContent ?? ""
  expect(alpha).toContain("alpha")
  expect(beta).toContain("beta")
})

test("a freshly opened Kanna lands on Home with the composer focused, so the user can type at once", async () => {
  const { container } = await mount()
  const field = container.querySelector('[role="textbox"]')
  if (!(field instanceof HTMLElement)) throw new Error("no composer")
  expect(document.activeElement).toBe(field)
})

test("Create empty session stays disabled until a project is chosen and then creates an empty session in that project only", async () => {
  const harness = await mount()
  const start = buttonNamed(harness.container, "Create empty session")
  expect(start.disabled).toBe(true)
  const picker = harness.container.querySelector('select[aria-label="Project for the new session"]')
  if (!(picker instanceof HTMLSelectElement)) throw new Error("no project picker")
  await act(async () => {
    picker.value = "p-beta"
    picker.dispatchEvent(new Event("change", { bubbles: true }))
  })
  expect(buttonNamed(harness.container, "Create empty session").disabled).toBe(false)
  await clickOn(buttonNamed(harness.container, "Create empty session"))
  expect(harness.created).toEqual(["p-beta"])
})

test("a message sent from Home leaves the user there with an empty composer, so the next one can be sent at once, and Open session goes to the latest", async () => {
  const sent: string[] = []
  const openedAfterStart: string[] = []
  const { container } = await mount({
    onRoute: async (message) => ({ sure: true, projectIds: [message.includes("beta") ? "p-beta" : "p-alpha"] }),
    onStart: async (projectId, content) => {
      sent.push(`${projectId}:${content}`)
      return `chat-${sent.length}`
    },
    onOpenStarted: (projectId, chatId) => openedAfterStart.push(`${projectId}:${chatId}`),
  })
  const field = container.querySelector('[role="textbox"]')
  if (!(field instanceof HTMLElement)) throw new Error("no composer")
  for (const message of ["Fix the alpha build", "Review the beta importer"]) {
    await typeInto(field, message)
    await clickOn(buttonNamed(container, "Start and send"))
    expect(richTextOf(field)).toBe("")
  }
  expect(sent).toEqual(["p-alpha:Fix the alpha build", "p-beta:Review the beta importer"])
  expect(openedAfterStart).toEqual([])
  expect(container.textContent).toContain("A session started in kanna-app · beta.")
  await clickOn(buttonNamed(container, "Open session"))
  expect(openedAfterStart).toEqual(["p-beta:chat-2"])
})

test("an empty session created from Home opens, because it waits for its first message there", async () => {
  const openedAfterStart: string[] = []
  const { container } = await mount({ onOpenStarted: (_projectId, chatId) => openedAfterStart.push(chatId) })
  await act(async () => useSessionScopeStore.getState().chooseProject("home", "p-beta"))
  await clickOn(buttonNamed(container, "Create empty session"))
  expect(openedAfterStart).toEqual(["chat-in-p-beta"])
})

test("with no projects Home offers Open project, Create project and Import Claude sessions", async () => {
  const harness = await mount({ sessions: [], projects: [] })
  await clickOn(buttonNamed(harness.container, "Open project"))
  await clickOn(buttonNamed(harness.container, "Create project"))
  await clickOn(buttonNamed(harness.container, "Import Claude sessions"))
  expect(harness.navigations).toEqual(["projects", "create-project", "import"])
})

test("while reconnecting Home keeps the last sessions, says they may be stale and holds the start without losing the draft", async () => {
  const harness = await mount({ offline: true })
  expect(sessionRowIds(harness.container)).toHaveLength(6)
  expect(harness.container.querySelector('[role="status"]')?.textContent).toContain("Reconnecting")
  const picker = harness.container.querySelector('select[aria-label="Project for the new session"]')
  const field = harness.container.querySelector('[role="textbox"][aria-label="What should the session do?"]')
  if (!(picker instanceof HTMLSelectElement) || !(field instanceof HTMLElement)) throw new Error("no composer")
  await act(async () => {
    picker.value = "p-beta"
    picker.dispatchEvent(new Event("change", { bubbles: true }))
  })
  await typeInto(field, "Fix the import")
  expect(buttonNamed(harness.container, "Start and send").disabled).toBe(true)
  await act(async () => {
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true, cancelable: true }))
  })
  expect(harness.created).toEqual([])
  expect(richTextOf(field)).toBe("Fix the import")
})

function idleBacklog(): SidebarData {
  const path = "/work/alpha/kanna-app"
  const idle = Array.from({ length: 151 }, (_, index) => chat(`idle-${String(index).padStart(3, "0")}`, `Idle task ${index}`, "idle", path, index === 1 ? 1_000 : 1_000 + index))
  return {
    starredProjectGroups: [],
    projectGroups: [{ groupKey: "p-alpha", localPath: path, chats: [chat("w-new", "Answer the reviewer", "waiting_for_user", path, 9_000), ...idle], previewChats: [], olderChats: [], defaultCollapsed: false }],
  }
}

async function chooseDisplayOption(container: HTMLElement, label: string) {
  await clickOn(buttonNamed(container, "Display options"))
  await clickOn(buttonNamed(document.body, label))
}

test("Oldest first orders the chosen filter by last activity before the first page is cut, and keeps the filter, the draft and each row's identity", async () => {
  const harness = await mount({ sessions: buildSessionIndex(idleBacklog()).sessions })
  const field = harness.container.querySelector('[role="textbox"]')
  if (!(field instanceof HTMLElement)) throw new Error("no composer")
  await typeInto(field, "Keep this draft")
  const filters = harness.container.querySelector("[data-session-filters]")
  if (!(filters instanceof HTMLElement)) throw new Error("no filters")
  await clickOn(buttonNamed(filters, "Idle"))
  expect(sessionRowIds(harness.container).slice(0, 2)).toEqual(["idle-150", "idle-149"])
  await chooseDisplayOption(harness.container, "Show oldest first")
  const oldest = sessionRowIds(harness.container)
  expect(oldest.slice(0, 3)).toEqual(["idle-001", "idle-000", "idle-002"])
  expect(oldest).toHaveLength(150)
  expect(oldest).not.toContain("idle-150")
  expect(buttonNamed(harness.container, "Show more").textContent).toContain("(1)")
  expect(buttonNamed(filters, "Idle").getAttribute("aria-pressed")).toBe("true")
  expect(richTextOf(field)).toBe("Keep this draft")
  await chooseDisplayOption(harness.container, "Compact rows")
  expect(harness.container.querySelector("[data-session-density]")?.getAttribute("data-session-density")).toBe("compact")
  expect(sessionRowIds(harness.container)).toEqual(oldest)
  await chooseDisplayOption(harness.container, "Show newest first")
  expect(sessionRowIds(harness.container).slice(0, 2)).toEqual(["idle-150", "idle-149"])
  expect(harness.created).toEqual([])
})

test("with nothing waiting the attention link says everyone is caught up", async () => {
  const harness = await mount({ sessions: buildSessionIndex(idleBacklog()).sessions.filter((entry) => entry.status !== "waiting_for_user") })
  expect(buttonNamed(harness.container, "caught up").textContent).toBe("You’re all caught up")
})
