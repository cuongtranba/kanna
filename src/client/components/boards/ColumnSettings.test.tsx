import { beforeEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { buttonNamed, clickOn, mountElement, typeInto } from "#client/lib/testing/mountView.tsx"
import { ColumnSettings, type ColumnSettingsValue } from "#client/components/boards/ColumnSettings.tsx"
import { useColumnSettingsStore } from "#client/components/boards/ColumnSettings.store.ts"

const VALUE: ColumnSettingsValue = {
  title: "Doing",
  semantic: "active",
  colorToken: "warning",
  wipLimit: 3,
}

async function mount(value = VALUE, canDelete = true) {
  const saved: Array<{ columnId: string; patch: ColumnSettingsValue }> = []
  const deleted: string[] = []
  const { container } = await mountElement(
    <ColumnSettings
      columnId="col-1"
      value={value}
      canDelete={canDelete}
      onSave={(columnId, patch) => saved.push({ columnId, patch })}
      onDelete={(columnId) => deleted.push(columnId)}
    />,
  )
  await clickOn(buttonNamed(container, `Column settings: ${value.title}`))
  return { saved, deleted }
}

function field(id: string): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>(`#${id}`)
  if (!input) throw new Error(`no #${id}`)
  return input
}

beforeEach(() => {
  useColumnSettingsStore.getState().close()
})

describe("ColumnSettings", () => {
  test("opens seeded from the column", async () => {
    await mount()
    expect(document.querySelector<HTMLInputElement>("#column-title-col-1")?.value).toBe("Doing")
    expect(document.querySelector<HTMLSelectElement>("#column-role-col-1")?.value).toBe("active")
    expect(document.querySelector<HTMLInputElement>("#column-wip-col-1")?.value).toBe("3")
  })

  test("names the role by its behaviour, not the enum", async () => {
    await mount()
    expect(document.body.textContent).toContain("Start work moves a card here.")
  })

  test("renames the column", async () => {
    const harness = await mount()
    await typeInto(field("column-title-col-1"), "In progress")
    await clickOn(buttonNamed(document.body, "Save"))
    expect(harness.saved).toEqual([
      { columnId: "col-1", patch: { ...VALUE, title: "In progress" } },
    ])
  })

  test("an empty name cannot be saved", async () => {
    await mount()
    await typeInto(field("column-title-col-1"), "   ")
    expect(buttonNamed(document.body, "Save").disabled).toBe(true)
  })

  test("a WIP limit that is not a positive whole number means none", async () => {
    await mount()
    await typeInto(field("column-wip-col-1"), "0")
    expect(useColumnSettingsStore.getState().draft.wipLimit).toBeNull()
    await typeInto(field("column-wip-col-1"), "abc")
    expect(useColumnSettingsStore.getState().draft.wipLimit).toBeNull()
    await typeInto(field("column-wip-col-1"), "5")
    expect(useColumnSettingsStore.getState().draft.wipLimit).toBe(5)
  })

  test("the dot can be cleared and set from the closed palette", async () => {
    await mount()
    await clickOn(buttonNamed(document.body, "No dot"))
    expect(useColumnSettingsStore.getState().draft.colorToken).toBeNull()
    await clickOn(buttonNamed(document.body, "success"))
    expect(useColumnSettingsStore.getState().draft.colorToken).toBe("success")
  })

  test("a column holding cards cannot be deleted, and says why", async () => {
    await mount(VALUE, false)
    expect(buttonNamed(document.body, "Delete").disabled).toBe(true)
    expect(document.body.textContent).toContain("Move or archive its cards")
  })

  test("an empty column deletes", async () => {
    const harness = await mount()
    await clickOn(buttonNamed(document.body, "Delete"))
    expect(harness.deleted).toEqual(["col-1"])
  })

  test("closing discards the draft", async () => {
    const harness = await mount()
    await typeInto(field("column-title-col-1"), "Scratch")
    act(() => {
      useColumnSettingsStore.getState().close()
    })
    expect(useColumnSettingsStore.getState().draft.title).toBe("")
    expect(harness.saved).toEqual([])
  })
})
