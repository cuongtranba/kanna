import { describe, expect, test } from "vite-plus/test"
import { processTranscriptMessages } from "#client/lib/parseTranscript.ts"
import { getLatestToolIds } from "#client/app/derived.ts"
import type { TranscriptEntry } from "#shared/types.ts"

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

function entry(partial: DistributiveOmit<TranscriptEntry, "_id" | "createdAt">): TranscriptEntry {
  return {
    _id: crypto.randomUUID(),
    createdAt: Date.now(),
    ...partial,
  } as TranscriptEntry
}

describe("processTranscriptMessages", () => {
  test("hydrates tool results onto prior tool calls", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: {
          kind: "tool",
          toolKind: "bash",
          toolName: "Bash",
          toolId: "tool-1",
          input: { command: "pwd" },
        },
      }),
      entry({
        kind: "tool_result",
        toolId: "tool-1",
        content: "/Users/jake/Projects/kanna\n",
      }),
    ])

    expect(messages).toHaveLength(1)
    expect(messages[0]?.kind).toBe("tool")
    if (messages[0]?.kind !== "tool") throw new Error("unexpected message")
    expect(messages[0].result).toBe("/Users/jake/Projects/kanna\n")
  })

  test("hydrates ask-user-question results with typed answers", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: {
          kind: "tool",
          toolKind: "ask_user_question",
          toolName: "AskUserQuestion",
          toolId: "tool-2",
          input: {
            questions: [{ question: "Provider?" }],
          },
        },
      }),
      entry({
        kind: "tool_result",
        toolId: "tool-2",
        content: { answers: { "Provider?": ["Codex"] } },
      }),
    ])

    expect(messages[0]?.kind).toBe("tool")
    if (messages[0]?.kind !== "tool") throw new Error("unexpected message")
    expect(messages[0].result).toEqual({ answers: { "Provider?": ["Codex"] } })
  })

  test("hydrates the Agent subagent toolUseResult sidecar from debugRaw", () => {
    const debugRaw = JSON.stringify({
      type: "user",
      message: { role: "user", content: [{ type: "tool_result", tool_use_id: "tool-agent", content: "done" }] },
      toolUseResult: {
        agentId: "a1a2af9cbe422f9b3",
        agentType: "general-purpose",
        status: "completed",
        totalTokens: 17263,
        totalDurationMs: 12700,
        totalToolUseCount: 1,
        toolStats: { readCount: 1, searchCount: 0, bashCount: 0, editFileCount: 0, linesAdded: 0, linesRemoved: 0, otherToolCount: 0 },
        content: "final reply",
      },
    })
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: { kind: "tool", toolKind: "subagent_task", toolName: "Agent", toolId: "tool-agent", input: { subagentType: "general-purpose" } },
      }),
      entry({ kind: "tool_result", toolId: "tool-agent", content: "done", debugRaw }),
    ])

    expect(messages[0]?.kind).toBe("tool")
    if (messages[0]?.kind !== "tool" || messages[0].toolKind !== "subagent_task") throw new Error("unexpected message")
    const r = messages[0].result
    expect(r?.agentType).toBe("general-purpose")
    expect(r?.totalTokens).toBe(17263)
    expect(r?.totalDurationMs).toBe(12700)
    expect(r?.status).toBe("completed")
    expect(r?.toolStats?.readCount).toBe(1)
    expect(r?.content).toBe("final reply")
  })

  test("hydrates the live tool_use_result sidecar of an Agent call, including its resolved model", () => {
    const debugRaw = JSON.stringify({
      type: "user",
      message: { role: "user", content: [{ type: "tool_result", tool_use_id: "tool-agent3", content: "done" }] },
      tool_use_result: { status: "completed", resolvedModel: "claude-opus-5-5[1m]" },
    })
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: { kind: "tool", toolKind: "subagent_task", toolName: "Agent", toolId: "tool-agent3", input: { subagentType: "general-purpose" } },
      }),
      entry({ kind: "tool_result", toolId: "tool-agent3", content: "done", debugRaw }),
    ])

    if (messages[0]?.kind !== "tool" || messages[0].toolKind !== "subagent_task") throw new Error("unexpected message")
    expect(messages[0].result?.status).toBe("completed")
    expect(messages[0].result?.resolvedModel).toBe("claude-opus-5-5[1m]")
  })

  test("a running subagent called without a model shows the model its own messages report", () => {
    const nestedDebugRaw = JSON.stringify({
      type: "assistant",
      parent_tool_use_id: "tool-agent4",
      message: { role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "looking" }] },
    })
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: { kind: "tool", toolKind: "subagent_task", toolName: "Agent", toolId: "tool-agent4", input: { subagentType: "brandmio-researcher" } },
      }),
      entry({ kind: "assistant_text", text: "looking", debugRaw: nestedDebugRaw }),
    ])

    if (messages[0]?.kind !== "tool" || messages[0].toolKind !== "subagent_task") throw new Error("unexpected message")
    expect(messages[0].input.model).toBe("claude-opus-5-5")
  })

  test("Agent tool with no toolUseResult sidecar leaves result undefined (fallback)", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: { kind: "tool", toolKind: "subagent_task", toolName: "Agent", toolId: "tool-agent2", input: { subagentType: "general-purpose" } },
      }),
      entry({ kind: "tool_result", toolId: "tool-agent2", content: "raw text result" }),
    ])
    expect(messages[0]?.kind).toBe("tool")
    if (messages[0]?.kind !== "tool" || messages[0].toolKind !== "subagent_task") throw new Error("unexpected message")
    expect(messages[0].result).toBeUndefined()
  })

  test("hydrates discarded prompt tool results", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: {
          kind: "tool",
          toolKind: "exit_plan_mode",
          toolName: "ExitPlanMode",
          toolId: "tool-3",
          input: {
            plan: "## Plan",
          },
        },
      }),
      entry({
        kind: "tool_result",
        toolId: "tool-3",
        content: { discarded: true },
      }),
    ])

    expect(messages[0]?.kind).toBe("tool")
    if (messages[0]?.kind !== "tool") throw new Error("unexpected message")
    expect(messages[0].result).toEqual({ discarded: true })
  })

  test("preserves attachments on hydrated user prompts", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "user_prompt",
        content: "Please inspect these.",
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
      }),
    ])

    expect(messages[0]?.kind).toBe("user_prompt")
    if (messages[0]?.kind !== "user_prompt") throw new Error("unexpected message")
    expect(messages[0].attachments).toHaveLength(1)
    expect(messages[0].attachments?.[0]?.relativePath).toBe("./.kanna/uploads/spec.pdf")
  })

  test("auto_continue_prompt entries hydrate with scheduleId", () => {
    const output = processTranscriptMessages([{
      _id: "m1",
      createdAt: 1,
      kind: "auto_continue_prompt",
      scheduleId: "s1",
    }])
    expect(output[0]?.kind).toBe("auto_continue_prompt")
    expect((output[0] as { scheduleId: string }).scheduleId).toBe("s1")
  })

  test("user_prompt carries autoContinue metadata", () => {
    const output = processTranscriptMessages([{
      _id: "m1",
      createdAt: 1,
      kind: "user_prompt",
      content: "continue",
      autoContinue: { scheduleId: "s1" },
    }])
    expect(output[0]?.kind).toBe("user_prompt")
    expect((output[0] as { autoContinue?: { scheduleId: string } }).autoContinue?.scheduleId).toBe("s1")
  })

  test("preserves context window update entries", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "context_window_updated",
        usage: {
          usedTokens: 126,
          totalProcessedTokens: 11_839,
          maxTokens: 258_400,
          compactsAutomatically: true,
        },
      }),
    ])

    expect(messages[0]?.kind).toBe("context_window_updated")
    if (messages[0]?.kind !== "context_window_updated") throw new Error("unexpected message")
    expect(messages[0].usage.maxTokens).toBe(258_400)
    expect(messages[0].usage.compactsAutomatically).toBe(true)
  })

  test("hydrates memory_loaded entry carrying its path", () => {
    const messages = processTranscriptMessages([
      entry({ kind: "memory_loaded", path: "/repo/.claude/rules/pattern_id.md" }),
    ])

    expect(messages[0]?.kind).toBe("memory_loaded")
    if (messages[0]?.kind !== "memory_loaded") throw new Error("unexpected message")
    expect(messages[0].path).toBe("/repo/.claude/rules/pattern_id.md")
  })

  test("preserves structured Claude ask-user-question results when a later echoed tool result arrives", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: {
          kind: "tool",
          toolKind: "ask_user_question",
          toolName: "AskUserQuestion",
          toolId: "tool-3",
          input: {
            questions: [{ question: "Provider?" }],
          },
        },
      }),
      entry({
        kind: "tool_result",
        toolId: "tool-3",
        content: { answers: { "Provider?": ["Codex"] } },
      }),
      entry({
        kind: "tool_result",
        toolId: "tool-3",
        content: "User has answered your questions: \"Provider?\"=\"Codex\".",
        debugRaw: JSON.stringify({
          type: "user",
          tool_use_result: {
            questions: [{ question: "Provider?" }],
            answers: { "Provider?": "Codex" },
          },
        }),
      }),
    ])

    expect(messages[0]?.kind).toBe("tool")
    if (messages[0]?.kind !== "tool") throw new Error("unexpected message")
    expect(messages[0].result).toEqual({ answers: { "Provider?": ["Codex"] } })
  })
})

