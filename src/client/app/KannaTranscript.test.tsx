import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import React from "react"
import { CollapsedToolGroup } from "#client/components/messages/CollapsedToolGroup.tsx"
import { SubagentMessage } from "#client/components/messages/SubagentMessage.tsx"
import type { HydratedPreviewFileToolCall, HydratedTranscriptMessage, SubagentRunSummary } from "#shared/types.ts"
import {
  buildResolvedTranscriptRows,
  computeStableResolvedTranscriptRows,
  KannaTranscriptRow,
  type StableResolvedTranscriptRowsState,
} from "#client/app/KannaTranscript.tsx"
import { TranscriptActionsProvider, type TranscriptActionsContextValue } from "#client/app/transcriptActionsContext.tsx"
import { getLatestToolIds, NO_LATEST_TOOL_IDS } from "#client/app/derived.ts"
import {
  extractDelegateCalls,
  matchRunsToDelegateCalls,
  DELEGATE_SUBAGENT_TOOL_NAME,
} from "#client/app/subagent-run-placement.ts"

const ROW_WRAPPER_MARKER = "data-transcript-row-id="

const NOOP = () => undefined
const ASYNC_NOOP = () => Promise.resolve()

const DEFAULT_ACTIONS: TranscriptActionsContextValue = {
  onAskUserQuestionSubmit: NOOP,
  onExitPlanModeConfirm: ASYNC_NOOP,
  onToolRequestAnswer: ASYNC_NOOP,
  onAutoContinueAccept: ASYNC_NOOP,
  onAutoContinueReschedule: ASYNC_NOOP,
  onAutoContinueResumeNow: ASYNC_NOOP,
  onRecreateLegacyTasks: ASYNC_NOOP,
  onDismissLegacyTasks: ASYNC_NOOP,
  onAutoContinueCancel: ASYNC_NOOP,
  onRetryFailedTurn: undefined,
  onCronRemove: undefined,
  schedules: {},
  cronJobs: [],
  chatId: undefined,
  onToolGroupExpandedChange: NOOP,
  subagentRuns: {},
  editorPreset: "cursor",
  editorCommandTemplate: undefined,
  platform: "darwin",
  queuedMessages: [],
  runtimeStatus: null,
  isDraining: false,
  commandError: null,
  onStopDraining: ASYNC_NOOP,
  onSteerQueuedMessage: ASYNC_NOOP,
  onRemoveQueuedMessage: ASYNC_NOOP,
  localPath: undefined,
  latestToolIds: NO_LATEST_TOOL_IDS,
  isProcessing: false,
}

function renderTranscript(messages: HydratedTranscriptMessage[]) {
  const rows = buildResolvedTranscriptRows(messages, {
    isLoading: false,
    latestToolIds: NO_LATEST_TOOL_IDS,
  })
  return renderToStaticMarkup(
    <TranscriptActionsProvider value={DEFAULT_ACTIONS}>
      {rows.map((row) => (
        <div key={row.id} data-transcript-row-id={row.id}>
          <KannaTranscriptRow row={row} />
        </div>
      ))}
    </TranscriptActionsProvider>
  )
}

function countRowWrappers(html: string) {
  return html.split(ROW_WRAPPER_MARKER).length - 1
}

function createToolMessage(id: string, toolId = id): HydratedTranscriptMessage {
  return {
    id,
    kind: "tool",
    toolKind: "bash",
    toolName: "Bash",
    toolId,
    input: {
      command: `echo ${id}`,
      description: `Run ${id}`,
    },
    timestamp: new Date().toISOString(),
  }
}

function createOfferDownloadMessage(id: string, toolId = id): HydratedTranscriptMessage {
  return {
    id,
    kind: "tool",
    toolKind: "offer_download",
    toolName: "mcp__kanna__offer_download",
    toolId,
    input: { path: ".kanna/uploads/report.xlsx" },
    result: {
      contentUrl: "/api/projects/p1/files/.kanna/uploads/report.xlsx/content",
      relativePath: ".kanna/uploads/report.xlsx",
      fileName: "report.xlsx",
      displayName: "report.xlsx",
      size: 7122,
      mimeType: "application/octet-stream",
    },
    timestamp: new Date().toISOString(),
  }
}

