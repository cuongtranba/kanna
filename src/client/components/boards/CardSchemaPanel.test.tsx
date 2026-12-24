import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { buttonNamed, clickOn, mountElement, typeInto } from "#client/lib/testing/mountView.tsx"
import { CardSchemaPanel, type CardSchemaPanelSocket } from "#client/components/boards/CardSchemaPanel.tsx"
import type { FieldDef } from "#shared/boards/types.ts"
import type { ClientCommand } from "#shared/protocol.ts"

const FIELDS: readonly FieldDef[] = [
  { id: "description", label: "Description", kind: "longtext", options: null, required: false },
  {
    id: "priority",
    label: "Priority",
    kind: "select",
    required: false,
    options: [{ id: "high", label: "High", colorToken: "warning" }],
  },
]

async function mount(fields: readonly FieldDef[] = FIELDS, fail?: string) {
  const commands: ClientCommand[] = []
  let closes = 0
  const socket: CardSchemaPanelSocket = {
    command: <TResult,>(command: ClientCommand) => {
      commands.push(command)
      return fail ? Promise.reject(new Error(fail)) : (Promise.resolve(undefined) as Promise<TResult>)
    },
  }

  const { container } = await mountElement(
    <CardSchemaPanel
      boardId="board-1"
      fields={fields}
      socket={socket}
      onClose={() => {
        closes += 1
      }}
    />,
  )
  return { container, commands, closed: () => closes }
}

function byLabel(container: HTMLElement, label: string): HTMLElement {
  const found = container.querySelector(`[aria-label="${label}"]`)
  if (!(found instanceof HTMLElement)) throw new Error(`no element labelled ${label}`)
  return found
}

async function type(input: HTMLElement, value: string) {
  if (!(input instanceof HTMLInputElement)) throw new Error("not an input")
  await typeInto(input, value)
}

function savedFields(commands: ClientCommand[]): FieldDef[] | null {
  const update = commands.find((command) => (command as { type?: string }).type === "board.update")
  return (update as { cardFields?: FieldDef[] } | undefined)?.cardFields ?? null
}

describe("CardSchemaPanel", () => {
  test("lists the board's fields with the id and kind each one is", async () => {
    const harness = await mount()
    const text = harness.container.textContent ?? ""
    expect(text).toContain("description")
    expect(text).toContain("Long text")
    expect(text).toContain("Single choice")
  })

  test("says a title-only board has no fields rather than showing an empty list", async () => {
    const harness = await mount([])
    expect(harness.container.textContent).toContain("title-only")
  })

  test("adds a field and saves the whole schema, not a delta", async () => {
    const harness = await mount()
    await type(byLabel(harness.container, "New field name"), "Story points")

    const kind = byLabel(harness.container, "New field kind")
    if (!(kind instanceof HTMLSelectElement)) throw new Error("not a select")
    await act(async () => {
      kind.value = "number"
      kind.dispatchEvent(new Event("change", { bubbles: true }))
    })

    await clickOn(buttonNamed(harness.container, "Add field"))
    await clickOn(buttonNamed(harness.container, "Save"))

    expect(savedFields(harness.commands)).toEqual([
      ...FIELDS,
      { id: "storyPoints", label: "Story points", kind: "number", options: null, required: false },
    ] as FieldDef[])
    expect(harness.closed()).toBe(1)
  })

  test("renaming a field changes its label and keeps its id", async () => {
    const harness = await mount()
    await type(byLabel(harness.container, "Name of the description field"), "Summary")
    await clickOn(buttonNamed(harness.container, "Save"))

    expect(savedFields(harness.commands)?.[0]).toEqual({
      id: "description",
      label: "Summary",
      kind: "longtext",
      options: null,
      required: false,
    })
  })

  test("required is a toggle, and saving carries it", async () => {
    const harness = await mount()
    await clickOn(byLabel(harness.container, "Description is required"))
    await clickOn(buttonNamed(harness.container, "Save"))
    expect(savedFields(harness.commands)?.[0]?.required).toBe(true)
  })

  test("reordering changes the order the drawer renders", async () => {
    const harness = await mount()
    await clickOn(byLabel(harness.container, "Move Priority up"))
    await clickOn(buttonNamed(harness.container, "Save"))
    expect(savedFields(harness.commands)?.map((field) => field.id)).toEqual(["priority", "description"])
  })

  test("removing warns about a field the rest of Kanna reads, and still allows it", async () => {
    const harness = await mount()
    await clickOn(byLabel(harness.container, "Remove Description"))

    const warning = harness.container.textContent ?? ""
    expect(warning).toContain("GitHub sync")
    expect(warning).toContain("Start work")

    await clickOn(buttonNamed(harness.container, "Remove"))
    await clickOn(buttonNamed(harness.container, "Save"))
    expect(savedFields(harness.commands)?.map((field) => field.id)).toEqual(["priority"])
  })

  test("removal can be backed out of", async () => {
    const harness = await mount()
    await clickOn(byLabel(harness.container, "Remove Priority"))
    await clickOn(buttonNamed(harness.container, "Keep"))
    await clickOn(buttonNamed(harness.container, "Save"))
    expect(savedFields(harness.commands)?.map((field) => field.id)).toEqual(["description", "priority"])
  })

  test("a field the rest of Kanna reads is named while it is absent, not only while it is removed", async () => {
    const harness = await mount([])
    expect(harness.container.textContent).toContain("description")
  })

  test("manages a choice field's options, colour included", async () => {
    const harness = await mount()
    await type(byLabel(harness.container, "New option for Priority"), "Low")
    await clickOn(buttonNamed(harness.container, "Add option"))
    await clickOn(byLabel(harness.container, "Colour low success"))
    await clickOn(buttonNamed(harness.container, "Save"))

    expect(savedFields(harness.commands)?.[1]?.options).toEqual([
      { id: "high", label: "High", colorToken: "warning" },
      { id: "low", label: "Low", colorToken: "success" },
    ])
  })

  test("an option id survives a rename, the same way a field id does", async () => {
    const harness = await mount()
    await type(byLabel(harness.container, "Name of the high option"), "Critical")
    await clickOn(buttonNamed(harness.container, "Save"))
    expect(savedFields(harness.commands)?.[1]?.options?.[0]).toEqual({
      id: "high",
      label: "Critical",
      colorToken: "warning",
    })
  })

  test("removing an option leaves the rest alone", async () => {
    const harness = await mount()
    await clickOn(byLabel(harness.container, "Remove option High"))
    await clickOn(buttonNamed(harness.container, "Save"))
    expect(savedFields(harness.commands)?.[1]?.options).toEqual([])
  })

  test("only a choice field offers options", async () => {
    const harness = await mount()
    expect(harness.container.querySelector('[aria-label="New option for Description"]')).toBeNull()
  })

  test("closing discards the draft rather than saving it", async () => {
    const harness = await mount()
    await type(byLabel(harness.container, "Name of the description field"), "Summary")
    await clickOn(byLabel(harness.container, "Close card fields"))
    expect(harness.commands).toEqual([])
    expect(harness.closed()).toBe(1)
  })

  test("a refusal is shown on the panel and the draft is kept", async () => {
    const harness = await mount(FIELDS, "Those card fields are not usable.")
    await clickOn(buttonNamed(harness.container, "Save"))
    expect(harness.container.textContent).toContain("not usable")
    expect(harness.closed()).toBe(0)
  })
})
