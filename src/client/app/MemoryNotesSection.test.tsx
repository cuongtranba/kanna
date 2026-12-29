import { afterEach, expect, test } from "vite-plus/test"
import { act } from "react"
import { buttonNamed, clickOn, mountView, typeInto, type MountedView } from "#client/lib/testing/mountView.tsx"
import { waitFor } from "#client/lib/testing/waitFor.ts"
import { makeFakeCommandPort, makeFakeDomPort, type FakeCommandPort } from "#client/adapters/testing/makeFakePorts.ts"
import type { MemoryRecord } from "#shared/memory/document.ts"
import type { ClientCommand } from "#shared/protocol.ts"
import { useMemorySectionStore } from "#client/stores/memorySectionStore.ts"
import { MemoryNotesSection } from "#client/app/MemoryNotesSection.tsx"

const SECTION_INITIAL = useMemorySectionStore.getInitialState()

const TESTING_POLICY: MemoryRecord = {
  name: "testing-policy",
  description: "Run only the suites a change can break",
  type: "feedback",
  content: "The host is shared, so a full run is slow.",
  updatedAt: 1_700_000_000_000,
}

const DEPLOY_HOST: MemoryRecord = {
  name: "deploy-host",
  description: "Where production runs",
  type: "reference",
  content: "Production is on the lowbit host.",
  updatedAt: 1_600_000_000_000,
}

const PROJECTS = [{ projectId: "p-alpha", label: "alpha" }]

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useMemorySectionStore.setState(SECTION_INITIAL)
})

interface FakeMemoryServer {
  socket: FakeCommandPort
  notes: MemoryRecord[]
}

function memoryServer(
  initial: MemoryRecord[],
  failing: Partial<Record<ClientCommand["type"], string>> = {},
): FakeMemoryServer {
  const server: FakeMemoryServer = {
    notes: [...initial],
    socket: makeFakeCommandPort((command) => {
      const failure = failing[command.type]
      if (failure) throw new Error(failure)
      if (command.type === "memory.list") return { notes: server.notes }
      if (command.type === "memory.forget") {
        server.notes = server.notes.filter((note) => note.name !== command.name)
        return undefined
      }
      if (command.type === "memory.save") {
        server.notes = [{ ...command.note, updatedAt: 1_800_000_000_000 }, ...server.notes.filter((note) => note.name !== command.note.name)]
        return undefined
      }
      if (command.type === "memory.dream") {
        server.notes = server.notes.slice(0, 1)
        return { saved: 2, forgotten: 1 }
      }
      return undefined
    }),
  }
  return server
}

async function shows(container: HTMLElement, text: string) {
  await act(async () => {
    await waitFor(() => container.textContent?.includes(text) === true, 2000, `"${text}" on screen`)
  })
}

async function mountNotes(server: FakeMemoryServer, confirmResult = true) {
  const dom = makeFakeDomPort()
  dom.confirmResult = confirmResult
  view = await mountView(<MemoryNotesSection socket={server.socket} projects={PROJECTS} dom={dom} />)
  return view.container
}

test("the global store lists each note memory.list returned with its type and description", async () => {
  const server = memoryServer([TESTING_POLICY, DEPLOY_HOST])
  const container = await mountNotes(server)
  await shows(container, "testing-policy")

  expect(server.socket.calls).toEqual([{ type: "memory.list", scope: "global" }])
  const rows = [...container.querySelectorAll("li")].map((row) => row.textContent)
  expect(rows).toHaveLength(2)
  expect(rows[0]).toContain("testing-policy")
  expect(rows[0]).toContain("Feedback")
  expect(rows[0]).toContain("Run only the suites a change can break")
  expect(rows[1]).toContain("deploy-host")
  expect(rows[1]).toContain("Reference")
})

test("a chosen project asks for that project's notes and a store without notes says so", async () => {
  useMemorySectionStore.getState().selectStore("p-alpha")
  const server = memoryServer([])
  const container = await mountNotes(server)
  await shows(container, "No notes here yet")

  expect(server.socket.calls).toEqual([{ type: "memory.list", scope: "project", projectId: "p-alpha" }])
  expect(container.querySelector("li")).toBeNull()
})

test("a list that cannot be read shows the server's reason instead of an empty store", async () => {
  const container = await mountNotes(memoryServer([TESTING_POLICY], { "memory.list": "Memory is not available on this server." }))
  await shows(container, "Memory is not available on this server.")

  expect(container.textContent).not.toContain("No notes here yet")
})

