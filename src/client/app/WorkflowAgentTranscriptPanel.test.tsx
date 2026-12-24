import { describe, expect, test, vi } from "vite-plus/test"
import { act } from "react"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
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
  const onClose = props.onClose ?? vi.fn(() => undefined)
  const { container } = await mountElement(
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
  await act(async () => {})
  return { container, onClose }
}

describe("WorkflowAgentTranscriptPanel", () => {
  test("calls getTranscript with runId + agentId and renders the agent label", async () => {
    const getTranscript = vi.fn(async (_runId: string, _agentId: string): Promise<TranscriptEntry[]> => [])
    const { container } = await mount({ runId: "wf_9", agentId: "agent-7", agentLabel: "verify:lock", getTranscript })
    expect(getTranscript).toHaveBeenCalledWith("wf_9", "agent-7")
    expect(container.textContent).toContain("verify:lock")
  })

  test("renders the empty state when no entries come back", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const { container } = await mount({ getTranscript })
    expect(container.textContent).toContain("No transcript recorded yet.")
  })

  test("renders transcript entries after they resolve", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [assistantText("the root cause is a deadlock")])
    const { container } = await mount({ getTranscript })
    expect(container.textContent).toContain("the root cause is a deadlock")
  })

  test("renders an error state when the fetch rejects", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => { throw new Error("boom") })
    const { container } = await mount({ getTranscript })
    expect(container.textContent).toContain("boom")
  })

  test("renders the prompt preview when provided", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const { container } = await mount({ getTranscript, promptPreview: "SYSTEM: investigate the lock" })
    expect(container.textContent).toContain("SYSTEM: investigate the lock")
  })

  test("clicking back calls onClose", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const onClose = vi.fn(() => undefined)
    const { container } = await mount({ getTranscript, onClose })
    const back = buttonNamed(container, "Back to run")
    expect(back).not.toBeNull()
    await clickOn(back)
    expect(onClose).toHaveBeenCalled()
  })

  test("refresh button re-invokes getTranscript", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const { container } = await mount({ getTranscript })
    expect(getTranscript).toHaveBeenCalledTimes(1)
    const refresh = buttonNamed(container, "Refresh transcript")
    expect(refresh).not.toBeNull()
    await clickOn(refresh)
    await act(async () => {})
    expect(getTranscript).toHaveBeenCalledTimes(2)
  })

  test("shows the 'still running' hint when agentIsRunning", async () => {
    const getTranscript = vi.fn(async (): Promise<TranscriptEntry[]> => [])
    const { container } = await mount({ getTranscript, agentIsRunning: true })
    expect(container.textContent).toContain("still running")
  })

  test("an older fetch that resolves after a refresh does not overwrite the newer transcript", async () => {
    const resolvers: Array<(entries: TranscriptEntry[]) => void> = []
    const { container } = await mount({
      getTranscript: () => new Promise((resolve) => { resolvers.push(resolve) }),
    })
    await clickOn(buttonNamed(container, "Refresh transcript"))
    await act(async () => { resolvers[1]?.([assistantText("new entry")]) })
    await act(async () => { resolvers[0]?.([assistantText("late entry")]) })
    expect(container.textContent).toContain("new entry")
    expect(container.textContent).not.toContain("late entry")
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
