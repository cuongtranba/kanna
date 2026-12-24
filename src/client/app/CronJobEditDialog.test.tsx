
import { describe, expect, test } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement, typeInto } from "#client/lib/testing/mountView.tsx"
import type { CronJobPatch, CronJobSnapshot } from "#shared/cron/types.ts"
import { CronJobEditDialog } from "#client/app/CronJobEditDialog.tsx"
import { useLiveModelsStore } from "#client/stores/liveModelsStore.ts"

function job(overrides: Partial<CronJobSnapshot> = {}): CronJobSnapshot {
  return {
    jobId: "cron-abc",
    instruction: "check ci",
    mode: "inline",
    scheduleText: "every 5m",
    schedule: { type: "interval", ms: 300_000 },
    paused: false,
    armedAt: 1_000,
    nextFireAt: 301_000,
    lastRun: null,
    recentRuns: [],
    ...overrides,
  }
}

async function mount(snapshot = job()) {
  const saved: CronJobPatch[] = []
  const view = await mountElement(
    <CronJobEditDialog
      job={snapshot}
      open
      onOpenChange={() => {}}
      onSave={async (patch) => {
        saved.push(patch)
      }}
    />,
  )
  return { saved, unmount: view.unmount }
}

function field(id: string): HTMLInputElement | HTMLTextAreaElement {
  const node = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)
  if (!node) throw new Error(`no #${id}`)
  return node
}

describe("CronJobEditDialog", () => {
  test("prefills every editable field from the job", async () => {
    await mount()
    expect(field("cron-edit-instruction").value).toBe("check ci")
    expect(field("cron-edit-schedule").value).toBe("every 5m")
    const inline = buttonNamed(document.body, "inline")
    expect(inline.getAttribute("aria-pressed")).toBe("true")
  })

  test("Save is disabled until something actually changes", async () => {
    await mount()
    expect(buttonNamed(document.body, "Save").disabled).toBe(true)
    await typeInto(field("cron-edit-instruction"), "check ci twice")
    expect(buttonNamed(document.body, "Save").disabled).toBe(false)
  })

  test("the patch carries only the fields that changed", async () => {
    const harness = await mount()
    await typeInto(field("cron-edit-instruction"), "check ci twice")
    await clickOn(buttonNamed(document.body, "Save"))
    expect(harness.saved).toEqual([{ instruction: "check ci twice" }])
  })

  test("setting a time budget sends it, and clearing the field removes it", async () => {
    const harness = await mount()
    await typeInto(field("cron-edit-time-budget"), "45")
    await clickOn(buttonNamed(document.body, "Save"))
    harness.unmount()
    expect(harness.saved).toEqual([{ timeBudgetMinutes: 45 }])

    const budgeted = await mount(job({ timeBudgetMinutes: 45 }))
    await typeInto(field("cron-edit-time-budget"), "")
    await clickOn(buttonNamed(document.body, "Save"))
    expect(budgeted.saved).toEqual([{ timeBudgetMinutes: null }])
  })

  test("choosing a model sends it with the job's provider", async () => {
    const harness = await mount(job({ provider: "claude", model: "claude-opus-4-7" }))
    await clickOn(buttonNamed(document.body, "Opus 4.7"))
    await clickOn(buttonNamed(document.body, "Sonnet 5"))
    await clickOn(buttonNamed(document.body, "Save"))
    expect(harness.saved).toEqual([
      {
        provider: "claude",
        model: "claude-sonnet-5",
        modelOptions: { claude: { reasoningEffort: "high", contextWindow: "200k" } },
      },
    ])
  })

  test("a Codex job with no model shows the default Codex reports, and leaves it unsent", async () => {
    useLiveModelsStore.getState().setCatalog("codex", {
      models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }, { id: "gpt-5.5", label: "GPT-5.5" }],
      defaultModel: "gpt-6.3-astra",
    })
    const harness = await mount(job({ provider: "codex" }))
    try {
      expect(buttonNamed(document.body, "GPT-6.3 Astra")).toBeDefined()
      expect(buttonNamed(document.body, "Save").disabled).toBe(true)
    } finally {
      harness.unmount()
      useLiveModelsStore.setState(useLiveModelsStore.getInitialState())
    }
  })

  test("a schedule change always travels with its scheduleText", async () => {
    const harness = await mount()
    await typeInto(field("cron-edit-schedule"), "every 10m")
    await clickOn(buttonNamed(document.body, "Save"))
    expect(harness.saved).toHaveLength(1)
    const patch = harness.saved[0]!
    expect(patch.scheduleText).toBe("every 10m")
    expect(patch.schedule).toEqual({ type: "interval", ms: 600_000 })
    expect(patch.instruction).toBeUndefined()
    expect(patch.mode).toBeUndefined()
  })

  test("all three fields can change in one patch — one round trip, one cron_armed", async () => {
    const harness = await mount()
    await typeInto(field("cron-edit-instruction"), "deploy")
    await typeInto(field("cron-edit-schedule"), "0 9 * * 1")
    await clickOn(buttonNamed(document.body, "spawn"))
    await clickOn(buttonNamed(document.body, "Save"))
    expect(harness.saved).toHaveLength(1)
    const patch = harness.saved[0]!
    expect(patch.instruction).toBe("deploy")
    expect(patch.mode).toBe("spawn")
    expect(patch.scheduleText).toBe("0 9 * * 1")
  })

  test("an invalid schedule blocks Save and shows the parser's own message", async () => {
    await mount()
    await typeInto(field("cron-edit-schedule"), "* * *")
    expect(buttonNamed(document.body, "Save").disabled).toBe(true)
    expect(document.body.textContent ?? "").toContain("3 fields")
  })

  test("an empty instruction blocks Save — the server would refuse it too", async () => {
    await mount()
    await typeInto(field("cron-edit-instruction"), "   ")
    expect(buttonNamed(document.body, "Save").disabled).toBe(true)
  })

  test("a correctable schedule offers the parser's fix, and applying it re-validates", async () => {
    await mount()
    await typeInto(field("cron-edit-schedule"), "every 5min")
    const fix = buttonNamed(document.body, "Use every 5m")
    await clickOn(fix)
    expect(field("cron-edit-schedule").value).toBe("every 5m")
    expect(buttonNamed(document.body, "Save").disabled).toBe(true)
  })

  test("a valid schedule is echoed back humanized, so the user sees what they armed", async () => {
    await mount()
    await typeInto(field("cron-edit-schedule"), "@daily")
    expect(document.body.textContent ?? "").toContain("daily at 00:00")
  })
})