describe("KannaTranscript", () => {
  test("renders user attachment cards outside the user bubble", () => {
    const html = renderTranscript([
      {
        id: "user-1",
        kind: "user_prompt",
        content: "What are these files about?",
        attachments: [{
          id: "file-1",
          kind: "file",
          displayName: "spec.pdf",
          absolutePath: "/tmp/project/.kanna/uploads/spec.pdf",
          relativePath: "./.kanna/uploads/spec.pdf",
          contentUrl: "/api/projects/project-1/uploads/spec.pdf/content",
          mimeType: "application/pdf",
          size: 1234,
        }],
        timestamp: new Date().toISOString(),
      },
    ])

    expect(html).toContain("spec.pdf")
    expect(html).toContain("application/pdf")
    expect(html).toContain("What are these files about?")
  })

  test("renders uploaded image attachments using the server content URL", () => {
    const html = renderTranscript([
      {
        id: "user-2",
        kind: "user_prompt",
        content: "",
        attachments: [{
          id: "image-1",
          kind: "image",
          displayName: "mock.png",
          absolutePath: "/tmp/project/.kanna/uploads/mock.png",
          relativePath: "./.kanna/uploads/mock.png",
          contentUrl: "/api/projects/project-1/uploads/mock.png/content",
          mimeType: "image/png",
          size: 512,
        }],
        timestamp: new Date().toISOString(),
      },
    ])

    expect(html).toContain("/api/projects/project-1/uploads/mock.png/content")
    expect(html).toContain("mock.png")
    expect(html).toContain("max-h-[300px]")
    expect(html).toContain("min-w-[200px]")
  })

  test("renders images before file attachments and user text", () => {
    const html = renderTranscript([
      {
        id: "user-3",
        kind: "user_prompt",
        content: "Please review these.",
        attachments: [
          {
            id: "image-2",
            kind: "image",
            displayName: "mock.png",
            absolutePath: "/tmp/project/.kanna/uploads/mock.png",
            relativePath: "./.kanna/uploads/mock.png",
            contentUrl: "/api/projects/project-1/uploads/mock.png/content",
            mimeType: "image/png",
            size: 512,
          },
          {
            id: "file-2",
            kind: "file",
            displayName: "spec.pdf",
            absolutePath: "/tmp/project/.kanna/uploads/spec.pdf",
            relativePath: "./.kanna/uploads/spec.pdf",
            contentUrl: "/api/projects/project-1/uploads/spec.pdf/content",
            mimeType: "application/pdf",
            size: 1234,
          },
        ],
        timestamp: new Date().toISOString(),
      },
    ])

    const imageAt = html.indexOf("mock.png")
    const fileAt = html.indexOf("spec.pdf")
    const bodyAt = html.indexOf("Please review these.")
    expect(imageAt).toBeGreaterThan(-1)
    expect(imageAt).toBeLessThan(fileAt)
    expect(fileAt).toBeLessThan(bodyAt)
  })

  test("hides steer system-message text and renders a steer icon left of the user bubble", () => {
    const html = renderTranscript([
      {
        id: "user-steer-1",
        kind: "user_prompt",
        content: `<system-message>
The user would like you to know the following. Please address the message as you see fit then continue with what you were doing
</system-message>

Please check the latest error first.`,
        steered: true,
        attachments: [],
        timestamp: new Date().toISOString(),
      },
    ])

    expect(html).not.toContain("The user would like you to know the following.")
    expect(html).toContain("Please check the latest error first.")
    expect(html).toContain('aria-label="Sent mid-turn"')
  })

  test("does not render wrappers for context window updates", () => {
    const html = renderTranscript([
      {
        id: "context-window-1",
        kind: "context_window_updated",
        usage: { usedTokens: 100, maxTokens: 1000, compactsAutomatically: false },
        timestamp: new Date().toISOString(),
      },
    ])

    expect(countRowWrappers(html)).toBe(0)
  })

  test("renders only the final status row", () => {
    const html = renderTranscript([
      {
        id: "status-1",
        kind: "status",
        status: "working",
        timestamp: new Date().toISOString(),
      },
      {
        id: "status-2",
        kind: "status",
        status: "done",
        timestamp: new Date().toISOString(),
      },
    ])

    expect(countRowWrappers(html)).toBe(1)
    expect(html).toContain("done")
    expect(html).not.toContain("working")
  })

  test("keeps a persistent warning status visible after later messages, without the pulse", () => {
    const html = renderTranscript([
      {
        id: "status-warning",
        kind: "status",
        status: "Claude Code could not save the session transcript (ENOSPC)",
        persistent: true,
        timestamp: new Date().toISOString(),
      },
      {
        id: "status-later",
        kind: "status",
        status: "compacting",
        timestamp: new Date().toISOString(),
      },
    ])

    expect(countRowWrappers(html)).toBe(2)
    expect(html).toContain("could not save the session transcript")
    const warningRow = html.slice(html.indexOf("status-warning"), html.indexOf("status-later"))
    expect(warningRow).not.toContain("animate-pulse")
  })

  test("does not render a wrapper for results hidden by context cleared", () => {
    const html = renderTranscript([
      {
        id: "result-1",
        kind: "result",
        success: true,
        result: "Completed",
        durationMs: 100,
        timestamp: new Date().toISOString(),
      },
      {
        id: "context-cleared-1",
        kind: "context_cleared",
        timestamp: new Date().toISOString(),
      },
    ])

    expect(countRowWrappers(html)).toBe(1)
    expect(html).toContain("Context Cleared")
    expect(html).not.toContain("Completed")
  })

  test("does not render wrappers for short successful result rows", () => {
    const html = renderTranscript([
      {
        id: "result-short-1",
        kind: "result",
        success: true,
        cancelled: false,
        result: "Hey! 👋",
        durationMs: 2562,
        timestamp: new Date().toISOString(),
      },
    ])

    expect(countRowWrappers(html)).toBe(0)
  })

  test("renders wrappers for long successful result rows", () => {
    const html = renderTranscript([
      {
        id: "result-long-1",
        kind: "result",
        success: true,
        cancelled: false,
        result: "Done",
        durationMs: 61000,
        timestamp: new Date().toISOString(),
      },
    ])

    expect(countRowWrappers(html)).toBe(1)
  })

  test("does not render wrappers for duplicate system and account rows", () => {
    const html = renderTranscript([
      {
        id: "system-1",
        kind: "system_init",
        provider: "codex",
        model: "gpt-5",
        tools: [],
        agents: [],
        slashCommands: [],
        mcpServers: [],
        timestamp: new Date().toISOString(),
      },
      {
        id: "system-2",
        kind: "system_init",
        provider: "codex",
        model: "gpt-5",
        tools: [],
        agents: [],
        slashCommands: [],
        mcpServers: [],
        timestamp: new Date().toISOString(),
      },
      {
        id: "account-1",
        kind: "account_info",
        accountInfo: { email: "a@example.com", subscriptionType: "Pro" },
        timestamp: new Date().toISOString(),
      },
      {
        id: "account-2",
        kind: "account_info",
        accountInfo: { email: "a@example.com", subscriptionType: "Pro" },
        timestamp: new Date().toISOString(),
      },
    ])

    expect(countRowWrappers(html)).toBe(2)
  })

  test("skips an account row that knows nothing and shows the first one that names the account", () => {
    const html = renderTranscript([
      {
        id: "account-empty",
        kind: "account_info",
        accountInfo: {},
        timestamp: new Date().toISOString(),
      },
      {
        id: "account-known",
        kind: "account_info",
        accountInfo: { email: "a@example.com", subscriptionType: "Pro" },
        timestamp: new Date().toISOString(),
      },
    ])

    expect(countRowWrappers(html)).toBe(1)
    expect(html).toContain("a@example.com")
    expect(html).not.toContain("Unknown account")
  })

  test("renders one wrapper for visible transcript rows", () => {
    const html = renderTranscript([
      {
        id: "assistant-1",
        kind: "assistant_text",
        text: "Visible text",
        timestamp: new Date().toISOString(),
      },
    ])

    expect(countRowWrappers(html)).toBe(1)
    expect(html).toContain("Visible text")
  })

  test("keeps tool-group row ids stable when the grouped run grows", () => {
    const latestToolIds = NO_LATEST_TOOL_IDS
    const initialRows = buildResolvedTranscriptRows([
      createToolMessage("tool-1"),
      createToolMessage("tool-2"),
    ], {
      isLoading: true,
      latestToolIds,
    })
    const updatedRows = buildResolvedTranscriptRows([
      createToolMessage("tool-1"),
      createToolMessage("tool-2"),
      createToolMessage("tool-3"),
    ], {
      isLoading: true,
      latestToolIds,
    })

    expect(initialRows).toHaveLength(1)
    expect(updatedRows).toHaveLength(1)
    expect(initialRows[0]?.kind).toBe("tool-group")
    expect(updatedRows[0]?.kind).toBe("tool-group")
    expect(initialRows[0]?.id).toBe("tool-group:tool-1")
    expect(updatedRows[0]?.id).toBe("tool-group:tool-1")
  })

  test("groups collapsible tools across hidden context window updates", () => {
    const rows = buildResolvedTranscriptRows([
      createToolMessage("tool-1"),
      {
        id: "context-window-1",
        kind: "context_window_updated",
        usage: { usedTokens: 100, maxTokens: 1000, compactsAutomatically: false },
        timestamp: new Date().toISOString(),
      },
      createToolMessage("tool-2"),
    ], {
      isLoading: true,
      latestToolIds: NO_LATEST_TOOL_IDS,
    })

    expect(rows).toHaveLength(1)
    expect(rows[0]?.kind).toBe("tool-group")
    if (rows[0]?.kind !== "tool-group") throw new Error("unexpected row kind")
    expect(rows[0].messages.map((message) => message.id)).toEqual(["tool-1", "tool-2"])
  })

  test("groups collapsible tools across hidden non-final status rows", () => {
    const rows = buildResolvedTranscriptRows([
      createToolMessage("tool-1"),
      {
        id: "status-1",
        kind: "status",
        status: "working",
        timestamp: new Date().toISOString(),
      },
      createToolMessage("tool-2"),
      {
        id: "status-2",
        kind: "status",
        status: "done",
        timestamp: new Date().toISOString(),
      },
    ], {
      isLoading: true,
      latestToolIds: NO_LATEST_TOOL_IDS,
    })

    expect(rows).toHaveLength(2)
    expect(rows[0]?.kind).toBe("tool-group")
    if (rows[0]?.kind !== "tool-group") throw new Error("unexpected row kind")
    expect(rows[0].messages.map((message) => message.id)).toEqual(["tool-1", "tool-2"])
    expect(rows[1]?.kind).toBe("single")
  })

  test("groups collapsible tools across hidden short result rows", () => {
    const rows = buildResolvedTranscriptRows([
      createToolMessage("tool-1"),
      {
        id: "result-short-1",
        kind: "result",
        success: true,
        cancelled: false,
        result: "Done",
        durationMs: 1000,
        timestamp: new Date().toISOString(),
      },
      createToolMessage("tool-2"),
    ], {
      isLoading: true,
      latestToolIds: NO_LATEST_TOOL_IDS,
    })

    expect(rows).toHaveLength(1)
    expect(rows[0]?.kind).toBe("tool-group")
    if (rows[0]?.kind !== "tool-group") throw new Error("unexpected row kind")
    expect(rows[0].messages.map((message) => message.id)).toEqual(["tool-1", "tool-2"])
  })

  test("regression: a failed tool call between successful ones stays on its own row instead of being counted into the folded group", () => {
    const failed: HydratedTranscriptMessage = {
      id: "tool-2",
      kind: "tool",
      toolKind: "bash",
      toolName: "Bash",
      toolId: "tool-2",
      input: { command: "echo tool-2", description: "Run tool-2" },
      result: "exit 1",
      isError: true,
      timestamp: new Date().toISOString(),
    }
    const rows = buildResolvedTranscriptRows([
      createToolMessage("tool-1"),
      failed,
      createToolMessage("tool-3"),
    ], {
      isLoading: false,
      latestToolIds: NO_LATEST_TOOL_IDS,
    })

    expect(rows.map((row) => row.kind)).toEqual(["single", "single", "single"])
    expect(rows[1]?.id).toBe("tool-2")
  })

  test("keeps offer_download out of an adjacent collapsible tool group", () => {
    const rows = buildResolvedTranscriptRows([
      createToolMessage("tool-1"),
      createOfferDownloadMessage("offer-1"),
    ], {
      isLoading: false,
      latestToolIds: NO_LATEST_TOOL_IDS,
    })

    expect(rows).toHaveLength(2)
    expect(rows[0]?.kind).toBe("single")
    expect(rows[1]?.kind).toBe("single")
    if (rows[1]?.kind !== "single") throw new Error("unexpected row kind")
    expect(rows[1].message.id).toBe("offer-1")
  })

  test("renders the offer_download card even when sandwiched between tool calls", () => {
    const html = renderTranscript([
      createToolMessage("tool-1"),
      createOfferDownloadMessage("offer-1"),
      createToolMessage("tool-2"),
    ])

    expect(html).toContain("offer-download-link")
  })

  test("does not group collapsible tools across visible transcript rows", () => {
    const rows = buildResolvedTranscriptRows([
      createToolMessage("tool-1"),
      {
        id: "assistant-1",
        kind: "assistant_text",
        text: "Visible text",
        timestamp: new Date().toISOString(),
      },
      createToolMessage("tool-2"),
    ], {
      isLoading: true,
      latestToolIds: NO_LATEST_TOOL_IDS,
    })

    expect(rows).toHaveLength(3)
    expect(rows[0]?.kind).toBe("single")
    expect(rows[1]?.kind).toBe("single")
    expect(rows[2]?.kind).toBe("single")
  })

  test("renders grouped tools as expanded across rerenders while streaming when controlled", () => {
    const initialHtml = renderToStaticMarkup(
      <CollapsedToolGroup
        messages={[
          createToolMessage("tool-1"),
          createToolMessage("tool-2"),
        ]}
        isLoading
        expanded
        onExpandedChange={() => undefined}
      />
    )

    const updatedHtml = renderToStaticMarkup(
      <CollapsedToolGroup
        messages={[
          createToolMessage("tool-1"),
          createToolMessage("tool-2"),
          createToolMessage("tool-3"),
        ]}
        isLoading
        expanded
        onExpandedChange={() => undefined}
      />
    )

    expect(initialHtml).toContain("Run tool-1")
    expect(initialHtml).toContain("Run tool-2")
    expect(updatedHtml).toContain("Run tool-1")
    expect(updatedHtml).toContain("Run tool-2")
    expect(updatedHtml).toContain("Run tool-3")
  })

  test("reuses unchanged single row objects across streaming updates", () => {
    const latestToolIds = NO_LATEST_TOOL_IDS
    const previousRows = buildResolvedTranscriptRows([
      {
        id: "user-1",
        kind: "user_prompt",
        content: "Hello",
        timestamp: new Date().toISOString(),
      },
      {
        id: "assistant-1",
        kind: "assistant_text",
        text: "Response",
        timestamp: new Date().toISOString(),
      },
    ], {
      isLoading: true,
      latestToolIds,
    })
    const previousState: StableResolvedTranscriptRowsState = {
      byId: new Map(previousRows.map((row) => [row.id, row])),
      result: previousRows,
    }
    const nextRows = buildResolvedTranscriptRows([
      {
        id: "user-1",
        kind: "user_prompt",
        content: "Hello",
        timestamp: new Date().toISOString(),
      },
      {
        id: "assistant-1",
        kind: "assistant_text",
        text: "Response",
        timestamp: new Date().toISOString(),
      },
      createToolMessage("tool-1"),
    ], {
      isLoading: true,
      latestToolIds,
    })

    const stableState = computeStableResolvedTranscriptRows(nextRows, previousState)

    expect(stableState.result[0]).toBe(previousRows[0])
  })

  test("replaces a user row when attachment content changes", () => {
    const latestToolIds = NO_LATEST_TOOL_IDS
    const previousRows = buildResolvedTranscriptRows([
      {
        id: "user-attachment",
        kind: "user_prompt",
        content: "Check this",
        attachments: [{
          id: "file-1",
          kind: "file",
          displayName: "spec-a.pdf",
          absolutePath: "/tmp/spec-a.pdf",
          relativePath: "./spec-a.pdf",
          contentUrl: "/files/spec-a.pdf",
          mimeType: "application/pdf",
          size: 10,
        }],
        timestamp: new Date().toISOString(),
      },
    ], {
      isLoading: false,
      latestToolIds,
    })
    const previousState: StableResolvedTranscriptRowsState = {
      byId: new Map(previousRows.map((row) => [row.id, row])),
      result: previousRows,
    }
    const nextRows = buildResolvedTranscriptRows([
      {
        id: "user-attachment",
        kind: "user_prompt",
        content: "Check this",
        attachments: [{
          id: "file-1",
          kind: "file",
          displayName: "spec-b.pdf",
          absolutePath: "/tmp/spec-b.pdf",
          relativePath: "./spec-b.pdf",
          contentUrl: "/files/spec-b.pdf",
          mimeType: "application/pdf",
          size: 10,
        }],
        timestamp: new Date().toISOString(),
      },
    ], {
      isLoading: false,
      latestToolIds,
    })

    const stableState = computeStableResolvedTranscriptRows(nextRows, previousState)

    expect(stableState.result[0]).not.toBe(previousRows[0])
  })

  test("reuses unchanged tool-group rows across grouped run growth elsewhere", () => {
    const latestToolIds = NO_LATEST_TOOL_IDS
    const toolMsg1 = createToolMessage("tool-1")
    const toolMsg2 = createToolMessage("tool-2")
    const assistantMsg = {
      id: "assistant-1",
      kind: "assistant_text" as const,
      text: "Done",
      timestamp: new Date().toISOString(),
    }
    const previousRows = buildResolvedTranscriptRows([toolMsg1, toolMsg2, assistantMsg], {
      isLoading: true,
      latestToolIds,
    })
    const previousState: StableResolvedTranscriptRowsState = {
      byId: new Map(previousRows.map((row) => [row.id, row])),
      result: previousRows,
    }
    const nextRows = buildResolvedTranscriptRows([toolMsg1, toolMsg2, assistantMsg, createToolMessage("tool-3")], {
      isLoading: true,
      latestToolIds,
    })

    const stableState = computeStableResolvedTranscriptRows(nextRows, previousState)

    expect(stableState.result[0]).toBe(previousRows[0])
  })
})

