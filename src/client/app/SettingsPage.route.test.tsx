import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { MemoryRouter, Outlet, Route, Routes, useLocation, useParams } from "react-router-dom"
import { SettingsPage } from "#client/app/SettingsPage.tsx"
import { ThemeProvider } from "#client/hooks/useTheme.tsx"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { usePreferencesStore } from "#client/stores/preferences.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import type { AppSettingsPatch } from "#shared/types.ts"
import { defaultAppSettingsSnapshot } from "#server/app-settings.ts"


function fakeState(overrides: Partial<KannaState> = {}): KannaState {
  return {
    socket: {
      command: async () => undefined,
      subscribe: () => () => undefined,
    },
    connectionStatus: "connected",
    localProjectsReady: true,
    localProjects: null,
    updateSnapshot: null,
    keybindings: null,
    appSettings: null,
    pushConfig: null,
    editorLabel: "VS Code",
    handleOpenExternalPath: async () => undefined,
    handleWriteAppSettings: async () => undefined,
    handleSignOut: async () => undefined,
    ...overrides,
  } as unknown as KannaState
}

function mount(state: KannaState) {
  return mountElement(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/settings/general"]}>
        <Routes>
          <Route path="/" element={<Outlet context={state} />}>
            <Route path="settings/:sectionId" element={<SettingsPage sectionId="general" />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  )
}

function AddressedSettings() {
  const { sectionId } = useParams()
  const location = useLocation()
  return (
    <>
      <output data-address>{location.pathname}</output>
      <SettingsPage sectionId={sectionId} />
    </>
  )
}

function mountAt(address: string) {
  return mountElement(
    <ThemeProvider>
      <MemoryRouter initialEntries={[address]}>
        <Routes>
          <Route path="/" element={<Outlet context={fakeState()} />}>
            <Route path="settings/:sectionId" element={<AddressedSettings />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  )
}

function addressOf(container: HTMLElement): string {
  return container.querySelector("[data-address]")?.textContent ?? ""
}

function loadSettings(pluginsEnabled: boolean) {
  const snapshot = defaultAppSettingsSnapshot()
  useAppSettingsStore.getState().setFromServer({ ...snapshot, plugins: { ...snapshot.plugins, enabled: pluginsEnabled } })
}

function findTrigger(container: HTMLElement, textFragment: string): HTMLElement {
  const found = [...container.querySelectorAll<HTMLElement>('[role="combobox"]')].find((node) =>
    (node.textContent ?? "").includes(textFragment),
  )
  if (!found) throw new Error(`no combobox containing "${textFragment}" in: ${container.textContent ?? ""}`)
  return found
}

function findOption(text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((node) => node.textContent === text)
  if (!found) throw new Error(`no "${text}" option rendered`)
  return found
}

beforeEach(() => {
  usePreferencesStore.setState({ typographyOverride: undefined, typographyServerDefaultCache: undefined })
  useAppSettingsStore.setState({ settings: null, hydrationStatus: "idle" })
})

afterEach(() => {
  usePreferencesStore.setState({ typographyOverride: undefined, typographyServerDefaultCache: undefined })
  useAppSettingsStore.setState({ settings: null, hydrationStatus: "idle" })
})

describe("SettingsPage typography row (real router)", () => {
  test("selecting a new scale writes it through handleWriteAppSettings as the typography group", async () => {
    const writes: unknown[] = []
    const harness = await mount(
      fakeState({
        handleWriteAppSettings: async (patch: AppSettingsPatch) => {
          writes.push(patch)
        },
      }),
    )

    expect(harness.container.textContent).toContain("Typography Scale")
    await clickOn(findTrigger(harness.container, "Default"))
    await clickOn(findOption("Large"))

    expect(writes).toEqual([{ typography: { scale: "lg" } }])
  })

  test("indicates a device override and offers a reset to the account default", async () => {
    usePreferencesStore.setState({ typographyOverride: "xxl" })
    const harness = await mount(fakeState())

    expect(harness.container.textContent).toContain("This device uses its own text size")
    findTrigger(harness.container, "XX-Large")
    await clickOn(buttonNamed(harness.container, "Use account default"))

    expect(usePreferencesStore.getState().typographyOverride).toBeUndefined()
  })
})

describe("SettingsPage section address", () => {
  test("the address of a section this workspace does not offer opens General instead of an empty page", async () => {
    loadSettings(false)
    const harness = await mountAt("/settings/kanna-plugins")

    expect(addressOf(harness.container)).toBe("/settings/general")
    expect(harness.container.querySelector("h1")?.textContent).toBe("General")
  })

  test("the address of an offered section stays put, also before the settings have loaded", async () => {
    const loading = await mountAt("/settings/kanna-plugins")
    expect(addressOf(loading.container)).toBe("/settings/kanna-plugins")
    loading.unmount()

    loadSettings(true)
    const harness = await mountAt("/settings/kanna-plugins")

    expect(addressOf(harness.container)).toBe("/settings/kanna-plugins")
    expect(harness.container.querySelector("h1")?.textContent).toBe("Kanna plugins")
  })
})
