import { describe, expect, test, vi } from "vite-plus/test"
import { act } from "react"
import { clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { WorkflowsPageView } from "#client/app/WorkflowsPage.tsx"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import type { WorkflowRun, WorkflowRunSummary } from "#shared/workflow-types.ts"
import type { TranscriptEntry } from "#shared/types.ts"

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

function summary(over: Partial<WorkflowRunSummary> = {}): WorkflowRunSummary {
  return {
    runId: "run-1",
    workflowName: "lock-investigation",
    status: "completed",
    startTime: 1000,
    durationMs: 60_000,
    agentCount: 1,
    totalTokens: 1000,
    totalToolCalls: 4,
    phases: [{ title: "Model" }],
    agents: [],
    ...over,
  }
}

function fullRun(over: Partial<WorkflowRun> = {}): WorkflowRun {
  return {
    runId: "run-1",
    workflowName: "lock-investigation",
    status: "completed",
    startTime: 1000,
    durationMs: 60_000,
    agentCount: 1,
    totalTokens: 1000,
    totalToolCalls: 4,
    phases: [{ title: "Model" }],
    agents: [{ index: 1, label: "model:lock", state: "completed", agentId: "agent-1", phaseIndex: 1, promptPreview: "read the lock code" }],
    summary: "investigate the lock",
    result: null,
    error: null,
    ...over,
  }
}

function mount(props: {
  runs: WorkflowRunSummary[]
  getRunDetail: (runId: string) => Promise<WorkflowRun | null>
  getAgentTranscript?: (runId: string, agentId: string) => Promise<TranscriptEntry[]>
  onBackToChat?: () => void
}) {
  return mountElement(<WorkflowsPageView getAgentTranscript={async () => []} {...props} />)
}

describe("WorkflowsPageView", () => {
  test("shows the empty prompt before any run is selected", async () => {
    const getRunDetail = vi.fn(async (): Promise<WorkflowRun | null> => null)
    const { container } = await mount({ runs: [summary()], getRunDetail })
    expect(container.textContent).toContain("Select a run")
  })

  test("a session with no workflow runs says so once and does not ask to select a run", async () => {
    const { container } = await mount({ runs: [], getRunDetail: async () => null })
    expect(container.textContent).toContain("No workflow runs")
    expect(container.textContent).not.toContain("Select a run")
  })

  test("clicking a run fetches its detail and renders the progress tree", async () => {
    const getRunDetail = vi.fn(async (_id: string): Promise<WorkflowRun | null> => fullRun())
    const { container } = await mount({ runs: [summary({ runId: "run-1" })], getRunDetail })

    const row = container.querySelector<HTMLButtonElement>("[data-testid='workflow-row:run-1']")
    expect(row).not.toBeNull()
    await clickOn(row!)
    await act(async () => {})

    expect(getRunDetail).toHaveBeenCalledWith("run-1")
    expect(container.textContent).toContain("model:lock")
    expect(container.textContent).toContain("investigate the lock")
  })

  test("clicking an agent's Transcript button fetches + shows the agent transcript", async () => {
    const getRunDetail = vi.fn(async (): Promise<WorkflowRun | null> => fullRun())
    const getAgentTranscript = vi.fn(async (_runId: string, _agentId: string): Promise<TranscriptEntry[]> => [])
    const { container } = await mount({ runs: [summary({ runId: "run-1" })], getRunDetail, getAgentTranscript })

    await clickOn(container.querySelector<HTMLButtonElement>("[data-testid='workflow-row:run-1']")!)
    await act(async () => {})

    const transcriptBtn = container.querySelector<HTMLButtonElement>("[data-testid='workflow-agent-transcript:agent-1']")
    expect(transcriptBtn).not.toBeNull()
    await clickOn(transcriptBtn!)
    await act(async () => {})

    expect(getAgentTranscript).toHaveBeenCalledWith("run-1", "agent-1")
    expect(container.querySelector("[data-testid='workflow-agent-transcript-panel']")).not.toBeNull()
  })

  test("back from the agent panel returns to the run detail", async () => {
    const getRunDetail = vi.fn(async (): Promise<WorkflowRun | null> => fullRun())
    const getAgentTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const { container } = await mount({ runs: [summary({ runId: "run-1" })], getRunDetail, getAgentTranscript })

    await clickOn(container.querySelector<HTMLButtonElement>("[data-testid='workflow-row:run-1']")!)
    await act(async () => {})
    await clickOn(container.querySelector<HTMLButtonElement>("[data-testid='workflow-agent-transcript:agent-1']")!)
    await act(async () => {})
    expect(container.querySelector("[data-testid='workflow-agent-transcript-panel']")).not.toBeNull()

    await clickOn(container.querySelector<HTMLButtonElement>("[aria-label='Back to run']")!)
    expect(container.querySelector("[data-testid='workflow-agent-transcript-panel']")).toBeNull()
    expect(container.querySelector("[data-testid='workflow-progress-tree']")).not.toBeNull()
  })

  test("shows a distinct 'not found' state when the detail fetch returns null", async () => {
    const getRunDetail = vi.fn(async (): Promise<WorkflowRun | null> => null)
    const { container } = await mount({ runs: [summary({ runId: "run-1" })], getRunDetail })
    await clickOn(container.querySelector<HTMLButtonElement>("[data-testid='workflow-row:run-1']")!)
    await act(async () => {})
    expect(container.textContent).toContain("Run not found")
  })

  test("out-of-order detail fetches: the last-clicked run wins", async () => {
    const dA = deferred<WorkflowRun | null>()
    const dB = deferred<WorkflowRun | null>()
    const getRunDetail = vi.fn((id: string) => (id === "run-a" ? dA.promise : dB.promise))
    const { container } = await mount({ runs: [summary({ runId: "run-a" }), summary({ runId: "run-b" })], getRunDetail })
    await clickOn(container.querySelector<HTMLButtonElement>("[data-testid='workflow-row:run-a']")!)
    await clickOn(container.querySelector<HTMLButtonElement>("[data-testid='workflow-row:run-b']")!)
    await act(async () => { dB.resolve(fullRun({ runId: "run-b", agents: [{ index: 1, label: "agent-from-B", state: "completed" }] })) })
    await act(async () => { dA.resolve(fullRun({ runId: "run-a", agents: [{ index: 1, label: "agent-from-A", state: "completed" }] })) })
    expect(container.textContent).toContain("agent-from-B")
    expect(container.textContent).not.toContain("agent-from-A")
  })

  test("snapshot push re-fetches the selected running run in place", async () => {
    const v1 = fullRun({ runId: "run-1", status: "running", agents: [{ index: 1, label: "pkg-alpha", state: "running", agentId: "a1" }] })
    const v2 = fullRun({ runId: "run-1", status: "running", agents: [
      { index: 1, label: "pkg-alpha", state: "completed", agentId: "a1" },
      { index: 2, label: "pkg-bravo", state: "running", agentId: "a2" },
    ] })
    let n = 0
    const getRunDetail = vi.fn(async (): Promise<WorkflowRun | null> => (n++ === 0 ? v1 : v2))
    const runRow = summary({ runId: "run-1", status: "running" })

    const { container, render } = await mountElement(
      <WorkflowsPageView runs={[runRow]} getRunDetail={getRunDetail} getAgentTranscript={async () => []} />,
    )
    await clickOn(container.querySelector<HTMLButtonElement>("[data-testid='workflow-row:run-1']")!)
    await act(async () => {})
    expect(container.textContent).toContain("pkg-alpha")
    expect(container.textContent).not.toContain("pkg-bravo")

    await render(<WorkflowsPageView runs={[{ ...runRow }]} getRunDetail={getRunDetail} getAgentTranscript={async () => []} />)
    await act(async () => {})
    expect(container.textContent).toContain("pkg-bravo")
  })

  test("renders a Back-to-chat button only when onBackToChat is provided, and clicking it fires the callback", async () => {
    const getRunDetail = vi.fn(async (): Promise<WorkflowRun | null> => null)
    const { container: bare } = await mount({ runs: [summary()], getRunDetail })
    expect(bare.querySelector("[aria-label='Back to session']")).toBeNull()

    const onBackToChat = vi.fn(() => undefined)
    const { container } = await mount({ runs: [summary()], getRunDetail, onBackToChat })
    const btn = container.querySelector<HTMLButtonElement>("[aria-label='Back to session']")
    expect(btn).not.toBeNull()
    await clickOn(btn!)
    expect(onBackToChat).toHaveBeenCalled()
  })

  test("mounts without a render-loop warning", async () => {
    const getRunDetail = vi.fn(async (): Promise<WorkflowRun | null> => null)
    const result = await renderForLoopCheck(
      <WorkflowsPageView runs={[summary()]} getRunDetail={getRunDetail} getAgentTranscript={async () => []} />,
    )
    expect(result.loopWarnings).toEqual([])
    await result.cleanup()
  })
})
