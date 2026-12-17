import { describe, expect, test, vi } from "vite-plus/test"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import { formatWorkflowResult, WorkflowRunDetail, WorkflowsSection, WorkflowsSectionWithDetail } from "#client/app/WorkflowsSection.tsx"
import type { WorkflowRun, WorkflowRunSummary } from "#shared/workflow-types.ts"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"

function closeRoot(root: Root, container: HTMLElement) {
  act(() => {
    root.unmount()
  })
  container.remove()
}

function makeRun(over: Partial<WorkflowRunSummary> = {}): WorkflowRunSummary {
  return {
    runId: "run-1",
    workflowName: "build-and-test",
    status: "completed",
    startTime: 1000,
    durationMs: 42_000,
    agentCount: 3,
    totalTokens: 1500,
    totalToolCalls: 12,
    phases: [{ title: "Build" }, { title: "Test" }],
    agents: [],
    ...over,
  }
}

async function mountWorkflowsSection(props: {
  runs: WorkflowRunSummary[]
  onSelectRun?: (runId: string) => void
  selectedRunId?: string | null
}): Promise<{ container: HTMLDivElement; cleanup: () => void }> {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <WorkflowsSection
        runs={props.runs}
        onSelectRun={props.onSelectRun ?? (() => undefined)}
        selectedRunId={props.selectedRunId}
      />,
    )
  })
  return { container, cleanup: () => { closeRoot(root, container) } }
}

describe("WorkflowsSection — empty state", () => {
  test("renders empty state when runs is empty", async () => {
    const { container, cleanup } = await mountWorkflowsSection({ runs: [] })
    expect(container.textContent).toContain("No workflow runs")
    cleanup()
  })
})

describe("WorkflowsSection — list rendering", () => {
  test("renders one row per run with workflowName visible", async () => {
    const { container, cleanup } = await mountWorkflowsSection({
      runs: [
        makeRun({ runId: "run-1", workflowName: "build-and-test" }),
        makeRun({ runId: "run-2", workflowName: "deploy" }),
      ],
    })
    expect(container.textContent).toContain("build-and-test")
    expect(container.textContent).toContain("deploy")
    cleanup()
  })

  test("falls back to runId when workflowName is absent", async () => {
    const { container, cleanup } = await mountWorkflowsSection({
      runs: [makeRun({ runId: "run-abc", workflowName: undefined })],
    })
    expect(container.textContent).toContain("run-abc")
    cleanup()
  })

  test("renders status text for each run", async () => {
    const { container, cleanup } = await mountWorkflowsSection({
      runs: [
        makeRun({ runId: "run-1", status: "completed" }),
        makeRun({ runId: "run-2", status: "running" }),
        makeRun({ runId: "run-3", status: "failed" }),
      ],
    })
    expect(container.textContent).toContain("Completed")
    expect(container.textContent).toContain("Running")
    expect(container.textContent).toContain("Failed")
    cleanup()
  })

  test("renders agentCount", async () => {
    const { container, cleanup } = await mountWorkflowsSection({
      runs: [makeRun({ runId: "run-1", agentCount: 7 })],
    })
    expect(container.textContent).toContain("7")
    cleanup()
  })

  test("highlights the selected run row", async () => {
    const { container, cleanup } = await mountWorkflowsSection({
      runs: [makeRun({ runId: "run-1" }), makeRun({ runId: "run-2" })],
      selectedRunId: "run-1",
    })
    const selected = container.querySelector("[data-testid='workflow-row:run-1']")
    const other = container.querySelector("[data-testid='workflow-row:run-2']")
    expect(selected?.classList.contains("bg-muted")).toBe(true)
    expect(other?.classList.contains("bg-muted")).toBe(false)
    cleanup()
  })

  test("clicking a row calls onSelectRun with the run's id", async () => {
    const onSelectRun = vi.fn((_id: string) => undefined)
    const container = document.createElement("div")
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(
        <WorkflowsSection
          runs={[makeRun({ runId: "run-42" })]}
          onSelectRun={onSelectRun}
        />,
      )
    })
    const row = container.querySelector<HTMLButtonElement>("[data-testid='workflow-row:run-42']")
    expect(row).toBeDefined()
    await act(async () => { row!.click() })
    expect(onSelectRun).toHaveBeenCalledWith("run-42")
    closeRoot(root, container)
  })
})

