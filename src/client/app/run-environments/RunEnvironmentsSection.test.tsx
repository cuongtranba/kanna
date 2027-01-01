import { afterEach, expect, test } from "vite-plus/test"
import { act } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import { makeFakeDomPort, makeFakeTimerPort } from "#client/adapters/testing/makeFakePorts.ts"
import { buttonNamed, clickOn, mountView, typeInto, type MountedView } from "#client/lib/testing/mountView.tsx"
import { AppDialogProvider } from "#client/components/ui/app-dialog.tsx"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useRunEnvironmentsSectionStore } from "#client/stores/runEnvironmentsSectionStore.ts"
import { useRunsStore } from "#client/stores/runsStore.ts"
import { KannaSocket } from "#client/app/socket.ts"
import { RunEnvironmentsSection } from "#client/app/run-environments/RunEnvironmentsSection.tsx"
import { defaultAppSettingsSnapshot } from "#server/app-settings.ts"
import type { WaitingRunRow } from "#shared/run-environments/runs-snapshot.ts"
import { defaultRunEnvironment, LOCAL_ENVIRONMENT_ID, type RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { AppSettingsPatch } from "#shared/types.ts"

let view: MountedView | null = null
let socket: KannaSocket | null = null

afterEach(() => {
  view?.unmount()
  view = null
  socket?.dispose()
  socket = null
  useAppSettingsStore.setState(useAppSettingsStore.getInitialState())
  useRunsStore.setState(useRunsStore.getInitialState())
  useRunEnvironmentsSectionStore.setState(useRunEnvironmentsSectionStore.getInitialState())
})

const LOCAL: RunEnvironmentPublic = defaultRunEnvironment("local")
const CLOUD: RunEnvironmentPublic = defaultRunEnvironment("cloud")

async function open(environments: RunEnvironmentPublic[], openId: string | null = null) {
  const written: AppSettingsPatch[] = []
  useAppSettingsStore.getState().setFromServer({ ...defaultAppSettingsSnapshot(), runEnvironments: environments })
  if (openId) useRunEnvironmentsSectionStore.getState().openEnvironment(openId)
  socket = new KannaSocket("ws://localhost/ws", { dom: makeFakeDomPort(), timer: makeFakeTimerPort() })
  view = await mountView(
    <AppDialogProvider>
      <RunEnvironmentsSection
        state={{
          handleWriteAppSettings: async (patch) => { written.push(patch) },
          socket,
        }}
      />
    </AppDialogProvider>,
  )
  const { container } = view
  const field = (label: string): HTMLInputElement => {
    const found = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
    if (!found) throw new Error(`no field ${label}`)
    return found
  }
  const enter = async (label: string, value: string) => {
    await typeInto(field(label), value)
    await act(async () => { field(label).dispatchEvent(new FocusEvent("focusout", { bubbles: true })) })
  }
  return { container, written, field, enter }
}

const loopRun: WaitingRunRow = {
  runId: "loop",
  chatId: "loop",
  title: "Refactor inbox filters",
  provider: "claude",
  origin: "loop",
  environmentId: LOCAL_ENVIRONMENT_ID,
  resuming: false,
  reason: { kind: "slots_full", sharedSlots: 2 },
  startsAt: null,
}

const waitingRow = (container: HTMLElement, title: string) =>
  [...container.querySelectorAll("li")].find((row) => row.textContent?.includes(title))

test("a waiting run says why it waits, and only a run the cloud can take offers to move there", async () => {
  useRunsStore.getState().setRuns({
    running: [],
    waiting: [
      loopRun,
      { ...loopRun, runId: "codex", chatId: "codex", title: "Bump toolchain", provider: "codex", reason: { kind: "provider_limit", harness: "codex", limit: 1 } },
      { ...loopRun, runId: "answer", chatId: "answer", title: "Migrate schema", origin: "user", reason: { kind: "needs_answer" } },
    ],
  })
  const { container } = await open([LOCAL, CLOUD])
  const loop = waitingRow(container, "Refactor inbox filters")
  expect(loop?.textContent).toContain("Loop run. Both shared slots on This machine are in use.")
  expect(loop?.textContent).toContain("Run in Claude cloud")
  const codex = waitingRow(container, "Bump toolchain")
  expect(codex?.textContent).toContain("Codex is at its limit of 1 on This machine.")
  expect(codex?.textContent).not.toContain("Run in Claude cloud")
  expect(waitingRow(container, "Migrate schema")?.textContent).toContain("Review")
})

test("run slots accept any whole number from 1, with no upper limit", async () => {
  const { written, enter } = await open([LOCAL], LOCAL_ENVIRONMENT_ID)
  await enter("Run slots", "250")
  expect(written).toEqual([{ runEnvironments: { update: { id: LOCAL_ENVIRONMENT_ID, patch: { slots: 250 } } } }])
})

test("keeping as many slots as there are is refused next to the field and nothing is saved", async () => {
  const { container, written, enter } = await open([LOCAL], LOCAL_ENVIRONMENT_ID)
  await enter("Slots kept for your sessions", "3")
  expect(container.querySelector('[role="alert"]')?.textContent).toBe("Enter a number from 0 to 2.")
  expect(written).toEqual([])
})

test("saving another variable keeps a stored secret without ever showing it", async () => {
  const secret = { id: "v1", name: "API_TOKEN", value: null, secret: true, scope: "codex" as const }
  const { container, written, field } = await open([{ ...LOCAL, variables: [secret] }], LOCAL_ENVIRONMENT_ID)
  expect(field("Variable value").type).toBe("password")
  await clickOn(buttonNamed(container, "Add variable"))
  const last = (label: string) => [...container.querySelectorAll(`input[aria-label="${label}"]`)].at(-1) ?? container
  await typeInto(last("Variable name"), "REGION")
  await typeInto(last("Variable value"), "eu")
  await clickOn(buttonNamed(container, "Save variables"))
  expect(written).toEqual([{ runEnvironments: { update: { id: LOCAL_ENVIRONMENT_ID, patch: { variables: [
    { id: "v1", name: "API_TOKEN", value: null, scope: "codex" },
    { name: "REGION", value: "eu", scope: "all" },
  ] } } } }])
})

test("an environment that is on and not the default can be made the default or turned off", async () => {
  const { container, written } = await open([LOCAL, CLOUD], CLOUD.id)
  await clickOn(buttonNamed(container, "Make default"))
  await clickOn(buttonNamed(container.querySelector('[aria-label="Use Claude cloud"]') ?? container, "Off"))
  expect(written).toEqual([
    { runEnvironments: { update: { id: CLOUD.id, patch: { isDefault: true } } } },
    { runEnvironments: { update: { id: CLOUD.id, patch: { enabled: false } } } },
  ])
})

test("the default environment cannot be turned off, and one that is off cannot be made the default", async () => {
  const off = { ...CLOUD, enabled: false }
  const { container } = await open([LOCAL, off])
  expect(container.querySelector('[aria-label="Claude cloud"]')?.textContent).toContain("Off")
  expect(container.querySelector('[aria-label="This machine"]')?.textContent).toContain("Default")
  await act(async () => { useRunEnvironmentsSectionStore.getState().openEnvironment(off.id) })
  expect(buttonNamed(container, "Make default").disabled).toBe(true)
  await act(async () => { useRunEnvironmentsSectionStore.getState().openEnvironment(LOCAL_ENVIRONMENT_ID) })
  expect(buttonNamed(container.querySelector('[aria-label="Use This machine"]') ?? container, "Off").disabled).toBe(true)
})