function makeUserPrompt(id: string, content = "@agent/alpha"): HydratedTranscriptMessage {
  return {
    id,
    kind: "user_prompt",
    content,
    timestamp: new Date().toISOString(),
  }
}

function makeAssistantText(id: string, text: string): HydratedTranscriptMessage {
  return {
    id,
    kind: "assistant_text",
    text,
    timestamp: new Date().toISOString(),
  } as unknown as HydratedTranscriptMessage
}

function makeDelegateTool(toolId: string, subagentId = "sa-1"): HydratedTranscriptMessage {
  return {
    id: toolId,
    kind: "tool",
    toolKind: "mcp_generic",
    toolName: "mcp__kanna__delegate_subagent",
    toolId,
    input: { server: "kanna", tool: "delegate_subagent", payload: { subagent_id: subagentId, prompt: "go" } },
    timestamp: new Date().toISOString(),
  } as unknown as HydratedTranscriptMessage
}

function makeRun(over: Partial<SubagentRunSummary> & { runId: string; parentUserMessageId: string }): SubagentRunSummary {
  return {
    chatId: "c1",
    subagentId: "sa-1",
    subagentName: "alpha",
    label: null,
    provider: "claude",
    model: "claude-opus-4-7",
    status: "completed",
    parentRunId: null,
    depth: 0,
    startedAt: 1,
    finishedAt: 2,
    finalText: "done",
    error: null,
    usage: null,
    entryCount: 0,
    recentEntries: [],
    pendingTool: null,
    ...over,
  }
}

