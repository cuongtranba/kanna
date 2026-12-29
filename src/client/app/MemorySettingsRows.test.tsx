import { afterEach, expect, test } from "vite-plus/test"
import { act } from "react"
import { mountElement, typeInto, type MountedView } from "#client/lib/testing/mountView.tsx"
import { defaultAppSettingsSnapshot } from "#server/app-settings.ts"
import type { AppSettingsPatch } from "#shared/types.ts"
import { MEMORY_DREAM_MIN_HOURS_BOUND, MEMORY_SETTINGS_DEFAULTS, type MemorySettings } from "#shared/settings/memory.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useMemorySectionStore } from "#client/stores/memorySectionStore.ts"
import { MemorySettingsRows } from "#client/app/MemorySettingsRows.tsx"

const SECTION_INITIAL = useMemorySectionStore.getInitialState()
const APP_SETTINGS_INITIAL = useAppSettingsStore.getInitialState()

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useMemorySectionStore.setState(SECTION_INITIAL)
  useAppSettingsStore.setState(APP_SETTINGS_INITIAL)
})

async function mountRows(memory: Partial<MemorySettings> = {}) {
  useAppSettingsStore.getState().setFromServer({
    ...defaultAppSettingsSnapshot(),
    memory: { ...MEMORY_SETTINGS_DEFAULTS, ...memory },
  })
  const writes: AppSettingsPatch[] = []
  view = await mountElement(
    <MemorySettingsRows state={{ handleWriteAppSettings: async (patch) => { writes.push(patch) } }} />,
  )
  return { container: view.container, writes }
}

function field(container: HTMLElement, label: string): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
  if (!input) throw new Error(`no field named ${label}`)
  return input
}

async function commit(input: HTMLInputElement, value: string) {
  await typeInto(input, value)
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
  })
}

test("a relative notes folder is not written and the row says an absolute path is needed", async () => {
  const { container, writes } = await mountRows()

  await commit(field(container, "Notes folder"), "notes/here")

  expect(writes).toEqual([])
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("absolute path")
  expect(field(container, "Notes folder").value).toBe("notes/here")
})

test("an absolute notes folder is written without the spaces typed around it", async () => {
  const { container, writes } = await mountRows()

  await commit(field(container, "Notes folder"), "  /Users/me/kanna-notes ")

  expect(writes).toEqual([{ memory: { directory: "/Users/me/kanna-notes" } }])
  expect(container.querySelector('[role="alert"]')).toBeNull()
})

test("hours past the bound are not written, the field goes back to the stored value and the range is shown", async () => {
  const { container, writes } = await mountRows({ enabled: true, dreamMinHours: 48 })

  await commit(field(container, "Hours between consolidations"), String(MEMORY_DREAM_MIN_HOURS_BOUND.max + 1))

  expect(writes).toEqual([])
  expect(field(container, "Hours between consolidations").value).toBe("48")
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(String(MEMORY_DREAM_MIN_HOURS_BOUND.max))
})

test("hours inside the bound are written to the memory section", async () => {
  const { container, writes } = await mountRows({ enabled: true })

  await commit(field(container, "Hours between consolidations"), "12")

  expect(writes).toEqual([{ memory: { dreamMinHours: 12 } }])
})
