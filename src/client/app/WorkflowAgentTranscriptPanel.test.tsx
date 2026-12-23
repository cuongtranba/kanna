import { describe, expect, test, vi } from "vite-plus/test"
import { act } from "react"
import { createRoot } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import { WorkflowAgentTranscriptPanel } from "#client/app/WorkflowAgentTranscriptPanel.tsx"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import type { TranscriptEntry } from "#shared/types.ts"

function assistantText(text: string): TranscriptEntry {
  return {
    _id: crypto.randomUUID(),
    createdAt: 1,
    kind: "assistant_text",
    text,
  } as unknown as TranscriptEntry
}

async function mount(props: Partial<Parameters<typeof WorkflowAgentTranscriptPanel>[0]> & {
  getTranscript: (runId: string, agentId: string) => Promise<TranscriptEntry[]>
}) {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const onClose = props.onClose ?? vi.fn(() => undefined)
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <WorkflowAgentTranscriptPanel
        runId={props.runId ?? "wf_1"}
        agentId={props.agentId ?? "a1"}
        agentLabel={props.agentLabel ?? "model:x"}
        promptPreview={props.promptPreview}
        agentIsRunning={props.agentIsRunning}
        onClose={onClose}
        getTranscript={props.getTranscript}
      />,
    )
  })
  await act(async () => {})
  return {
    container,
    onClose,
    cleanup: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
}

describe("WorkflowAgentTranscriptPanel", () => {
  test("calls getTranscript with runId + agentId and renders the agent label", async () => {
    const getTranscript = vi.fn(async (_runId: string, _agentId: string): Promise<TranscriptEntry[]> => [])
    const { container, cleanup } = await mount({ runId: "wf_9", agentId: "agent-7", agentLabel: "verify:lock", getTranscript })
    expect(getTranscript).toHaveBeenCalledWith("wf_9", "agent-7")
    expect(container.textContent).toContain("verify:lock")
    cleanup()
  })

  test("renders the empty state when no entries come back", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const { container, cleanup } = await mount({ getTranscript })
    expect(container.textContent).toContain("No transcript recorded yet.")
    cleanup()
  })

  test("renders transcript entries after they resolve", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [assistantText("the root cause is a deadlock")])
    const { container, cleanup } = await mount({ getTranscript })
    expect(container.textContent).toContain("the root cause is a deadlock")
    cleanup()
  })

  test("renders an error state when the fetch rejects", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => { throw new Error("boom") })
    const { container, cleanup } = await mount({ getTranscript })
    expect(container.textContent).toContain("boom")
    cleanup()
  })

  test("renders the prompt preview when provided", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const { container, cleanup } = await mount({ getTranscript, promptPreview: "SYSTEM: investigate the lock" })
    expect(container.textContent).toContain("SYSTEM: investigate the lock")
    cleanup()
  })

  test("clicking back calls onClose", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const onClose = vi.fn(() => undefined)
    const { container, cleanup } = await mount({ getTranscript, onClose })
    const back = container.querySelector<HTMLButtonElement>("[aria-label='Back to run']")
    expect(back).not.toBeNull()
    await act(async () => { back!.click() })
    expect(onClose).toHaveBeenCalled()
    cleanup()
  })

  test("refresh button re-invokes getTranscript", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const { container, cleanup } = await mount({ getTranscript })
    expect(getTranscript).toHaveBeenCalledTimes(1)
    const refresh = container.querySelector<HTMLButtonElement>("[aria-label='Refresh transcript']")
    expect(refresh).not.toBeNull()
    await act(async () => { refresh!.click() })
    await act(async () => {})
    expect(getTranscript).toHaveBeenCalledTimes(2)
    cleanup()
  })

  test("shows the 'still running' hint when agentIsRunning", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const { container, cleanup } = await mount({ getTranscript, agentIsRunning: true })
    expect(container.textContent).toContain("still running")
    cleanup()
  })

  test("an older fetch that resolves after a refresh does not overwrite the newer transcript", async () => {
    const resolvers: Array<(entries: TranscriptEntry[]) => void> = []
    const { container, cleanup } = await mount({
      getTranscript: () => new Promise((resolve) => { resolvers.push(resolve) }),
    })
    try {
      await act(async () => { container.querySelector<HTMLButtonElement>("[aria-label='Refresh transcript']")?.click() })
      await act(async () => { resolvers[1]?.([assistantText("new entry")]) })
      await act(async () => { resolvers[0]?.([assistantText("late entry")]) })
      expect(container.textContent).toContain("new entry")
      expect(container.textContent).not.toContain("late entry")
    } finally {
      cleanup()
    }
  })

  test("mounts without a render-loop warning", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [assistantText("hi")])
    const result = await renderForLoopCheck(
      <WorkflowAgentTranscriptPanel
        runId="wf_1"
        agentId="a1"
        agentLabel="x"
        onClose={() => undefined}
        getTranscript={getTranscript}
      />,
    )
    expect(result.loopWarnings).toEqual([])
    await result.cleanup()
  })
})
