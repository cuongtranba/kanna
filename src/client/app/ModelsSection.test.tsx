import { test, expect, describe, beforeEach } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement, typeInto } from "#client/lib/testing/mountView.tsx"
import { ModelsSection, type ModelsSectionHandlers } from "#client/app/ModelsSection.tsx"
import { useModelsSectionStore } from "#client/stores/modelsSectionStore.ts"
import type { CustomModelEntry } from "#shared/types.ts"
import type { DomPort } from "#client/ports/domPort.ts"

beforeEach(() => {
  useModelsSectionStore.setState({ editing: { kind: "list" } })
})

function makeDomFake(confirmResult: boolean): DomPort {
  return { confirmDialog: () => confirmResult } as unknown as DomPort
}

const noopHandlers: ModelsSectionHandlers = {
  onCreate: async () => {},
  onUpdate: async () => {},
  onDelete: async () => {},
}

function model(over: Partial<CustomModelEntry>): CustomModelEntry {
  return {
    id: "claude-opus-4-8",
    label: "Opus 4.8",
    provider: "claude",
    createdAt: 0,
    updatedAt: 0,
    ...over,
  }
}

function mount(props: Parameters<typeof ModelsSection>[0]) {
  return mountElement(<ModelsSection {...props} />)
}

function modelIdInput(container: HTMLElement) {
  return container.querySelector<HTMLInputElement>('input[placeholder="claude-opus-4-9"]')!
}

function labelInput(container: HTMLElement) {
  return container.querySelector<HTMLInputElement>('input[placeholder="Opus 4.9"]')!
}

function oneMillionCheckbox(container: HTMLElement) {
  const label = [...container.querySelectorAll("label")]
    .find((l) => l.textContent?.includes("Offer the 1M context window"))
  expect(label).toBeDefined()
  return label!.querySelector<HTMLInputElement>('input[type="checkbox"]')!
}

describe("ModelsSection — empty state", () => {
  test("shows per-provider empty placeholders", async () => {
    const { container } = await mount({ models: [], handlers: noopHandlers })
    expect(container.textContent).toContain("No Claude Code models configured.")
    expect(container.textContent).toContain("No Codex models configured.")
  })
})

describe("ModelsSection — list", () => {
  test("renders claude and codex rows with label + id", async () => {
    const { container } = await mount({
      models: [
        model({ id: "claude-opus-4-8", label: "Opus 4.8", provider: "claude" }),
        model({ id: "gpt-5.5", label: "GPT-5.5", provider: "codex" }),
      ],
      handlers: noopHandlers,
    })
    expect(container.textContent).toContain("Opus 4.8")
    expect(container.textContent).toContain("claude-opus-4-8")
    expect(container.textContent).toContain("GPT-5.5")
    expect(container.textContent).toContain("gpt-5.5")
  })

  test("delete button invokes onDelete with the model id (confirmed)", async () => {
    const deleted: string[] = []
    const { container } = await mount({
      models: [model({ id: "claude-opus-4-8", label: "Opus 4.8" })],
      handlers: { ...noopHandlers, onDelete: async (id) => { deleted.push(id) } },
      dom: makeDomFake(true),
    })
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Delete Opus 4.8"]')
    expect(button).not.toBeNull()
    await clickOn(button!)
    expect(deleted).toEqual(["claude-opus-4-8"])
  })

  test("delete is a no-op when confirm is cancelled", async () => {
    const deleted: string[] = []
    const { container } = await mount({
      models: [model({ id: "claude-opus-4-8", label: "Opus 4.8" })],
      handlers: { ...noopHandlers, onDelete: async (id) => { deleted.push(id) } },
      dom: makeDomFake(false),
    })
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Delete Opus 4.8"]')
    await clickOn(button!)
    expect(deleted).toEqual([])
  })
})

