import { afterEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter, useLocation } from "react-router-dom"
import type { CronJobsGlobalRow } from "#shared/cron/types.ts"
import { EMPTY_CHAT_ACTIVITY, type SidebarChatRow } from "#shared/types.ts"
import { humanizeSchedule } from "#shared/cron/humanize.ts"
import { makeFakeDomPort, makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { waitFor } from "#client/lib/testing/waitFor.ts"
import type { WebSocketLike, WebSocketPort } from "#client/ports/webSocketPort.ts"
import { useAutomationsDialogStore } from "#client/stores/automationsDialogStore.ts"
import { useCronJobsStore } from "#client/stores/cronJobsStore.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { usePendingActionsStore } from "#client/stores/pendingActionsStore.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { KannaSocketProvider } from "#client/app/KannaSocketProvider.tsx"
import { RailPrimaryNav } from "#client/app/RailPrimaryNav.tsx"
import { AutomationsDialog } from "#client/app/rail/RailAutomationsDialog.tsx"
import { KannaSocket } from "#client/app/socket.ts"
import type { PluginSidebarItem } from "#client/plugins/contributionRegistry.ts"

const NO_ITEMS: readonly PluginSidebarItem[] = []

function nav(items: readonly PluginSidebarItem[] = NO_ITEMS) {
  return (
    <RailPrimaryNav
      keybindings={null}
      pluginItems={items}
      currentProject={null}
      onCreateChat={async () => {}}
      onClose={() => {}}
      dom={domAdapter}
    />
  )
}

function render(items: readonly PluginSidebarItem[] = NO_ITEMS, path = "/") {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{nav(items)}</MemoryRouter>)
}