function renderTranscriptWithRuns(
  messages: HydratedTranscriptMessage[],
  subagentRuns: Record<string, SubagentRunSummary>,
) {
  const delegateCalls = extractDelegateCalls(messages)
  const topLevelRuns = Object.values(subagentRuns).filter((r) => r.parentRunId === null)
  const { matched: runsByDelegateToolId } = matchRunsToDelegateCalls(delegateCalls, topLevelRuns)

  const childrenByParentRunId = new Map<string, SubagentRunSummary[]>()
  for (const run of Object.values(subagentRuns)) {
    if (run.parentRunId === null) continue
    const list = childrenByParentRunId.get(run.parentRunId) ?? []
    list.push(run)
    childrenByParentRunId.set(run.parentRunId, list)
  }

  function renderRunTree(run: SubagentRunSummary, depth: number): React.ReactNode {
    const children = childrenByParentRunId.get(run.runId) ?? []
    return (
      <React.Fragment key={run.runId}>
        <SubagentMessage run={run} indentDepth={depth} localPath="" suppressPendingTool />
        {children.map((child) => renderRunTree(child, depth + 1))}
      </React.Fragment>
    )
  }

  const rows = buildResolvedTranscriptRows(messages, {
    isLoading: false,
    latestToolIds: NO_LATEST_TOOL_IDS,
  })

  return renderToStaticMarkup(
    <TranscriptActionsProvider value={DEFAULT_ACTIONS}>
      {rows.map((row) => {
        const delegateToolId = row.kind === "single"
          && row.message.kind === "tool"
          && row.message.toolName === DELEGATE_SUBAGENT_TOOL_NAME
          ? row.message.toolId
          : null
        const run = delegateToolId != null ? runsByDelegateToolId.get(delegateToolId) : null
        return (
          <div key={row.id} data-transcript-row-id={row.id}>
            <KannaTranscriptRow row={row} />
            {run ? renderRunTree(run, 0) : null}
          </div>
        )
      })}
    </TranscriptActionsProvider>
  )
}