test("deleting a note after confirming forgets it and the list drops it", async () => {
  const server = memoryServer([TESTING_POLICY, DEPLOY_HOST])
  const container = await mountNotes(server)
  await shows(container, "testing-policy")

  await clickOn(buttonNamed(container, "Delete testing-policy"))
  await act(async () => {
    await waitFor(() => !container.textContent?.includes("testing-policy"), 2000, "the note to leave the list")
  })

  expect(server.socket.calls).toContainEqual({ type: "memory.forget", scope: "global", name: "testing-policy" })
  expect(container.textContent).toContain("deploy-host")
})

test("declining the confirmation keeps the note", async () => {
  const server = memoryServer([TESTING_POLICY])
  const container = await mountNotes(server, false)
  await shows(container, "testing-policy")

  await clickOn(buttonNamed(container, "Delete testing-policy"))

  expect(server.socket.calls.map((command) => command.type)).toEqual(["memory.list"])
  expect(container.textContent).toContain("testing-policy")
})

test("Consolidate now reports how many notes were saved and removed and shows the consolidated list", async () => {
  const server = memoryServer([TESTING_POLICY, DEPLOY_HOST])
  const container = await mountNotes(server)
  await shows(container, "deploy-host")

  await clickOn(buttonNamed(container, "Consolidate now"))
  await shows(container, "2 saved, 1 removed")

  expect(container.querySelectorAll("li")).toHaveLength(1)
})

test("a consolidation that fails shows the server's reason", async () => {
  const container = await mountNotes(memoryServer([TESTING_POLICY], { "memory.dream": "The model did not return a usable consolidation. Nothing was changed." }))
  await shows(container, "testing-policy")

  await clickOn(buttonNamed(container, "Consolidate now"))
  await shows(container, "Nothing was changed.")

  expect(container.querySelector('[role="alert"]')?.textContent).toContain("The model did not return a usable consolidation")
})

test("an opened note shows its content, keeps its name fixed and saves the edited text under that name", async () => {
  const server = memoryServer([TESTING_POLICY])
  const container = await mountNotes(server)
  await shows(container, "testing-policy")

  await clickOn(buttonNamed(container, "Edit testing-policy"))
  const name = container.querySelector<HTMLInputElement>('input[placeholder="testing-policy"]')
  const content = container.querySelector<HTMLTextAreaElement>("textarea")
  if (!name || !content) throw new Error("the editor did not open")
  expect(name.disabled).toBe(true)
  expect(content.value).toBe("The host is shared, so a full run is slow.")

  await typeInto(content, "Run the suites beside the files you touched.")
  await clickOn(buttonNamed(container, "Save changes"))
  await shows(container, "Add note")

  expect(server.socket.calls).toContainEqual({
    type: "memory.save",
    scope: "global",
    note: {
      name: "testing-policy",
      description: "Run only the suites a change can break",
      type: "feedback",
      content: "Run the suites beside the files you touched.",
    },
  })
})

test("a save the server rejects shows its reason and keeps the editor open with the text", async () => {
  const server = memoryServer([], { "memory.save": "This note looks like it contains a secret." })
  const container = await mountNotes(server)
  await shows(container, "No notes here yet")

  await clickOn(buttonNamed(container, "Add note"))
  const name = container.querySelector<HTMLInputElement>('input[placeholder="testing-policy"]')
  const description = container.querySelector<HTMLInputElement>('input[placeholder^="One line"]')
  const content = container.querySelector<HTMLTextAreaElement>("textarea")
  if (!name || !description || !content) throw new Error("the editor did not open")
  await typeInto(name, "api-key")
  await typeInto(description, "The key for the staging API")
  await typeInto(content, "sk-live-123")
  await clickOn(buttonNamed(container, "Add note"))
  await shows(container, "This note looks like it contains a secret.")

  expect(container.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe("sk-live-123")
})

test("a name that is not a lower-case slug is not sent and the editor says what a name may hold", async () => {
  const server = memoryServer([])
  const container = await mountNotes(server)
  await shows(container, "No notes here yet")

  await clickOn(buttonNamed(container, "Add note"))
  const name = container.querySelector<HTMLInputElement>('input[placeholder="testing-policy"]')
  const description = container.querySelector<HTMLInputElement>('input[placeholder^="One line"]')
  const content = container.querySelector<HTMLTextAreaElement>("textarea")
  if (!name || !description || !content) throw new Error("the editor did not open")
  await typeInto(name, "Testing Policy")
  await typeInto(description, "How to test")
  await typeInto(content, "Run targeted suites.")
  await clickOn(buttonNamed(container, "Add note"))
  await shows(container, "lower-case letters, digits and single dashes, such as")

  expect(server.socket.calls.map((command) => command.type)).toEqual(["memory.list"])
})