describe("processTranscriptMessages — pass-through entries", () => {
  test("compact_boundary keeps compactMetadata", () => {
    const messages = processTranscriptMessages([
      entry({ kind: "compact_boundary", compactMetadata: { trigger: "auto", preTokens: 900, postTokens: 100 } }),
    ])

    const boundary = messages[0]
    if (boundary?.kind !== "compact_boundary") throw new Error("unexpected message")
    expect(boundary.compactMetadata).toEqual({ trigger: "auto", preTokens: 900, postTokens: 100 })
  })

  test("storage-only fields do not reach the hydrated message", () => {
    const messages = processTranscriptMessages([
      entry({ kind: "assistant_text", text: "hi", debugRaw: "{\"raw\":true}" }),
    ])

    expect(messages[0]).toBeDefined()
    expect(messages[0] && "debugRaw" in messages[0]).toBe(false)
    expect(messages[0] && "createdAt" in messages[0]).toBe(false)
  })

  test("an unrecognised entry kind is kept as raw json", () => {
    const messages = processTranscriptMessages([
      { _id: "x", createdAt: 0, kind: "from_the_future" } as unknown as TranscriptEntry,
    ])

    expect(messages[0]?.kind).toBe("unknown")
  })
})

describe("getLatestToolIds", () => {
  test("returns the latest unresolved special tool ids", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: {
          kind: "tool",
          toolKind: "ask_user_question",
          toolName: "AskUserQuestion",
          toolId: "tool-1",
          input: {
            questions: [{ question: "Provider?" }],
          },
        },
      }),
      entry({
        kind: "tool_call",
        tool: {
          kind: "tool",
          toolKind: "todo_write",
          toolName: "TodoWrite",
          toolId: "tool-2",
          input: {
            todos: [{ content: "Implement adapter", status: "in_progress", activeForm: "Implementing adapter" }],
          },
        },
      }),
    ])

    expect(getLatestToolIds(messages)).toEqual({
      askUserQuestion: messages[0]?.kind === "tool" ? messages[0].id : null,
      exitPlanMode: null,
      todoWrite: messages[1]?.kind === "tool" ? messages[1].id : null,
      completedTurn: null,
      openTurnChangedFiles: false,
    })
  })

  test("ignores discarded special tools when choosing the latest active id", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "tool_call",
        tool: {
          kind: "tool",
          toolKind: "ask_user_question",
          toolName: "AskUserQuestion",
          toolId: "tool-1",
          input: {
            questions: [{ question: "Provider?" }],
          },
        },
      }),
      entry({
        kind: "tool_result",
        toolId: "tool-1",
        content: { discarded: true, answers: {} },
      }),
      entry({
        kind: "tool_call",
        tool: {
          kind: "tool",
          toolKind: "exit_plan_mode",
          toolName: "ExitPlanMode",
          toolId: "tool-2",
          input: {
            plan: "## Plan",
          },
        },
      }),
      entry({
        kind: "tool_result",
        toolId: "tool-2",
        content: { discarded: true },
      }),
    ])

    expect(getLatestToolIds(messages)).toEqual({
      askUserQuestion: null,
      exitPlanMode: null,
      todoWrite: null,
      completedTurn: null,
      openTurnChangedFiles: false,
    })
  })
})

