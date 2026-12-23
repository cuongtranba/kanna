import { afterEach, expect, test } from "vite-plus/test"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import type { HydratedToolCall } from "#shared/types.ts"
import { decisionNoLongerPending } from "#shared/errors.ts"
import { ExitPlanModeMessage } from "#client/components/messages/ExitPlanModeMessage.tsx"

type PlanMessage = Extract<HydratedToolCall, { toolKind: "exit_plan_mode" }>
type Confirm = (toolUseId: string, confirmed: boolean, clearContext?: boolean, message?: string) => Promise<void>

const mounted: Array<{ root: Root; container: HTMLElement }> = []

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount())
    container.remove()
  }
})

function planMessage(result?: PlanMessage["result"]): PlanMessage {
  const message: PlanMessage = {
    id: "msg-plan",
    kind: "tool",
    toolKind: "exit_plan_mode",
    toolName: "ExitPlanMode",
    toolId: "toolu_plan",
    input: { plan: "# Plan\n\n1. Rename the rail sections" },
    timestamp: "2026-12-16T09:00:00.000Z",
  }
  return result === undefined ? message : { ...message, result }
}

async function mount(onConfirm: Confirm) {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  mounted.push({ root, container })
  const render = async (message: PlanMessage) => {
    await act(async () => {
      root.render(<ExitPlanModeMessage message={message} onConfirm={onConfirm} isLatest />)
    })
  }
  await render(planMessage())
  return { container, render }
}

function button(container: HTMLElement, label: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll("button")).find((node) => node.textContent?.trim() === label)
}

async function settle() {
  await act(async () => { await Promise.resolve() })
}

test("approving a plan that another window already answered says the choice was not sent and offers no more buttons", async () => {
  const sent: boolean[] = []
  const view = await mount(async (_toolUseId, confirmed) => {
    sent.push(confirmed)
    throw decisionNoLongerPending()
  })
  await act(async () => { button(view.container, "Approve")?.click() })
  await settle()

  expect(sent).toEqual([true])
  expect(view.container.textContent).toContain("No longer waiting")
  expect(view.container.textContent).toContain("Your choice was not sent")
  for (const label of ["Approve", "Approve & Clear", "Suggest Edits"]) expect(button(view.container, label)).toBeUndefined()

  await view.render(planMessage({ confirmed: false, message: "Split the rail first" }))
  expect(view.container.textContent).toContain("Adjusted: \"Split the rail first\"")
  expect(view.container.textContent).not.toContain("Your choice was not sent")
})

test("Approve keeps the context and Approve & Clear clears it, whichever button leads the row", async () => {
  const sent: Array<{ confirmed: boolean; clearContext: boolean | undefined }> = []
  const view = await mount(async (_toolUseId, confirmed, clearContext) => {
    sent.push({ confirmed, clearContext })
  })
  await act(async () => { button(view.container, "Approve")?.click() })
  await settle()
  await act(async () => { button(view.container, "Approve & Clear")?.click() })
  await settle()

  expect(sent).toEqual([
    { confirmed: true, clearContext: undefined },
    { confirmed: true, clearContext: true },
  ])
})

test("a plan answer that fails for another reason keeps the plan answerable and says why", async () => {
  const view = await mount(async () => {
    throw new Error("Not connected to the Kanna server")
  })
  await act(async () => { button(view.container, "Approve")?.click() })
  await settle()

  expect(view.container.querySelector('[role="alert"]')?.textContent).toContain("Not connected to the Kanna server")
  expect(button(view.container, "Approve")?.disabled).toBe(false)
})