describe("WorkflowsSection — render-loop safety", () => {
  test("mounts without render-loop warning", async () => {
    const result = await renderForLoopCheck(
      <WorkflowsSection
        runs={[makeRun()]}
        onSelectRun={() => undefined}
      />,
    )
    expect(result.loopWarnings).toEqual([])
    await result.cleanup()
  })

  test("mounts with empty runs without render-loop warning", async () => {
    const result = await renderForLoopCheck(
      <WorkflowsSection
        runs={[]}
        onSelectRun={() => undefined}
      />,
    )
    expect(result.loopWarnings).toEqual([])
    await result.cleanup()
  })
})


function makeFullRun(over: Partial<WorkflowRun> = {}): WorkflowRun {
  return {
    runId: "run-full",
    workflowName: "deploy",
    status: "completed",
    startTime: 1000,
    durationMs: 60_000,
    agentCount: 2,
    totalTokens: 2000,
    totalToolCalls: 8,
    phases: [{ title: "Compile" }, { title: "Deploy" }],
    agents: [
      {
        index: 0,
        label: "compiler",
        state: "completed",
        model: "claude-sonnet-4-6",
        lastToolName: "bash",
        lastToolSummary: "fixed 1 · stale 2 · tests ✓",
        tokens: 1000,
        toolCalls: 5,
      },
    ],
    summary: "Build succeeded.",
    error: null,
    result: null,
    ...over,
  }
}


async function mountDetail(run: WorkflowRun, onSelectAgent?: (agentId: string) => void) {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(<WorkflowRunDetail run={run} onSelectAgent={onSelectAgent} />)
  })
  return { container, cleanup: () => { closeRoot(root, container) } }
}

describe("WorkflowRunDetail — parity rendering", () => {
  test("groups agents under their phase titles (progress tree)", async () => {
    const run = makeFullRun({
      phases: [{ title: "Compile", detail: "build it" }, { title: "Deploy" }],
      agents: [
        { index: 1, label: "compiler", state: "completed", phaseIndex: 1 },
        { index: 2, label: "shipper", state: "running", phaseIndex: 2 },
      ],
    })
    const { container, cleanup } = await mountDetail(run)
    const tree = container.querySelector("[data-testid='workflow-progress-tree']")
    expect(tree).not.toBeNull()
    expect(tree!.textContent).toContain("Compile")
    expect(tree!.textContent).toContain("build it")
    expect(tree!.textContent).toContain("Deploy")
    expect(tree!.textContent).toContain("compiler")
    expect(tree!.textContent).toContain("shipper")
    cleanup()
  })

  test("renders per-agent prompt and result previews", async () => {
    const run = makeFullRun({
      agents: [{ index: 1, label: "modeler", state: "completed", promptPreview: "SYSTEM: read the code", resultPreview: "the cause is X" }],
    })
    const { container, cleanup } = await mountDetail(run)
    expect(container.textContent).toContain("SYSTEM: read the code")
    expect(container.textContent).toContain("the cause is X")
    cleanup()
  })

  test("renders the overall result and the script", async () => {
    const run = makeFullRun({
      result: JSON.stringify({ rootCause: "deadlock" }),
      script: "export const meta = { name: 'x' }",
    })
    const { container, cleanup } = await mountDetail(run)
    expect(container.textContent).toContain("rootCause")
    expect(container.textContent).toContain("export const meta")
    cleanup()
  })

  test("shows a Transcript button only when onSelectAgent + agentId are present; click fires it", async () => {
    const run = makeFullRun({
      agents: [{ index: 1, label: "modeler", state: "completed", agentId: "agent-xyz" }],
    })
    const onSelectAgent = vi.fn((_id: string) => undefined)
    const { container, cleanup } = await mountDetail(run, onSelectAgent)
    const btn = container.querySelector<HTMLButtonElement>("[data-testid='workflow-agent-transcript:agent-xyz']")
    expect(btn).not.toBeNull()
    await act(async () => { btn!.click() })
    expect(onSelectAgent).toHaveBeenCalledWith("agent-xyz")
    cleanup()
  })

  test("no Transcript button when onSelectAgent is absent", async () => {
    const run = makeFullRun({ agents: [{ index: 1, label: "modeler", state: "completed", agentId: "agent-xyz" }] })
    const { container, cleanup } = await mountDetail(run)
    expect(container.querySelector("[data-testid='workflow-agent-transcript:agent-xyz']")).toBeNull()
    cleanup()
  })

  test("no Transcript button when the agent has no agentId", async () => {
    const run = makeFullRun({ agents: [{ index: 1, label: "modeler", state: "completed" }] })
    const onSelectAgent = vi.fn((_id: string) => undefined)
    const { container, cleanup } = await mountDetail(run, onSelectAgent)
    expect(container.querySelector("[data-testid^='workflow-agent-transcript:']")).toBeNull()
    cleanup()
  })

  test("renders per-agent duration when present", async () => {
    const run = makeFullRun({ agents: [{ index: 1, label: "modeler", state: "completed", durationMs: 42_000 }] })
    const { container, cleanup } = await mountDetail(run)
    expect(container.textContent).toContain("42s")
    cleanup()
  })

  test("renders the error section for a failed run and suppresses it when completed", async () => {
    const failed = await mountDetail(makeFullRun({ status: "failed", error: "agent crashed" }))
    expect(failed.container.textContent).toContain("agent crashed")
    failed.cleanup()

    const completed = await mountDetail(makeFullRun({ status: "completed", error: "leftover stderr" }))
    expect(completed.container.textContent).not.toContain("leftover stderr")
    completed.cleanup()
  })
})