describe("processTranscriptMessages — codex failure tag", () => {
  test("carries codexErrorInfo onto the hydrated result message", () => {
    const messages = processTranscriptMessages([
      entry({
        kind: "result",
        subtype: "error",
        isError: true,
        result: "Selected model is at capacity. Please try a different model.",
        durationMs: 900,
        codexErrorInfo: "serverOverloaded",
      }),
    ])

    expect(messages).toHaveLength(1)
    if (messages[0]?.kind !== "result") throw new Error("unexpected message")
    expect(messages[0].codexErrorInfo).toBe("serverOverloaded")
  })

  test("leaves codexErrorInfo undefined when the entry carries none", () => {
    const messages = processTranscriptMessages([
      entry({ kind: "result", subtype: "error", isError: true, result: "Boom", durationMs: 900 }),
    ])

    if (messages[0]?.kind !== "result") throw new Error("unexpected message")
    expect(messages[0].codexErrorInfo).toBeUndefined()
  })

  describe("ExitPlanMode written in the same message as its plan file", () => {
    const planPath = "/Users/cuong/.claude/plans/wild-snacking-waterfall.md"
    const planWrite = (content: string) => entry({
      kind: "tool_call",
      tool: {
        kind: "tool",
        toolKind: "write_file",
        toolName: "Write",
        toolId: `write-${content}`,
        input: { filePath: planPath, content },
      },
    })
    const exitPlanMode = (toolId: string) => entry({
      kind: "tool_call",
      tool: {
        kind: "tool",
        toolKind: "exit_plan_mode",
        toolName: "ExitPlanMode",
        toolId,
        input: {},
        rawInput: {},
      },
    })
    const exitPlanModeInputs = (messages: ReturnType<typeof processTranscriptMessages>) =>
      messages.flatMap((message) => (message.kind === "tool" && message.toolKind === "exit_plan_mode" ? [message.input] : []))

    test("fills the empty plan from the plan file written just before it", () => {
      const messages = processTranscriptMessages([
        planWrite("# Fix all ten\n"),
        exitPlanMode("exit-1"),
      ])

      expect(exitPlanModeInputs(messages).map((input) => input.plan)).toEqual(["# Fix all ten\n"])
    })

    test("does not reuse an already presented plan for a later empty ExitPlanMode", () => {
      const messages = processTranscriptMessages([
        planWrite("# First plan\n"),
        exitPlanMode("exit-1"),
        exitPlanMode("exit-2"),
      ])

      expect(exitPlanModeInputs(messages).map((input) => input.plan)).toEqual(["# First plan\n", undefined])
    })
  })
})