describe("RailPrimaryNav", () => {
  test("shows the unread count beside Inbox and nothing when everything is read", async () => {
    expect(render()).not.toContain("Inbox, ")
    useInboxStore.setState({ unreadCount: 120 })
    try {
      const { container, cleanup } = await renderClientMarkup(<MemoryRouter>{nav()}</MemoryRouter>)
      try {
        const inbox = [...container.querySelectorAll("button")].find((button) => button.textContent?.startsWith("Inbox"))
        expect(inbox?.textContent).toContain("Inbox, 120 unread")
        expect(inbox?.textContent).toContain("99+")
      } finally {
        await cleanup()
      }
    } finally {
      useInboxStore.setState(useInboxStore.getInitialState())
    }
  })

  test("Inbox draws its name like every other destination, and with nothing unread no row in the rail is a filled slab", () => {
    const markup = render()
    expect(markup).toMatch(/<span class="min-w-0 flex-1 truncate">Inbox</)
    expect(markup).not.toContain("bg-primary")
  })

  test("contributes nothing when no plugin supplied a sidebar item", () => {
    expect(render()).not.toContain("plugin-sidebar-items")
  })

  test("a plugin's sidebar item sits beside the built-in destinations and is marked while its page is open", () => {
    const items: readonly PluginSidebarItem[] = [
      { pluginId: "hello", id: "main", title: "Hello", icon: "LayoutDashboard", surface: "main" },
    ]
    const idle = render(items)
    expect(idle).toContain("Hello")
    expect(idle).toContain("Automations")
    expect(idle).not.toMatch(/data-testid="plugin-sidebar-item:hello:main"[^>]*\sdisabled=""/)
    expect(idle).not.toMatch(/plugin-sidebar-item:hello:main"[^>]*aria-current="page"/)
    expect(idle).not.toMatch(/plugin-sidebar-item:hello:main"[^>]*bg-selected font-\[550\]/)
    const open = render(items, "/plugins/hello/main")
    expect(open).toMatch(/plugin-sidebar-item:hello:main"[^>]*aria-current="page"/)
    expect(open).toMatch(/plugin-sidebar-item:hello:main"[^>]*bg-selected font-\[550\]/)
  })

  test("inside a project New session names that project and creates exactly one chat there; elsewhere it is New session, choose a project", async () => {
    const created: string[] = []
    const inProject = (
      <MemoryRouter>
        <RailPrimaryNav
          keybindings={null}
          pluginItems={NO_ITEMS}
          currentProject={{ id: "p-alpha", label: "kanna-app · alpha" }}
          onCreateChat={async (projectId) => { created.push(projectId) }}
          onClose={() => {}}
          dom={domAdapter}
        />
      </MemoryRouter>
    )
    const { container, cleanup } = await renderClientMarkup(inProject)
    try {
      const first = container.querySelector('nav[aria-label="Workspace"] button')
      if (!(first instanceof HTMLButtonElement)) throw new Error("no create button")
      expect(first.textContent).toBe("New session in kanna-app · alpha")
      await act(async () => first.click())
      expect(created).toEqual(["p-alpha"])
    } finally {
      await cleanup()
    }
    expect(render()).toContain("New session<span class=\"sr-only\">, choose a project</span>")
  })
})

function sidebarChat(chatId: string, localPath: string): SidebarChatRow {
  return { _id: chatId, _creationTime: 0, chatId, title: "Nightly checks", status: "idle", unread: false, localPath, provider: "claude", lastMessageAt: 1, activity: EMPTY_CHAT_ACTIVITY }
}

function cronRow(index: number, paused = false): CronJobsGlobalRow {
  return {
    projectId: `project-${String(index)}`,
    projectPath: `/repo/project-${String(index)}`,
    chatId: `chat-${String(index)}`,
    chatTitle: `chat ${String(index)}`,
    job: {
      jobId: `cron-${String(index)}`,
      instruction: `check ci ${String(index)}`,
      mode: "inline",
      scheduleText: "every 5m",
      schedule: { type: "interval", ms: 300_000 },
      paused,
      armedAt: 1_000,
      nextFireAt: paused ? null : 301_000,
      lastRun: null,
      recentRuns: [],
    },
  }
}

function heldAckSocket() {
  const sent: string[] = []
  const held: string[] = []
  const messageHandlers: Array<(event?: Event | MessageEvent) => void> = []
  const ws: WebSocketLike = {
    readyState: 1,
    send: (data) => {
      sent.push(data)
      const envelope = JSON.parse(data)
      if (envelope.type === "command") held.push(envelope.id)
    },
    close: () => {},
    addEventListener: (type, handler) => {
      if (type === "message") messageHandlers.push(handler)
    },
  }
  const webSocket: WebSocketPort = { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3, create: () => ws }
  const socket = new KannaSocket("ws://localhost/ws", { dom: makeFakeDomPort(), timer: makeFakeTimerPort(), webSocket })
  socket.start()
  return {
    socket,
    commands: () => sent.map((frame) => JSON.parse(frame)).filter((envelope) => envelope.type === "command").map((envelope) => envelope.command),
    releaseAcks: () => act(async () => {
      for (const id of held.splice(0)) {
        const ack = new MessageEvent("message", { data: JSON.stringify({ v: 1, type: "ack", id, result: { ok: true } }) })
        messageHandlers.forEach((handler) => handler(ack))
      }
    }),
  }
}

const visitedPaths: string[] = []

function PathProbe() {
  const { pathname } = useLocation()
  visitedPaths.push(pathname)
  return null
}

async function mountWithDialog(path = "/", onClose: () => void = () => {}) {
  const harness = heldAckSocket()
  const rendered = await renderClientMarkup(
    <MemoryRouter initialEntries={[path]}>
      <KannaSocketProvider socket={harness.socket}>
        <RailPrimaryNav keybindings={null} pluginItems={NO_ITEMS} currentProject={null} onCreateChat={async () => {}} onClose={onClose} dom={domAdapter} />
        <AutomationsDialog dom={domAdapter} />
        <PathProbe />
      </KannaSocketProvider>
    </MemoryRouter>,
  )
  return {
    ...harness,
    container: rendered.container,
    cleanup: async () => {
      await rendered.cleanup()
      harness.socket.dispose()
    },
  }
}

function automationsTrigger(container: HTMLElement): HTMLButtonElement {
  const trigger = [...container.querySelectorAll("button")].find((button) => button.textContent === "Automations")
  if (!trigger) throw new Error("no Automations entry in the rail")
  return trigger
}

function openDialog(): HTMLElement | null {
  return document.querySelector('[role="dialog"]')
}

function scheduleRow(chatId: string, jobId: string): HTMLElement {
  const row = document.querySelector(`[role="dialog"] li[data-chat-id="${chatId}"][data-cron-job="${jobId}"]`)
  if (!(row instanceof HTMLElement)) throw new Error(`no schedule row for ${chatId} ${jobId}`)
  return row
}

function scheduleButton(jobId: string, chatId = jobId.replace("cron", "chat")): HTMLButtonElement {
  const button = scheduleRow(chatId, jobId).querySelector("button")
  if (!(button instanceof HTMLButtonElement)) throw new Error(`no schedule action for ${jobId}`)
  return button
}

describe("RailPrimaryNav Automations dialog", () => {
  afterEach(() => {
    useCronJobsStore.setState(useCronJobsStore.getInitialState())
    usePendingActionsStore.setState(usePendingActionsStore.getInitialState())
    useKannaStateStore.setState(useKannaStateStore.getInitialState())
    useAutomationsDialogStore.setState(useAutomationsDialogStore.getInitialState())
    visitedPaths.length = 0
  })

  test("the rail entry opens a dialog listing every armed cron job with its schedule and toggle, and Escape returns focus to the entry", async () => {
    useCronJobsStore.getState().setRows([cronRow(1), cronRow(2, true)])
    const view = await mountWithDialog()
    try {
      const trigger = automationsTrigger(view.container)
      trigger.focus()
      await act(async () => trigger.click())
      const dialog = openDialog()
      expect(dialog?.querySelector("h2")?.textContent).toBe("Automations")
      const when = humanizeSchedule({ type: "interval", ms: 300_000 }, "every 5m")
      expect(scheduleRow("chat-1", "cron-1").textContent).toBe(`check ci 1 · ${when}project-1 · chat 1Pause`)
      expect(scheduleRow("chat-2", "cron-2").textContent).toBe(`check ci 2 · ${when}project-2 · chat 2Resume`)
      expect(visitedPaths.at(-1)).toBe("/")
      const escapesSeenByWindow: string[] = []
      const recordEscape = (event: KeyboardEvent) => { if (event.key === "Escape") escapesSeenByWindow.push(event.key) }
      window.addEventListener("keydown", recordEscape)
      try {
        const focused = document.activeElement ?? document.body
        await act(async () => {
          focused.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
        })
      } finally {
        window.removeEventListener("keydown", recordEscape)
      }
      expect(escapesSeenByWindow).toEqual([])
      expect(openDialog()).toBeNull()
      await waitFor(() => document.activeElement === trigger)
      expect(document.activeElement).toBe(trigger)
    } finally {
      await view.cleanup()
    }
  })

  test("a schedule row pauses its own job in its own chat once, shows it pending until the server acks, then offers the action again", async () => {
    useKannaStateStore.setState({ connectionStatus: "connected" })
    useCronJobsStore.getState().setRows([cronRow(1), cronRow(2)])
    const view = await mountWithDialog()
    try {
      await act(async () => automationsTrigger(view.container).click())
      await act(async () => scheduleButton("cron-2").click())
      await act(async () => scheduleButton("cron-2").click())
      expect(view.commands()).toEqual([{ type: "cron.pause", chatId: "chat-2", jobId: "cron-2" }])
      expect(scheduleButton("cron-2").disabled).toBe(true)
      expect(scheduleButton("cron-2").getAttribute("aria-busy")).toBe("true")
      expect(scheduleButton("cron-2").textContent).toContain("Pausing")
      expect(scheduleButton("cron-1").disabled).toBe(false)
      await view.releaseAcks()
      expect(scheduleButton("cron-2").disabled).toBe(false)
      expect(scheduleButton("cron-2").textContent).toContain("Pause")
    } finally {
      await view.cleanup()
    }
  })

  test("with no schedules the dialog says so and its page links still open the full pages, closing the dialog and the drawer", async () => {
    let closed = 0
    const view = await mountWithDialog("/chat/c-7", () => { closed += 1 })
    try {
      await act(async () => automationsTrigger(view.container).click())
      const dialog = openDialog()
      expect(dialog?.textContent).toContain("No cron jobs armed")
      expect(dialog?.querySelector('[role="dialog"] ul')).toBeNull()
      expect(document.querySelector('nav[aria-label="Automation pages"]')).toBeNull()
      const manage = dialog?.querySelector('button[aria-label="Manage automation pages"]')
      if (!(manage instanceof HTMLButtonElement)) throw new Error("no Manage trigger")
      await act(async () => manage.click())
      expect(manage.getAttribute("aria-expanded")).toBe("true")
      await act(async () => {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
      })
      expect(document.querySelector('nav[aria-label="Automation pages"]')).toBeNull()
      expect(openDialog()).not.toBeNull()
      await act(async () => waitFor(() => document.activeElement === manage, 2000, "focus back on Manage"))
      await act(async () => manage.click())
      const links = [...document.querySelectorAll('nav[aria-label="Automation pages"] a')]
      expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
        ["Automations", "/automations"],
        ["Cron jobs", "/cron"],
        ["Webhooks", "/webhooks"],
        ["Workflows", "/workflows/c-7"],
      ])
      const cron = links.find((link) => link.textContent === "Cron jobs")
      if (!(cron instanceof HTMLAnchorElement)) throw new Error("no Cron jobs link")
      await act(async () => cron.click())
      expect(visitedPaths.at(-1)).toBe("/cron")
      expect(openDialog()).toBeNull()
      expect(closed).toBe(1)
    } finally {
      await view.cleanup()
    }
  })
  test("two jobs with the same instruction and schedule in two same-named projects are told apart by owner, and each action pauses only its own chat's job", async () => {
    const twin = (chatId: string, localPath: string): CronJobsGlobalRow => ({
      ...cronRow(1),
      projectId: `p-${chatId}`,
      projectPath: localPath,
      chatId,
      chatTitle: "Nightly checks",
      job: { ...cronRow(1).job, jobId: "cron-shared" },
    })
    useKannaStateStore.setState({
      connectionStatus: "connected",
      sidebarData: {
        starredProjectGroups: [],
        projectGroups: [
          { groupKey: "p-alpha", localPath: "/work/alpha/kanna-app", chats: [sidebarChat("c-alpha", "/work/alpha/kanna-app")], previewChats: [], olderChats: [], defaultCollapsed: false },
          { groupKey: "p-beta", localPath: "/work/beta/kanna-app", chats: [sidebarChat("c-beta", "/work/beta/kanna-app")], previewChats: [], olderChats: [], defaultCollapsed: false },
        ],
      },
    })
    useCronJobsStore.getState().setRows([twin("c-alpha", "/work/alpha/kanna-app"), twin("c-beta", "/work/beta/kanna-app")])
    const view = await mountWithDialog()
    try {
      await act(async () => automationsTrigger(view.container).click())
      const alpha = scheduleRow("c-alpha", "cron-shared")
      const beta = scheduleRow("c-beta", "cron-shared")
      expect(alpha.textContent).toContain("kanna-app · alpha · Nightly checks")
      expect(beta.textContent).toContain("kanna-app · beta · Nightly checks")
      const betaAction = scheduleButton("cron-shared", "c-beta")
      expect(betaAction.getAttribute("aria-label")).toBe("Pause “check ci 1” in Nightly checks, kanna-app · beta")
      const instruction = beta.querySelector("p")
      if (!(instruction instanceof HTMLElement)) throw new Error("no instruction text")
      await act(async () => instruction.click())
      await act(async () => beta.click())
      expect(view.commands()).toEqual([])
      await act(async () => betaAction.click())
      expect(view.commands()).toEqual([{ type: "cron.pause", chatId: "c-beta", jobId: "cron-shared" }])
      expect(scheduleButton("cron-shared", "c-alpha").disabled).toBe(false)
    } finally {
      await view.cleanup()
    }
  })

  test("without sidebar entries for their sessions, two jobs in same-named projects are still told apart by a short path suffix, also after the sidebar arrives for one of them", async () => {
    const twin = (chatId: string, localPath: string): CronJobsGlobalRow => ({
      ...cronRow(1),
      projectId: `p-${chatId}`,
      projectPath: localPath,
      chatId,
      chatTitle: "Nightly checks",
      job: { ...cronRow(1).job, jobId: "cron-shared" },
    })
    useKannaStateStore.setState({ connectionStatus: "connected" })
    useCronJobsStore.getState().setRows([twin("c-alpha", "/work/alpha/kanna-app"), twin("c-beta", "/work/beta/kanna-app")])
    const view = await mountWithDialog()
    try {
      await act(async () => automationsTrigger(view.container).click())
      expect(scheduleRow("c-alpha", "cron-shared").textContent).toContain("kanna-app · alpha · Nightly checks")
      expect(scheduleRow("c-beta", "cron-shared").textContent).toContain("kanna-app · beta · Nightly checks")
      await act(async () => {
        useKannaStateStore.setState({
          sidebarData: {
            starredProjectGroups: [],
            projectGroups: [
              { groupKey: "p-alpha", localPath: "/work/alpha/kanna-app", chats: [sidebarChat("c-alpha", "/work/alpha/kanna-app")], previewChats: [], olderChats: [], defaultCollapsed: false },
            ],
          },
        })
      })
      expect(scheduleRow("c-alpha", "cron-shared").textContent).toContain("kanna-app · alpha · Nightly checks")
      expect(scheduleRow("c-beta", "cron-shared").textContent).toContain("kanna-app · beta · Nightly checks")
      const betaAction = scheduleButton("cron-shared", "c-beta")
      expect(betaAction.getAttribute("aria-label")).toBe("Pause “check ci 1” in Nightly checks, kanna-app · beta")
      await act(async () => betaAction.click())
      expect(view.commands()).toEqual([{ type: "cron.pause", chatId: "c-beta", jobId: "cron-shared" }])
    } finally {
      await view.cleanup()
    }
  })

  test("after a reconnect the jobs stay blocked until Kanna sends a fresh list, then the action targets the job from that list", async () => {
    useKannaStateStore.setState({ connectionStatus: "connected" })
    useCronJobsStore.getState().setRows([cronRow(1), cronRow(2)])
    const view = await mountWithDialog()
    try {
      await act(async () => automationsTrigger(view.container).click())
      expect(scheduleButton("cron-1").disabled).toBe(false)
      await act(async () => {
        useKannaStateStore.setState({ connectionStatus: "disconnected" })
        useCronJobsStore.getState().markUnconfirmed()
      })
      await act(async () => useKannaStateStore.setState({ connectionStatus: "connected" }))
      const note = openDialog()?.querySelector('[role="status"]')
      expect(note?.textContent).toContain("Checking these schedules")
      expect(scheduleButton("cron-1").disabled).toBe(true)
      expect(scheduleButton("cron-1").getAttribute("aria-describedby")).toBe(note?.id)
      await act(async () => scheduleButton("cron-1").click())
      expect(view.commands()).toEqual([])
      await act(async () => useCronJobsStore.getState().setRows([cronRow(2, true)]))
      expect(document.querySelector('[role="dialog"] li[data-cron-job="cron-1"]')).toBeNull()
      expect(openDialog()?.querySelector('[role="status"]')).toBeNull()
      await act(async () => scheduleButton("cron-2").click())
      expect(view.commands()).toEqual([{ type: "cron.resume", chatId: "chat-2", jobId: "cron-2" }])
    } finally {
      await view.cleanup()
    }
  })

  test("while Kanna is disconnected the dialog still lists every job but blocks pause and resume and says why", async () => {
    useKannaStateStore.setState({ connectionStatus: "disconnected" })
    useCronJobsStore.getState().setRows([cronRow(1), cronRow(2, true)])
    const view = await mountWithDialog()
    try {
      await act(async () => automationsTrigger(view.container).click())
      const note = openDialog()?.querySelector('[role="status"]')
      expect(note?.textContent).toContain("Offline")
      for (const jobId of ["cron-1", "cron-2"]) {
        const action = scheduleButton(jobId)
        expect(action.disabled).toBe(true)
        expect(action.getAttribute("aria-describedby")).toBe(note?.id)
        await act(async () => action.click())
      }
      expect(view.commands()).toEqual([])
    } finally {
      await view.cleanup()
    }
  })
})