function renderWithOutcome(messages: HydratedTranscriptMessage[]) {
  const rows = buildResolvedTranscriptRows(messages, { isLoading: false, latestToolIds: getLatestToolIds(messages) })
  return renderToStaticMarkup(
    <TranscriptActionsProvider value={{ ...DEFAULT_ACTIONS, onViewChanges: NOOP }}>
      {rows.map((row) => <KannaTranscriptRow key={row.id} row={row} />)}
    </TranscriptActionsProvider>
  )
}

function turnResult(id: string, success: boolean): HydratedTranscriptMessage {
  return { id, kind: "result", success, cancelled: false, result: success ? "Done" : "Failed", durationMs: 2_000, timestamp: new Date().toISOString() }
}

function editCall(id: string, outcome: { result?: string; isError?: boolean }): HydratedTranscriptMessage {
  return {
    id,
    kind: "tool",
    toolKind: "edit_file",
    toolName: "Edit",
    toolId: id,
    input: { filePath: "src/Sidebar.tsx", oldString: "a", newString: "b" },
    ...outcome,
    timestamp: new Date().toISOString(),
  }
}

const EDIT = editCall("edit-1", { result: "The file src/Sidebar.tsx has been updated." })

function prompt(id: string): HydratedTranscriptMessage {
  return { id, kind: "user_prompt", content: "Next step", timestamp: new Date().toISOString() }
}

