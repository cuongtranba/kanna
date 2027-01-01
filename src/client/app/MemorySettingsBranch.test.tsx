import { afterEach, expect, test } from "vite-plus/test"
import { act } from "react"
import { buttonNamed, clickOn, mountView, type MountedView } from "#client/lib/testing/mountView.tsx"
import { waitFor } from "#client/lib/testing/waitFor.ts"
import { makeFakeCommandPort, makeFakeDomPort } from "#client/adapters/testing/makeFakePorts.ts"
import type { MemoryRecord } from "#shared/memory/document.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { EMPTY_SIDEBAR_DATA } from "#client/stores/kannaStateStore.ts"
import { useMemorySectionStore } from "#client/stores/memorySectionStore.ts"
import { MemorySettingsBranch } from "#client/app/MemorySettingsBranch.tsx"

const SECTION_INITIAL = useMemorySectionStore.getInitialState()
const APP_SETTINGS_INITIAL = useAppSettingsStore.getInitialState()

const NOTE: MemoryRecord = {
  name: "testing-policy",
  description: "Run only the suites a change can break",
  type: "feedback",
  content: "The host is shared, so a full run is slow.",
  updatedAt: 1_700_000_000_000,
}

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useMemorySectionStore.setState(SECTION_INITIAL)
  useAppSettingsStore.setState(APP_SETTINGS_INITIAL)
})

test("an opened note takes the place of the memory settings rows until it is closed", async () => {
  const socket = makeFakeCommandPort((command) => (command.type === "memory.list" ? { notes: [NOTE] } : undefined))
  view = await mountView(
    <MemorySettingsBranch
      state={{ socket, sidebarData: EMPTY_SIDEBAR_DATA, localProjects: null, handleWriteAppSettings: async () => {} }}
      dom={makeFakeDomPort()}
    />,
  )
  const { container } = view
  await act(async () => {
    await waitFor(() => container.textContent?.includes("testing-policy") === true, 2000, "the note in the list")
  })
  expect(container.textContent).toContain("Notes folder")

  await clickOn(buttonNamed(container, "Open testing-policy"))
  expect(container.textContent).not.toContain("Notes folder")
  expect(container.textContent).toContain("The host is shared, so a full run is slow.")

  await clickOn(buttonNamed(container, "Back to notes"))
  expect(container.textContent).toContain("Notes folder")
})
