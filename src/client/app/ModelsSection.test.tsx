import { test, expect, describe, beforeEach } from "vite-plus/test"
import { act } from "react"
import { createRoot } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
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

async function mount(props: Parameters<typeof ModelsSection>[0]) {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(<ModelsSection {...props} />)
  })
  return {
    container,
    cleanup: async () => {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    },
  }
}

function clickText(container: HTMLElement, text: string) {
  const button = [...container.querySelectorAll("button")].find((b) => b.textContent === text)
  expect(button).toBeDefined()
  return act(async () => {
    button!.click()
  })
}

function type(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event("input", { bubbles: true }))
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
    const { container, cleanup } = await mount({ models: [], handlers: noopHandlers })
    expect(container.textContent).toContain("No Claude Code models configured.")
    expect(container.textContent).toContain("No Codex models configured.")
    await cleanup()
  })
})

describe("ModelsSection — list", () => {
  test("renders claude and codex rows with label + id", async () => {
    const { container, cleanup } = await mount({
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
    await cleanup()
  })

  test("delete button invokes onDelete with the model id (confirmed)", async () => {
    const deleted: string[] = []
    const { container, cleanup } = await mount({
      models: [model({ id: "claude-opus-4-8", label: "Opus 4.8" })],
      handlers: { ...noopHandlers, onDelete: async (id) => { deleted.push(id) } },
      dom: makeDomFake(true),
    })
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Delete Opus 4.8"]')
    expect(button).not.toBeNull()
    await act(async () => {
      button!.click()
    })
    expect(deleted).toEqual(["claude-opus-4-8"])
    await cleanup()
  })

  test("delete is a no-op when confirm is cancelled", async () => {
    const deleted: string[] = []
    const { container, cleanup } = await mount({
      models: [model({ id: "claude-opus-4-8", label: "Opus 4.8" })],
      handlers: { ...noopHandlers, onDelete: async (id) => { deleted.push(id) } },
      dom: makeDomFake(false),
    })
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Delete Opus 4.8"]')
    await act(async () => {
      button!.click()
    })
    expect(deleted).toEqual([])
    await cleanup()
  })
})

describe("ModelsSection — editor", () => {
  test("create submits trimmed id + label and returns to the list", async () => {
    const created: unknown[] = []
    const { container, cleanup } = await mount({
      models: [],
      handlers: { ...noopHandlers, onCreate: async (input) => { created.push(input) } },
    })

    const addButtons = [...container.querySelectorAll("button")].filter(
      (b) => b.textContent?.includes("Add model"),
    )
    expect(addButtons).toHaveLength(2)
    await act(async () => {
      addButtons[0]!.click()
    })

    await act(async () => {
      type(modelIdInput(container), "  claude-opus-4-9  ")
      type(labelInput(container), "  Opus 4.9  ")
    })

    await clickText(container, "Add model")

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
    await cleanup()
  })

  test("duplicate id in the same provider blocks save", async () => {
    const { container, cleanup } = await mount({
      models: [model({ id: "claude-opus-4-8", provider: "claude" })],
      handlers: noopHandlers,
    })
    const addButtons = [...container.querySelectorAll("button")].filter(
      (b) => b.textContent?.includes("Add model"),
    )
    await act(async () => {
      addButtons[0]!.click()
    })

    await act(async () => {
      type(modelIdInput(container), "claude-opus-4-8")
      type(labelInput(container), "Clash")
    })

    expect(container.textContent).toContain("A model with this id already exists.")
    const submit = [...container.querySelectorAll("button")].find((b) => b.textContent === "Add model")
    expect(submit!.disabled).toBe(true)
    await cleanup()
  })

  test("edit submits a label patch against the existing id", async () => {
    const updates: Array<{ id: string; patch: unknown }> = []
    const { container, cleanup } = await mount({
      models: [model({ id: "claude-opus-4-8", label: "Opus 4.8", supportedEfforts: ["low", "medium", "high", "max"] })],
      handlers: { ...noopHandlers, onUpdate: async (id, patch) => { updates.push({ id, patch }) } },
    })

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Edit Opus 4.8"]')!.click()
    })
    expect(container.textContent).toContain("Edit model")

    await act(async () => {
      type(labelInput(container), "Opus 4.8 (fast)")
    })
    await clickText(container, "Save changes")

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
    await cleanup()
  })

  test("editing an entry that inherits 1M opens with the box ticked and keeps it", async () => {
    const updates: Array<{ id: string; patch: unknown }> = []
    const { container, cleanup } = await mount({
      models: [model({ id: "claude-opus-5", label: "Opus 5" })],
      handlers: { ...noopHandlers, onUpdate: async (id, patch) => { updates.push({ id, patch }) } },
    })

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Edit Opus 5"]')!.click()
    })
    expect(oneMillionCheckbox(container).checked).toBe(true)

    await clickText(container, "Save changes")
    expect(updates[0]?.patch).toMatchObject({
      contextWindowOptions: [{ id: "200k", label: "200k" }, { id: "1m", label: "1M" }],
    })
    await cleanup()
  })

  test("unticking the box records 200k explicitly rather than inheriting", async () => {
    const updates: Array<{ id: string; patch: unknown }> = []
    const { container, cleanup } = await mount({
      models: [model({ id: "claude-opus-5", label: "Opus 5" })],
      handlers: { ...noopHandlers, onUpdate: async (id, patch) => { updates.push({ id, patch }) } },
    })

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Edit Opus 5"]')!.click()
    })
    await act(async () => {
      oneMillionCheckbox(container).click()
    })

    await clickText(container, "Save changes")
    expect(updates[0]?.patch).toMatchObject({
      contextWindowOptions: [{ id: "200k", label: "200k" }],
    })
    await cleanup()
  })

  test("a failing save surfaces the error and keeps the editor open", async () => {
    const { container, cleanup } = await mount({
      models: [],
      handlers: {
        ...noopHandlers,
        onCreate: async () => { throw new Error("server said no") },
      },
    })
    const addButtons = [...container.querySelectorAll("button")].filter(
      (b) => b.textContent?.includes("Add model"),
    )
    await act(async () => {
      addButtons[0]!.click()
    })
    await act(async () => {
      type(modelIdInput(container), "gpt-5.5")
      type(labelInput(container), "GPT-5.5")
    })

    await clickText(container, "Add model")

    expect(container.textContent).toContain("server said no")
    expect(container.textContent).toContain("Add model")
    const submit = [...container.querySelectorAll("button")].find((b) => b.textContent === "Add model")
    expect(submit!.disabled).toBe(false)
    await cleanup()
  })
})
