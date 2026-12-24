import { test, expect, describe, beforeEach } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement, typeInto } from "#client/lib/testing/mountView.tsx"
import { makeFakeDomPort } from "#client/adapters/testing/makeFakePorts.ts"
import { TextSnippetsSection, type TextSnippetsSectionHandlers } from "#client/app/TextSnippetsSection.tsx"
import { useTextSnippetsSectionStore } from "#client/stores/textSnippetsSectionStore.ts"
import type { TextSnippet } from "#shared/types.ts"

beforeEach(() => {
  useTextSnippetsSectionStore.setState({ editing: { kind: "list" } })
})

const noopHandlers: TextSnippetsSectionHandlers = {
  onCreate: async () => {},
  onUpdate: async () => {},
  onDelete: async () => {},
}

function snippet(over: Partial<TextSnippet>): TextSnippet {
  return {
    id: "pgm-id",
    shortcut: "pgm",
    expansion: "pull request green then merge",
    createdAt: 0,
    updatedAt: 0,
    ...over,
  }
}

function mount(props: Parameters<typeof TextSnippetsSection>[0]) {
  return mountElement(<TextSnippetsSection {...props} />)
}

function clickText(container: HTMLElement, text: string) {
  return clickOn(buttonNamed(container, text))
}

function shortcutInput(container: HTMLElement) {
  return container.querySelector<HTMLInputElement>('input[placeholder="pgm"]')!
}

describe("TextSnippetsSection — list", () => {
  test("renders shortcut and expansion", async () => {
    const { container } = await mount({
      snippets: [snippet({})],
      handlers: noopHandlers,
    })
    expect(container.textContent).toContain("pgm")
    expect(container.textContent).toContain("pull request green then merge")
  })

  test("delete invokes onDelete with the snippet id when confirmed", async () => {
    const dom = makeFakeDomPort()
    dom.confirmResult = true
    const deleted: string[] = []
    const { container } = await mount({
      snippets: [snippet({})],
      handlers: { ...noopHandlers, onDelete: async (id) => { deleted.push(id) } },
      dom,
    })
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Delete pgm"]')
    expect(button).not.toBeNull()
    await clickOn(button!)
    expect(deleted).toEqual(["pgm-id"])
  })

  test("declining the confirmation keeps the snippet", async () => {
    const dom = makeFakeDomPort()
    dom.confirmResult = false
    const deleted: string[] = []
    const { container } = await mount({
      snippets: [snippet({})],
      handlers: { ...noopHandlers, onDelete: async (id) => { deleted.push(id) } },
      dom,
    })
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Delete pgm"]')
    expect(button).not.toBeNull()
    await clickOn(button!)
    expect(deleted).toEqual([])
  })
})

describe("TextSnippetsSection — editor", () => {
  test("create form submits shortcut + expansion", async () => {
    const created: Array<{ shortcut: string; expansion: string }> = []
    const { container } = await mount({
      snippets: [],
      handlers: { ...noopHandlers, onCreate: async (input) => { created.push(input) } },
    })

    await clickText(container, "Add snippet")

    const shortcutInput = container.querySelector<HTMLInputElement>('input[placeholder="pgm"]')
    const expansionInput = container.querySelector<HTMLTextAreaElement>("textarea")
    expect(shortcutInput).not.toBeNull()
    expect(expansionInput).not.toBeNull()

    await typeInto(shortcutInput!, "pgm")
    await typeInto(expansionInput!, "pull request green then merge")

    const submit = buttonNamed(container, "Add snippet")
    expect(submit).not.toBeNull()
    expect(submit.disabled).toBe(false)
    await clickOn(submit)

    expect(created).toEqual([{ shortcut: "pgm", expansion: "pull request green then merge" }])
  })

  test("cancel returns to the list and clears the draft for the next create", async () => {
    const { container } = await mount({ snippets: [], handlers: noopHandlers })

    await clickText(container, "Add snippet")
    await typeInto(shortcutInput(container), "abandoned")
    expect(shortcutInput(container).value).toBe("abandoned")

    await clickText(container, "Cancel")
    expect(container.textContent).toContain("No snippets yet")

    await clickText(container, "Add snippet")
    expect(shortcutInput(container).value).toBe("")
  })

  test("edit preloads the snippet and submits an update patch", async () => {
    const updates: Array<{ id: string; patch: unknown }> = []
    const { container } = await mount({
      snippets: [snippet({})],
      handlers: { ...noopHandlers, onUpdate: async (id, patch) => { updates.push({ id, patch }) } },
    })

    await clickOn(container.querySelector<HTMLButtonElement>('[aria-label="Edit pgm"]')!)
    expect(container.textContent).toContain("Edit snippet")
    expect(shortcutInput(container).value).toBe("pgm")

    const expansion = container.querySelector<HTMLTextAreaElement>("textarea")!
    await typeInto(expansion, "ship it")
    await clickText(container, "Save changes")

    expect(updates).toEqual([{ id: "pgm-id", patch: { shortcut: "pgm", expansion: "ship it" } }])
  })

  test("a failing save surfaces the error and keeps the editor open", async () => {
    const { container } = await mount({
      snippets: [],
      handlers: { ...noopHandlers, onCreate: async () => { throw new Error("disk full") } },
    })

    await clickText(container, "Add snippet")
    const expansion = container.querySelector<HTMLTextAreaElement>("textarea")!
    await typeInto(shortcutInput(container), "pgm")
    await typeInto(expansion, "pull request green then merge")

    await clickText(container, "Add snippet")

    expect(container.textContent).toContain("disk full")
    expect(container.textContent).toContain("Add snippet")
  })
})