describe("processTranscriptMessages — retracted messages", () => {
  const withdrawn: TranscriptEntry[] = [
    entry({ kind: "assistant_text", messageId: "A", text: "Running it." }),
    entry({
      kind: "tool_call",
      messageId: "A",
      tool: { kind: "tool", toolKind: "bash", toolName: "Bash", toolId: "tool-A", input: { command: "ls" } },
    }),
  ]
  const retraction = entry({ kind: "status", messageId: "B", status: "Retracted 1 earlier message", hidden: true, retractedMessageIds: ["A"] })
  const replacement = entry({ kind: "assistant_text", messageId: "B", text: "Here is the answer." })

  function visibleTexts(entries: TranscriptEntry[]) {
    return processTranscriptMessages(entries)
      .filter((message) => !message.hidden)
      .map((message) => (message.kind === "assistant_text" ? message.text : message.kind))
  }

  test("drops every entry of a superseded message, its tool call included", () => {
    expect(visibleTexts([...withdrawn, retraction, replacement])).toEqual(["Here is the answer."])
  })

  test("drops a message retracted by a refusal fallback, with the tool result that answered it", () => {
    const toolResult = entry({ kind: "tool_result", messageId: "A-result", toolId: "tool-A", content: "a.txt" })
    const fallback = entry({ kind: "status", messageId: "F", status: "Retracted 2 earlier messages", hidden: true, retractedMessageIds: ["A", "A-result"] })
    expect(visibleTexts([...withdrawn, toolResult, fallback, replacement])).toEqual(["Here is the answer."])
  })

  test("honours a retraction loaded on a newer history page than the message it retracts", () => {
    const olderPage = [entry({ kind: "user_prompt", content: "go" }), ...withdrawn]
    const newerPage = [retraction, replacement]
    expect(visibleTexts([...olderPage, ...newerPage])).toEqual(["user_prompt", "Here is the answer."])
  })

  test("ignores a retraction of an unknown message", () => {
    const unknown = entry({ kind: "status", status: "Retracted 1 earlier message", hidden: true, retractedMessageIds: ["Z"] })
    expect(visibleTexts([replacement, unknown])).toEqual(["Here is the answer."])
  })
})
