import { describe, expect, test } from "vite-plus/test"
import { createRef, Fragment } from "react"
import type { LegendListProps, LegendListRef } from "@legendapp/list/react"
import { MemoryRouter } from "react-router-dom"
import type { HydratedTranscriptMessage, SubagentPendingTool, SubagentRunSummary } from "#shared/types.ts"
import { buildResolvedTranscriptRows } from "#client/app/KannaTranscript.tsx"
import { NO_LATEST_TOOL_IDS } from "#client/app/derived.ts"
import { ChatTranscriptViewport, collectPendingQuestionRuns, collectTurnStartRowIds, selectPendingMainQuestion } from "#client/app/ChatPage/ChatTranscriptViewport.tsx"
import { DEFAULT_TRANSCRIPT_ACTIONS, TranscriptActionsProvider } from "#client/app/transcriptActionsContext.tsx"
import { makeFakeDomPort, makeFakeTimerPort } from "#client/lib/testing/fakePorts.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"

function makeRun(over: Partial<SubagentRunSummary> = {}): SubagentRunSummary {
  return {
    runId: "r1",
    chatId: "c1",
    subagentId: "sa-1",
    subagentName: "alpha",
    label: null,
    provider: "claude",
    model: "claude-opus-4-7",
    status: "running",
    parentUserMessageId: "u1",
    parentRunId: null,
    depth: 0,
    startedAt: 1,
    finishedAt: null,
    finalText: null,
    error: null,
    usage: null,
    entryCount: 0,
    recentEntries: [],
    pendingTool: null,
    ...over,
  }
}

function pending(requestedAt: number): SubagentPendingTool {
  return {
    toolUseId: `t-${requestedAt}`,
    toolKind: "ask_user_question",
    input: { questions: [] },
    requestedAt,
  }
}

describe("collectPendingQuestionRuns", () => {
  test("returns empty when no run is awaiting input", () => {
    const runs = { r1: makeRun(), r2: makeRun({ runId: "r2", status: "completed" }) }
    expect(collectPendingQuestionRuns(runs)).toEqual([])
  })

  test("handles undefined map without throwing", () => {
    expect(collectPendingQuestionRuns(undefined)).toEqual([])
  })

  test("selects only runs with a pendingTool, oldest request first", () => {
    const runs: Record<string, SubagentRunSummary> = {
      r1: makeRun({ runId: "r1", pendingTool: pending(300) }),
      r2: makeRun({ runId: "r2", pendingTool: null }),
      r3: makeRun({ runId: "r3", pendingTool: pending(100) }),
      r4: makeRun({ runId: "r4", pendingTool: pending(200) }),
    }
    const result = collectPendingQuestionRuns(runs)
    expect(result.map((r) => r.runId)).toEqual(["r3", "r4", "r1"])
  })

  test("ties on requestedAt break deterministically by runId", () => {
    const runs: Record<string, SubagentRunSummary> = {
      rb: makeRun({ runId: "rb", pendingTool: pending(100) }),
      ra: makeRun({ runId: "ra", pendingTool: pending(100) }),
    }
    expect(collectPendingQuestionRuns(runs).map((r) => r.runId)).toEqual(["ra", "rb"])
  })

  test("narrows pendingTool to non-null for the caller", () => {
    const runs = { r1: makeRun({ pendingTool: pending(100) }) }
    const [run] = collectPendingQuestionRuns(runs)
    expect(run.pendingTool.requestedAt).toBe(100)
  })
})


type AnyMessage = Parameters<typeof selectPendingMainQuestion>[0][number]

function askMessage(id: string, over: Record<string, unknown> = {}): AnyMessage {
  return {
    id,
    kind: "tool",
    toolKind: "ask_user_question",
    toolName: "AskUserQuestion",
    toolId: `toolu-${id}`,
    input: { questions: [{ question: "Pick one" }] },
    result: undefined,
    ...over,
  } as unknown as AnyMessage
}

function textMessage(id: string): AnyMessage {
  return { id, kind: "assistant", text: "hi" } as unknown as AnyMessage
}

describe("selectPendingMainQuestion", () => {
  test("returns null when there is no unresolved AskUserQuestion", () => {
    expect(selectPendingMainQuestion([textMessage("a")], { askUserQuestion: null })).toBeNull()
  })

  test("returns the unresolved question the id points at, even when buried", () => {
    const messages = [askMessage("q1"), ...Array.from({ length: 50 }, (_, i) => textMessage(`t${i}`))]
    const found = selectPendingMainQuestion(messages, { askUserQuestion: "q1" })
    expect(found?.id).toBe("q1")
  })

  test("returns null when the referenced question already has a result", () => {
    const messages = [askMessage("q1", { result: { answers: {} } })]
    expect(selectPendingMainQuestion(messages, { askUserQuestion: "q1" })).toBeNull()
  })

  test("returns null when the id points at a different tool kind", () => {
    const messages = [{ id: "q1", kind: "tool", toolKind: "exit_plan_mode" } as unknown as AnyMessage]
    expect(selectPendingMainQuestion(messages, { askUserQuestion: "q1" })).toBeNull()
  })

  test("returns null when the id is not present in messages", () => {
    expect(selectPendingMainQuestion([textMessage("a")], { askUserQuestion: "missing" })).toBeNull()
  })

  test("ignores an older unresolved question when a newer id is set", () => {
    const messages = [askMessage("q1"), askMessage("q2")]
    const found = selectPendingMainQuestion(messages, { askUserQuestion: "q2" })
    expect(found?.id).toBe("q2")
  })
})

