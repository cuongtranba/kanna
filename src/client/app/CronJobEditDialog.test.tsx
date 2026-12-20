
import { afterEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import type { CronJobPatch, CronJobSnapshot } from "#shared/cron/types.ts"
import { CronJobEditDialog } from "#client/app/CronJobEditDialog.tsx"
import { useCodexModelsStore } from "#client/stores/codexModelsStore.ts"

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

interface Harness {
  saved: CronJobPatch[]
  unmount: () => Promise<void>
}

const mounted: Root[] = []
const containers: HTMLElement[] = []

async function mount(snapshot = job()): Promise<Harness> {
  const saved: CronJobPatch[] = []
  const container = document.createElement("div")
  document.body.appendChild(container)
  containers.push(container)
  const root = createRoot(container)
  mounted.push(root)
  await act(async () => {
    root.render(
      <CronJobEditDialog
        job={snapshot}
        open
        onOpenChange={() => {}}
        onSave={async (patch) => {
          saved.push(patch)
        }}
      />,
    )
  })
  return {
    saved,
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    },
  }
}

afterEach(async () => {
  await act(async () => {
    for (const root of mounted.splice(0)) root.unmount()
  })
  for (const container of containers.splice(0)) container.remove()
})

function field(id: string): HTMLInputElement | HTMLTextAreaElement {
  const node = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)
  if (!node) throw new Error(`no #${id}`)
  return node
}

function namedButton(label: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find((node) => node.textContent === label)
  if (!found) throw new Error(`no "${label}" button`)
  return found
}

async function typeInto(id: string, value: string): Promise<void> {
  const node = field(id)
  const prototype = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(node, value)
    node.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

async function click(button: HTMLButtonElement): Promise<void> {
  await act(async () => {
    button.click()
  })
}

describe("CronJobEditDialog", () => {
  test("prefills every editable field from the job", async () => {
    const harness = await mount()
    try {
      expect(field("cron-edit-instruction").value).toBe("check ci")
      expect(field("cron-edit-schedule").value).toBe("every 5m")
      const inline = namedButton("inline")
      expect(inline.getAttribute("aria-pressed")).toBe("true")
    } finally {
      await harness.unmount()
    }
  })

  test("Save is disabled until something actually changes", async () => {
    const harness = await mount()
    try {
      expect(namedButton("Save").disabled).toBe(true)
      await typeInto("cron-edit-instruction", "check ci twice")
      expect(namedButton("Save").disabled).toBe(false)
    } finally {
      await harness.unmount()
    }
  })

  test("the patch carries only the fields that changed", async () => {
    const harness = await mount()
    try {
      await typeInto("cron-edit-instruction", "check ci twice")
      await click(namedButton("Save"))
      expect(harness.saved).toEqual([{ instruction: "check ci twice" }])
    } finally {
      await harness.unmount()
    }
  })

  test("setting a time budget sends it, and clearing the field removes it", async () => {
    const harness = await mount()
    try {
      await typeInto("cron-edit-time-budget", "45")
      await click(namedButton("Save"))
    } finally {
      await harness.unmount()
    }
    expect(harness.saved).toEqual([{ timeBudgetMinutes: 45 }])

    const budgeted = await mount(job({ timeBudgetMinutes: 45 }))
    try {
      await typeInto("cron-edit-time-budget", "")
      await click(namedButton("Save"))
      expect(budgeted.saved).toEqual([{ timeBudgetMinutes: null }])
    } finally {
      await budgeted.unmount()
    }
  })

  test("choosing a model sends it with the job's provider", async () => {
    const harness = await mount(job({ provider: "claude", model: "claude-opus-4-7" }))
    try {
      await click(namedButton("Opus 4.7"))
      await click(namedButton("Sonnet 5"))
      await click(namedButton("Save"))
      expect(harness.saved).toEqual([
        {
          provider: "claude",
          model: "claude-sonnet-5",
          modelOptions: { claude: { reasoningEffort: "high", contextWindow: "200k" } },
        },
      ])
    } finally {
      await harness.unmount()
    }
  })

  test("a Codex job with no model shows the default Codex reports, and leaves it unsent", async () => {
    useCodexModelsStore.getState().setCatalog({
      models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }, { id: "gpt-5.5", label: "GPT-5.5" }],
      defaultModel: "gpt-6.3-astra",
    })
    const harness = await mount(job({ provider: "codex" }))
    try {
      expect(namedButton("GPT-6.3 Astra")).toBeDefined()
      expect(namedButton("Save").disabled).toBe(true)
    } finally {
      await harness.unmount()
      useCodexModelsStore.setState(useCodexModelsStore.getInitialState())
    }
  })

  test("a schedule change always travels with its scheduleText", async () => {
    const harness = await mount()
    try {
      await typeInto("cron-edit-schedule", "every 10m")
      await click(namedButton("Save"))
      expect(harness.saved).toHaveLength(1)
      const patch = harness.saved[0]!
      expect(patch.scheduleText).toBe("every 10m")
      expect(patch.schedule).toEqual({ type: "interval", ms: 600_000 })
      expect(patch.instruction).toBeUndefined()
      expect(patch.mode).toBeUndefined()
    } finally {
      await harness.unmount()
    }
  })

  test("all three fields can change in one patch — one round trip, one cron_armed", async () => {
    const harness = await mount()
    try {
      await typeInto("cron-edit-instruction", "deploy")
      await typeInto("cron-edit-schedule", "0 9 * * 1")
      await click(namedButton("spawn"))
      await click(namedButton("Save"))
      expect(harness.saved).toHaveLength(1)
      const patch = harness.saved[0]!
      expect(patch.instruction).toBe("deploy")
      expect(patch.mode).toBe("spawn")
      expect(patch.scheduleText).toBe("0 9 * * 1")
    } finally {
      await harness.unmount()
    }
  })

  test("an invalid schedule blocks Save and shows the parser's own message", async () => {
    const harness = await mount()
    try {
      await typeInto("cron-edit-schedule", "* * *")
      expect(namedButton("Save").disabled).toBe(true)
      expect(document.body.textContent ?? "").toContain("3 fields")
    } finally {
      await harness.unmount()
    }
  })

  test("an empty instruction blocks Save — the server would refuse it too", async () => {
    const harness = await mount()
    try {
      await typeInto("cron-edit-instruction", "   ")
      expect(namedButton("Save").disabled).toBe(true)
    } finally {
      await harness.unmount()
    }
  })

  test("a correctable schedule offers the parser's fix, and applying it re-validates", async () => {
    const harness = await mount()
    try {
      await typeInto("cron-edit-schedule", "every 5min")
      const fix = namedButton("Use every 5m")
      await click(fix)
      expect(field("cron-edit-schedule").value).toBe("every 5m")
      expect(namedButton("Save").disabled).toBe(true)
    } finally {
      await harness.unmount()
    }
  })

  test("a valid schedule is echoed back humanized, so the user sees what they armed", async () => {
    const harness = await mount()
    try {
      await typeInto("cron-edit-schedule", "@daily")
      expect(document.body.textContent ?? "").toContain("daily at 00:00")
    } finally {
      await harness.unmount()
    }
  })

  test("the dialog says changes apply from the next run", async () => {
    const harness = await mount()
    try {
      expect(document.body.textContent ?? "").toContain("changes apply from the next run")
    } finally {
      await harness.unmount()
    }
  })
})