describe("formatWorkflowResult", () => {
  test("re-indents valid JSON", () => {
    expect(formatWorkflowResult('{"a":1}')).toBe('{\n  "a": 1\n}')
  })

  test("passes a plain (non-JSON) string through unchanged", () => {
    expect(formatWorkflowResult("just a sentence")).toBe("just a sentence")
  })

  test("passes a malformed JSON-looking string through unchanged", () => {
    expect(formatWorkflowResult("{not valid json")).toBe("{not valid json")
  })
})

describe("WorkflowsSectionWithDetail — drill-in", () => {
  test("clicking a row calls getRunDetail with the run id and shows detail", async () => {
    const fullRun = makeFullRun()
    const getRunDetail = vi.fn(async (_runId: string): Promise<WorkflowRun | null> => fullRun)

    const container = document.createElement("div")
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(
        <WorkflowsSectionWithDetail
          runs={[makeRun({ runId: "run-full", workflowName: "deploy" })]}
          getRunDetail={getRunDetail}
        />,
      )
    })

    const row = container.querySelector<HTMLButtonElement>("[data-testid='workflow-row:run-full']")
    expect(row).toBeDefined()

    await act(async () => { row!.click() })
    expect(getRunDetail).toHaveBeenCalledWith("run-full")

    await act(async () => {})
    expect(document.body.textContent).toContain("compiler")
    expect(document.body.textContent).toContain("Build succeeded.")
    expect(document.body.textContent).toContain("fixed 1 · stale 2 · tests ✓")

    closeRoot(root, container)
  })
})

async function mountWithDetail(props: {
  runs: WorkflowRunSummary[]
  getRunDetail: (runId: string) => Promise<WorkflowRun | null>
}): Promise<{ container: HTMLDivElement; rerender: (next: WorkflowRunSummary[]) => Promise<void>; cleanup: () => void }> {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(<WorkflowsSectionWithDetail runs={props.runs} getRunDetail={props.getRunDetail} />)
  })
  const rerender = async (next: WorkflowRunSummary[]) => {
    await act(async () => {
      root.render(<WorkflowsSectionWithDetail runs={next} getRunDetail={props.getRunDetail} />)
    })
  }
  return { container, rerender, cleanup: () => { closeRoot(root, container) } }
}