describe("collectTurnStartRowIds", () => {
  const timestamp = new Date(1700000000000).toISOString()
  const prompt: HydratedTranscriptMessage = { id: "u1", kind: "user_prompt", content: "Sort the rail", timestamp }
  const status: HydratedTranscriptMessage = { id: "s1", kind: "system_init", provider: "claude", model: "claude-opus-5-5", tools: [], agents: [], slashCommands: [], mcpServers: [], timestamp }
  const edit: HydratedTranscriptMessage = { id: "e1", kind: "tool", toolKind: "edit_file", toolName: "Edit", toolId: "e1", input: { filePath: "src/Sidebar.tsx", oldString: "a", newString: "b" }, result: "updated", timestamp }

  function turnStarts(messages: HydratedTranscriptMessage[]) {
    return collectTurnStartRowIds(buildResolvedTranscriptRows(messages, { isLoading: false, latestToolIds: NO_LATEST_TOOL_IDS }))
  }

  test("a reply right under its prompt starts the turn with the prompt's gap as tap room, and one under a chrome line needs room of its own", () => {
    expect([...turnStarts([prompt, edit])]).toEqual([["e1", false]])
    expect([...turnStarts([prompt, status, edit])]).toEqual([["e1", true]])
  })
})

describe("subagent runs in the transcript", () => {
  const timestamp = new Date(1700000000000).toISOString()
  const prompt: HydratedTranscriptMessage = { id: "u1", kind: "user_prompt", content: "Review it", timestamp }

  function delegateCall(toolId: string, subagentId: string): HydratedTranscriptMessage {
    return {
      id: toolId,
      kind: "tool",
      toolKind: "mcp_generic",
      toolName: "mcp__kanna__delegate_subagent",
      toolId,
      input: { server: "kanna", tool: "delegate_subagent", payload: { subagent_id: subagentId, prompt: "go" } },
      timestamp,
    }
  }

  function UnwindowedList<ItemT>(props: LegendListProps<ItemT>) {
    if (!("data" in props) || !props.data) return null
    const { data, renderItem, extraData } = props
    return <>{data.map((item, index) => <Fragment key={index}>{renderItem?.({ data, item, index, extraData, type: undefined })}</Fragment>)}</>
  }

  const PORTS = { dom: makeFakeDomPort(), timer: makeFakeTimerPort(), list: UnwindowedList }

  async function runCards(messages: HydratedTranscriptMessage[], runs: SubagentRunSummary[]) {
    const subagentRuns = Object.fromEntries(runs.map((run) => [run.runId, run]))
    const { container, cleanup } = await renderClientMarkup(
      <MemoryRouter>
        <TranscriptActionsProvider value={{ ...DEFAULT_TRANSCRIPT_ACTIONS, subagentRuns }}>
          <ChatTabScopedStore.Provider init={undefined}>
            <ChatTranscriptViewport
              activeChatId="c1"
              isShown
              listRef={createRef<LegendListRef>()}
              messages={messages}
              isHistoryLoading={false}
              hasOlderHistory={false}
              loadOlderHistory={async () => {}}
              onIsAtEndChange={() => {}}
              typedEmptyStateText=""
              isEmptyStateTypingComplete
              isPageFileDragActive={false}
              showEmptyState={false}
              onOpenLocalLink={async () => {}}
              ports={PORTS}
            />
          </ChatTabScopedStore.Provider>
        </TranscriptActionsProvider>
      </MemoryRouter>,
    )
    try {
      return [...container.querySelectorAll<HTMLElement>("[data-testid^='subagent-message:']")].map((card) => ({
        card: card.dataset.testid,
        row: card.closest("[data-transcript-row-id]")?.getAttribute("data-transcript-row-id"),
        indent: card.style.marginLeft,
      }))
    } finally {
      await cleanup()
    }
  }

  test("each delegate call shows its own run's card in its own row", async () => {
    const reply: HydratedTranscriptMessage = { id: "a1", kind: "assistant_text", text: "One more", timestamp }
    const cards = await runCards(
      [prompt, delegateCall("d1", "sa-1"), reply, delegateCall("d2", "sa-2")],
      [
        makeRun({ runId: "r2", subagentId: "sa-2", status: "completed", startedAt: 2 }),
        makeRun({ runId: "r1", subagentId: "sa-1", status: "completed", startedAt: 1 }),
      ],
    )
    expect(cards.map(({ card, row }) => ({ card, row }))).toEqual([
      { card: "subagent-message:r1", row: "d1" },
      { card: "subagent-message:r2", row: "d2" },
    ])
  })

  test("a run started by another run sits under it, one indent deeper", async () => {
    const cards = await runCards(
      [prompt, delegateCall("d1", "sa-1")],
      [
        makeRun({ runId: "r1", subagentId: "sa-1", status: "completed" }),
        makeRun({ runId: "r2", subagentId: "sa-2", status: "completed", parentRunId: "r1", depth: 1, startedAt: 2 }),
      ],
    )
    expect(cards).toEqual([
      { card: "subagent-message:r1", row: "d1", indent: "0px" },
      { card: "subagent-message:r2", row: "d1", indent: "24px" },
    ])
  })
})