const PROMPT = prompt("prompt-2")

describe("the outcome of the latest turn", () => {
  test("a last turn that succeeded after editing a file shows Completed and View changes", () => {
    const html = renderWithOutcome([EDIT, turnResult("result-1", true)])
    expect(html).toContain('data-turn-outcome="completed"')
    expect(html).toContain("View changes")
  })

  test("a last turn that succeeded without touching a file shows Completed but no View changes", () => {
    const html = renderWithOutcome([createToolMessage("bash-1"), turnResult("result-1", true)])
    expect(html).toContain('data-turn-outcome="completed"')
    expect(html).not.toContain("View changes")
  })

  test("regression: a failed turn, or a success followed by a new prompt, is never shown as Completed", () => {
    expect(renderWithOutcome([EDIT, turnResult("result-1", false)])).not.toContain('data-turn-outcome="completed"')
    expect(renderWithOutcome([EDIT, turnResult("result-1", true), PROMPT])).not.toContain('data-turn-outcome="completed"')
  })

  test("only the latest successful turn gets the outcome card, and an earlier turn's edits do not count", () => {
    const html = renderWithOutcome([EDIT, turnResult("result-1", true), PROMPT, createToolMessage("bash-2"), turnResult("result-2", true)])
    expect(html.split('data-turn-outcome="completed"').length - 1).toBe(1)
    expect(html).not.toContain("View changes")
  })

  test("regression: an edit that failed, was denied or never returned does not offer View changes", () => {
    for (const edit of [
      editCall("edit-error", { result: "String to replace not found in file.", isError: true }),
      editCall("edit-denied", { result: "The user denied this tool use.", isError: true }),
      editCall("edit-pending", {}),
    ]) {
      const html = renderWithOutcome([prompt("prompt-1"), edit, turnResult("result-1", true)])
      expect(html).toContain('data-turn-outcome="completed"')
      expect(html).not.toContain("View changes")
    }
  })

  test("regression: an edit from an earlier turn that was cut off before its result does not count for the next turn", () => {
    const html = renderWithOutcome([prompt("prompt-1"), EDIT, prompt("prompt-2"), createToolMessage("bash-2"), turnResult("result-2", true)])
    expect(html).toContain('data-turn-outcome="completed"')
    expect(html).not.toContain("View changes")
  })

  test("a cancelled last turn shows no outcome card even when it edited a file", () => {
    const cancelled: HydratedTranscriptMessage = { id: "result-1", kind: "result", success: true, cancelled: true, result: "Cancelled", durationMs: 2_000, timestamp: new Date().toISOString() }
    expect(renderWithOutcome([prompt("prompt-1"), EDIT, cancelled])).not.toContain('data-turn-outcome="completed"')
  })
})