function makeFullRunForPush(over: Partial<WorkflowRun> = {}): WorkflowRun {
  return {
    runId: "run-1",
    workflowName: "wf",
    status: "running",
    startTime: 1,
    phases: [],
    agents: [],
    ...over,
  }
}

describe("WorkflowsSectionWithDetail when the run is gone", () => {
  test("a run whose detail is no longer available says so instead of silently closing the dialog", async () => {
    const runRow = makeRun({ runId: "run-1", status: "completed" })
    const getRunDetail = async () => null

    const { container, cleanup } = await mountWithDetail({ runs: [runRow], getRunDetail })
    const btn = container.querySelector<HTMLButtonElement>(`[data-testid="workflow-row:run-1"]`)!
    await act(async () => { btn.click() })

    expect(document.body.textContent ?? "").toContain("Run not found or no longer available.")

    cleanup()
  })
})

describe("WorkflowsSectionWithDetail re-fetch on snapshot push", () => {
  test("running row: snapshot push triggers a re-fetch and swaps detail without flashing 'loading'", async () => {
    const runRow = makeRun({ runId: "run-1", status: "running" })
    const detailV1 = makeFullRunForPush({
      agentCount: 2,
      agents: [{ index: 1, label: "pkg-alpha", agentId: "a1", state: "running" }],
    })
    const detailV2 = makeFullRunForPush({
      agentCount: 3,
      agents: [
        { index: 1, label: "pkg-alpha", agentId: "a1", state: "completed" },
        { index: 2, label: "pkg-bravo", agentId: "a2", state: "running" },
        { index: 3, label: "pkg-charlie", agentId: "a3", state: "running" },
      ],
    })
    const calls: string[] = []
    let n = 0
    const getRunDetail = vi.fn(async (runId: string) => {
      calls.push(runId)
      return n++ === 0 ? detailV1 : detailV2
    })

    const { container, rerender, cleanup } = await mountWithDetail({ runs: [runRow], getRunDetail })

    const btn = container.querySelector<HTMLButtonElement>(`[data-testid="workflow-row:run-1"]`)
    expect(btn).not.toBeNull()
    await act(async () => { btn!.click() })
    expect(calls).toEqual(["run-1"])
    expect(document.body.textContent ?? "").toContain("pkg-alpha")
    expect(document.body.textContent ?? "").not.toContain("pkg-bravo")

    await rerender([{ ...runRow }])
    expect(calls).toEqual(["run-1", "run-1"])
    expect(document.body.textContent ?? "").toContain("pkg-charlie")

    cleanup()
  })

  test("terminal sidecar arriving stops further fetches", async () => {
    const runRow = makeRun({ runId: "run-1", status: "running" })
    const detail = makeFullRunForPush({
      agentCount: 1,
      agents: [{ index: 1, label: "a", agentId: "a1", state: "running" }],
    })
    const calls: string[] = []
    const getRunDetail = vi.fn(async (runId: string) => { calls.push(runId); return detail })

    const { container, rerender, cleanup } = await mountWithDetail({ runs: [runRow], getRunDetail })
    const btn = container.querySelector<HTMLButtonElement>(`[data-testid="workflow-row:run-1"]`)!
    await act(async () => { btn.click() })
    expect(calls).toHaveLength(1)

    await rerender([{ ...runRow, status: "completed" }])
    expect(calls).toHaveLength(1)
    await rerender([{ ...runRow, status: "completed" }])
    expect(calls).toHaveLength(1)

    cleanup()
  })

  test("no React error #185 across many pushes (renderForLoopCheck)", async () => {
    const runRow = makeRun({ runId: "run-1", status: "running" })
    const detail = makeFullRunForPush({ agents: [] })
    const getRunDetail = vi.fn(async () => detail)
    const result = await renderForLoopCheck(<WorkflowsSectionWithDetail runs={[runRow]} getRunDetail={getRunDetail} />)
    expect(result.loopWarnings).toEqual([])
  })
})