describe("ModelsSection — editor", () => {
  test("create submits trimmed id + label and returns to the list", async () => {
    const created: unknown[] = []
    const { container } = await mount({
      models: [],
      handlers: { ...noopHandlers, onCreate: async (input) => { created.push(input) } },
    })

    const addButtons = [...container.querySelectorAll("button")].filter(
      (b) => b.textContent?.includes("Add model"),
    )
    expect(addButtons).toHaveLength(2)
    await clickOn(addButtons[0]!)

    await typeInto(modelIdInput(container), "  claude-opus-4-9  ")
    await typeInto(labelInput(container), "  Opus 4.9  ")

    await clickOn(buttonNamed(container, "Add model"))

    expect(created).toEqual([
      {
        id: "claude-opus-4-9",
        label: "Opus 4.9",
        provider: "claude",
        contextWindowOptions: [{ id: "200k", label: "200k" }],
      },
    ])
    expect(
      [...container.querySelectorAll("button")].filter((b) => b.textContent?.includes("Add model")),
    ).toHaveLength(2)
  })

  test("duplicate id in the same provider blocks save", async () => {
    const { container } = await mount({
      models: [model({ id: "claude-opus-4-8", provider: "claude" })],
      handlers: noopHandlers,
    })
    const addButtons = [...container.querySelectorAll("button")].filter(
      (b) => b.textContent?.includes("Add model"),
    )
    await clickOn(addButtons[0]!)

    await typeInto(modelIdInput(container), "claude-opus-4-8")
    await typeInto(labelInput(container), "Clash")

    expect(container.textContent).toContain("A model with this id already exists.")
    expect(buttonNamed(container, "Add model").disabled).toBe(true)
  })

  test("edit submits a label patch against the existing id", async () => {
    const updates: Array<{ id: string; patch: unknown }> = []
    const { container } = await mount({
      models: [model({ id: "claude-opus-4-8", label: "Opus 4.8", supportedEfforts: ["low", "medium", "high", "max"] })],
      handlers: { ...noopHandlers, onUpdate: async (id, patch) => { updates.push({ id, patch }) } },
    })

    await clickOn(container.querySelector<HTMLButtonElement>('[aria-label="Edit Opus 4.8"]')!)
    expect(container.textContent).toContain("Edit model")

    await typeInto(labelInput(container), "Opus 4.8 (fast)")
    await clickOn(buttonNamed(container, "Save changes"))

    expect(updates).toEqual([
      {
        id: "claude-opus-4-8",
        patch: {
          label: "Opus 4.8 (fast)",
          supportedEfforts: ["low", "medium", "high", "max"],
          contextWindowOptions: [{ id: "200k", label: "200k" }, { id: "1m", label: "1M" }],
        },
      },
    ])
  })

  test("editing an entry that inherits 1M opens with the box ticked and keeps it", async () => {
    const updates: Array<{ id: string; patch: unknown }> = []
    const { container } = await mount({
      models: [model({ id: "claude-opus-5", label: "Opus 5" })],
      handlers: { ...noopHandlers, onUpdate: async (id, patch) => { updates.push({ id, patch }) } },
    })

    await clickOn(container.querySelector<HTMLButtonElement>('[aria-label="Edit Opus 5"]')!)
    expect(oneMillionCheckbox(container).checked).toBe(true)

    await clickOn(buttonNamed(container, "Save changes"))
    expect(updates[0]?.patch).toMatchObject({
      contextWindowOptions: [{ id: "200k", label: "200k" }, { id: "1m", label: "1M" }],
    })
  })

  test("unticking the box records 200k explicitly rather than inheriting", async () => {
    const updates: Array<{ id: string; patch: unknown }> = []
    const { container } = await mount({
      models: [model({ id: "claude-opus-5", label: "Opus 5" })],
      handlers: { ...noopHandlers, onUpdate: async (id, patch) => { updates.push({ id, patch }) } },
    })

    await clickOn(container.querySelector<HTMLButtonElement>('[aria-label="Edit Opus 5"]')!)
    await clickOn(oneMillionCheckbox(container))

    await clickOn(buttonNamed(container, "Save changes"))
    expect(updates[0]?.patch).toMatchObject({
      contextWindowOptions: [{ id: "200k", label: "200k" }],
    })
  })

  test("a failing save surfaces the error and keeps the editor open", async () => {
    const { container } = await mount({
      models: [],
      handlers: {
        ...noopHandlers,
        onCreate: async () => { throw new Error("server said no") },
      },
    })
    const addButtons = [...container.querySelectorAll("button")].filter(
      (b) => b.textContent?.includes("Add model"),
    )
    await clickOn(addButtons[0]!)
    await typeInto(modelIdInput(container), "gpt-5.5")
    await typeInto(labelInput(container), "GPT-5.5")

    await clickOn(buttonNamed(container, "Add model"))

    expect(container.textContent).toContain("server said no")
    expect(container.textContent).toContain("Add model")
    expect(buttonNamed(container, "Add model").disabled).toBe(false)
  })
})