describe("KannaTranscript subagent runs", () => {
  test("renders subagent run row anchored after the delegate tool call, not the user prompt", () => {
    const html = renderTranscriptWithRuns(
      [makeUserPrompt("u1"), makeAssistantText("a1", "BEFORE_DELEGATE_MARKER"), makeDelegateTool("d1", "sa-1")],
      { r1: makeRun({ runId: "r1", parentUserMessageId: "u1", subagentId: "sa-1" }) },
    )
    expect(html).toContain("data-testid=\"subagent-message:r1\"")
    expect(html.indexOf("data-testid=\"subagent-message:r1\"")).toBeGreaterThan(
      html.indexOf("BEFORE_DELEGATE_MARKER"),
    )
  })

  test("renders chained runs indented under parent", () => {
    const html = renderTranscriptWithRuns(
      [makeUserPrompt("u1"), makeDelegateTool("d1", "sa-1")],
      {
        r1: makeRun({ runId: "r1", parentUserMessageId: "u1", subagentId: "sa-1", finalText: "@agent/beta" }),
        r2: makeRun({
          runId: "r2",
          parentUserMessageId: "u1",
          parentRunId: "r1",
          depth: 1,
          subagentId: "sa-2",
          subagentName: "beta",
          finalText: "child",
        }),
      },
    )
    expect(html).toContain("data-testid=\"subagent-message:r2\"")
    expect(html).toContain("margin-left:24px")
  })

  test("renders error card for failed run", () => {
    const html = renderTranscriptWithRuns(
      [makeUserPrompt("u1"), makeDelegateTool("d1", "sa-1")],
      {
        r1: makeRun({
          runId: "r1",
          parentUserMessageId: "u1",
          subagentId: "sa-1",
          status: "failed",
          finalText: null,
          error: { code: "TIMEOUT", message: "took too long" },
        }),
      },
    )
    expect(html).toContain("data-testid=\"subagent-error:r1\"")
  })

  test("anchors each delegate to its own run by subagent_id and sequence", () => {
    const html = renderTranscriptWithRuns(
      [
        makeUserPrompt("u1"),
        makeDelegateTool("d1", "sa-1"),
        makeAssistantText("a1", "BETWEEN_DELEGATES_MARKER"),
        makeDelegateTool("d2", "sa-2"),
      ],
      {
        r1: makeRun({ runId: "r1", parentUserMessageId: "u1", subagentId: "sa-1", startedAt: 1 }),
        r2: makeRun({ runId: "r2", parentUserMessageId: "u1", subagentId: "sa-2", startedAt: 2 }),
      },
    )
    expect(html.indexOf("data-testid=\"subagent-message:r1\"")).toBeLessThan(
      html.indexOf("BETWEEN_DELEGATES_MARKER"),
    )
    expect(html.indexOf("data-testid=\"subagent-message:r2\"")).toBeGreaterThan(
      html.indexOf("BETWEEN_DELEGATES_MARKER"),
    )
  })

  function createPreviewFileMessage(id: string): HydratedPreviewFileToolCall {
    return {
      id,
      kind: "tool",
      toolKind: "preview_file",
      toolName: "mcp__kanna__preview_file",
      toolId: id,
      input: { path: "spec.md" },
      timestamp: new Date().toISOString(),
      rawResult: undefined,
      isError: false,
      result: {
        contentUrl: "/api/local-file?path=%2Ftmp%2Fspec.md",
        relativePath: "spec.md",
        fileName: "spec.md",
        displayName: "spec.md",
        size: 512,
        mimeType: "text/markdown; charset=utf-8",
      },
    }
  }

  test("preview_file message sandwiched between bash calls is NOT collapsed into a tool group", () => {
    const messages = [
      createToolMessage("bash-1"),
      createPreviewFileMessage("preview-1"),
      createToolMessage("bash-2"),
    ]
    const html = renderTranscript(messages as HydratedTranscriptMessage[])
    expect(html).toContain('data-testid="preview-file-card"')
    expect(html).not.toContain("tool calls")
  })

  test("preview_file with no result renders nothing (guard in PreviewFileMessage)", () => {
    const noResult: HydratedPreviewFileToolCall = {
      id: "pf-no-result",
      kind: "tool",
      toolKind: "preview_file",
      toolName: "mcp__kanna__preview_file",
      toolId: "pf-no-result",
      input: { path: "spec.md" },
      timestamp: new Date().toISOString(),
      rawResult: undefined,
      isError: false,
      result: undefined,
    }
    const html = renderTranscript([noResult as HydratedTranscriptMessage])
    expect(html).not.toContain('data-testid="preview-file-card"')
  })
})
