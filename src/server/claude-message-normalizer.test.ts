import { describe, expect, test } from "vite-plus/test"
import {
  getClaudeAssistantMessageUsageId,
  normalizeClaudeStreamMessage,
  normalizeToolContent,
  type ClaudeRawSdkMessage,
} from "#server/claude-message-normalizer.ts"
import type { CompactBoundaryEntry } from "#shared/transcript-types.ts"


describe("getClaudeAssistantMessageUsageId", () => {
  test("returns uuid when present on message", () => {
    const msg: ClaudeRawSdkMessage = { uuid: "msg-uuid-123", type: "assistant" }
    expect(getClaudeAssistantMessageUsageId(msg)).toBe("msg-uuid-123")
  })

  test("returns message.id when uuid is absent", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "assistant",
      message: { id: "inner-id-456", content: [] },
    }
    expect(getClaudeAssistantMessageUsageId(msg)).toBe("inner-id-456")
  })

  test("returns null when neither uuid nor message.id are present", () => {
    const msg: ClaudeRawSdkMessage = { type: "user" }
    expect(getClaudeAssistantMessageUsageId(msg)).toBeNull()
  })

  test("prefers message.id over uuid when both are present", () => {
    const msg: ClaudeRawSdkMessage = {
      uuid: "outer",
      type: "assistant",
      message: { id: "inner", content: [] },
    }
    expect(getClaudeAssistantMessageUsageId(msg)).toBe("inner")
  })
})


describe("normalizeToolContent", () => {
  test("returns null for null input", () => {
    expect(normalizeToolContent(null)).toBeNull()
  })

  test("returns null for undefined input", () => {
    expect(normalizeToolContent(undefined)).toBeNull()
  })

  test("returns string unchanged", () => {
    expect(normalizeToolContent("hello")).toBe("hello")
  })

  test("returns object unchanged", () => {
    const obj = { a: 1 }
    expect(normalizeToolContent(obj)).toEqual({ a: 1 })
  })

  test("returns array unchanged", () => {
    const arr = [1, 2, 3]
    expect(normalizeToolContent(arr)).toEqual([1, 2, 3])
  })
})


describe("normalizeClaudeStreamMessage", () => {
  test("returns [] for unrecognized message type", () => {
    const msg: ClaudeRawSdkMessage = { type: "unknown_type" }
    expect(normalizeClaudeStreamMessage(msg)).toEqual([])
  })

  test("normalizes assistant text block to assistant_text entry", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "assistant",
      message: {
        role: "assistant",
        content: [{ type: "text", text: "Hello, world!" }],
      },
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe("assistant_text")
    expect((entries[0] as { text: string }).text).toBe("Hello, world!")
  })

  test("normalizes assistant tool_use block to tool_call entry", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "assistant",
      message: {
        role: "assistant",
        content: [
          { type: "tool_use", name: "Bash", id: "tool-123", input: { command: "ls" } },
        ],
      },
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe("tool_call")
    const tc = entries[0] as { tool: { toolName: string; toolId: string } }
    expect(tc.tool.toolName).toBe("Bash")
    expect(tc.tool.toolId).toBe("tool-123")
  })

  test("normalizes user tool_result block to tool_result entry", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "user",
      message: {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "tool-123", content: "output text", is_error: false },
        ],
      },
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe("tool_result")
    const tr = entries[0] as { toolId: string; content: string; isError: boolean }
    expect(tr.toolId).toBe("tool-123")
    expect(tr.content).toBe("output text")
    expect(tr.isError).toBe(false)
  })

  test("drops synthetic non-error placeholder ('No response requested.')", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "assistant",
      isApiErrorMessage: false,
      message: {
        role: "assistant",
        model: "<synthetic>",
        content: [{ type: "text", text: "No response requested." }],
      },
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(0)
  })

  test("keeps a real model's reply that reads the same as a synthetic placeholder", () => {
    const entries = normalizeClaudeStreamMessage({
      type: "assistant",
      message: {
        role: "assistant",
        model: "claude-opus-4-8",
        content: [{ type: "text", text: "No response requested." }],
      },
    })
    expect(entries.map((entry) => entry.kind)).toEqual(["assistant_text"])
  })

  test("normalizes result message to result entry", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "result",
      subtype: "success",
      is_error: false,
      duration_ms: 1200,
      result: "all good",
      total_cost_usd: 0.005,
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe("result")
    const r = entries[0] as { subtype: string; durationMs: number; result: string }
    expect(r.subtype).toBe("success")
    expect(r.durationMs).toBe(1200)
    expect(r.result).toBe("all good")
  })

  test("a session that could not start for want of the required sandbox ends as an error that says how to fix it", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "result",
      subtype: "error_during_execution",
      is_error: true,
      startup_failure_reason: "sandbox_required_unavailable",
      duration_ms: 0,
    }
    const [entry] = normalizeClaudeStreamMessage(msg)
    expect(entry).toMatchObject({ kind: "result", subtype: "error", isError: true })
    expect(entry).toMatchObject({ result: expect.stringContaining("Harness boundary") })
  })

  test("carries the SDK's startup_failure_reason onto the result entry", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "result",
      subtype: "error_during_execution",
      is_error: true,
      startup_failure_reason: "resume_target_not_found",
    }
    const [entry] = normalizeClaudeStreamMessage(msg)
    expect(entry).toMatchObject({ kind: "result", isError: true, startupFailureReason: "resume_target_not_found" })
  })

  test("a run that reaches its maxTurns bound ends as a successful result marked as cut short, not an error", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "result",
      subtype: "error_max_turns",
      is_error: true,
      duration_ms: 900,
    }
    const [entry] = normalizeClaudeStreamMessage(msg)
    expect(entry).toMatchObject({ kind: "result", subtype: "success", isError: false, reachedMaxTurns: true })
  })

  test("normalizes api_error assistant message to api_error entry", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "assistant",
      isApiErrorMessage: true,
      apiErrorStatus: 529,
      message: {
        role: "assistant",
        model: "<synthetic>",
        content: [{ type: "text", text: "API Error: 529 Overloaded" }],
      },
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe("api_error")
    const ae = entries[0] as { status: number }
    expect(ae.status).toBe(529)
    expect(entries[0]).not.toHaveProperty("apiErrorReason")
  })

  test("reads the SDK stream's snake_case api_error reason onto the api_error entry", () => {
    const sdkWireMessage = {
      type: "assistant",
      uuid: "0d38970c-7209-47c5-a3c6-d34fc1135b9f",
      message: {
        role: "assistant",
        model: "<synthetic>",
        content: [{ type: "text", text: "API Error: 400 Claude Code 2.1.272 does not support this model; version 2.1.280 or newer is required." }],
      },
      error: "invalid_request",
      request_id: "req_011CfKebXVkHUHQRupFNfFw2",
      is_api_error_message: true,
      api_error: "claude_code_version_too_old",
    }
    const msg: ClaudeRawSdkMessage = sdkWireMessage
    const [entry] = normalizeClaudeStreamMessage(msg)
    if (entry?.kind !== "api_error") throw new Error("expected api_error")
    expect(entry.status).toBe(400)
    expect(entry.apiErrorReason).toBe("claude_code_version_too_old")
  })

  test("reads the CLI transcript's camelCase apiError reason onto the api_error entry", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "assistant",
      isApiErrorMessage: true,
      apiErrorStatus: 400,
      apiError: "claude_code_version_too_old",
      message: {
        role: "assistant",
        model: "<synthetic>",
        content: [{ type: "text", text: "API Error: 400 Claude Code 2.1.272 does not support this model." }],
      },
    }
    const [entry] = normalizeClaudeStreamMessage(msg)
    if (entry?.kind !== "api_error") throw new Error("expected api_error")
    expect(entry.status).toBe(400)
    expect(entry.apiErrorReason).toBe("claude_code_version_too_old")
  })

  test("normalizes cancelled result to interrupted entry", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "result",
      subtype: "cancelled",
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe("interrupted")
  })

  test("normalizes system_init message with tools and agents", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "system",
      subtype: "init",
      model: "claude-opus-4-5",
      tools: ["Bash", "Read"],
      agents: ["my-agent"],
      slash_commands: ["help", "._internal"],
      mcp_servers: [],
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(1)
    expect(entries[0].kind).toBe("system_init")
    const si = entries[0] as { model: string; tools: string[]; agents: string[]; slashCommands: string[] }
    expect(si.model).toBe("claude-opus-4-5")
    expect(si.tools).toEqual(["Bash", "Read"])
    expect(si.agents).toEqual(["my-agent"])
    expect(si.slashCommands).toEqual(["help"])
  })
})


describe("normalizeClaudeStreamMessage background_tasks_changed", () => {
  test("produces hidden status entry with REPLACE snapshot of task ids", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "system",
      subtype: "background_tasks_changed",
      tasks: [
        { task_id: "a6de6ce841521b5df", task_type: "local_agent", description: "Task 3 implementer" },
        { task_id: "bsh42", task_type: "local_bash", description: "test watcher" },
      ],
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(1)
    const entry = entries[0] as { kind: string; hidden?: boolean; backgroundTaskIdsSnapshot?: string[] }
    expect(entry.kind).toBe("status")
    expect(entry.hidden).toBe(true)
    expect(entry.backgroundTaskIdsSnapshot).toEqual(["a6de6ce841521b5df", "bsh42"])
  })

  test("empty tasks list produces empty snapshot (clears the guard)", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "system",
      subtype: "background_tasks_changed",
      tasks: [],
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect(entries).toHaveLength(1)
    expect((entries[0] as { backgroundTaskIdsSnapshot?: string[] }).backgroundTaskIdsSnapshot).toEqual([])
  })

  test("excludes in_process_teammate tasks (long-lived by design, would pin the session)", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "system",
      subtype: "background_tasks_changed",
      tasks: [
        { task_id: "tm1", task_type: "in_process_teammate", description: "teammate" },
        { task_id: "a99", task_type: "local_agent", description: "worker" },
      ],
    }
    const entries = normalizeClaudeStreamMessage(msg)
    expect((entries[0] as { backgroundTaskIdsSnapshot?: string[] }).backgroundTaskIdsSnapshot).toEqual(["a99"])
  })

  test("malformed tasks entries are skipped, missing tasks field yields empty snapshot", () => {
    const malformed: ClaudeRawSdkMessage = {
      type: "system",
      subtype: "background_tasks_changed",
      tasks: [{ description: "no id" } as never, { task_id: "ok1", task_type: "local_agent", description: "" }],
    }
    expect(
      (normalizeClaudeStreamMessage(malformed)[0] as { backgroundTaskIdsSnapshot?: string[] }).backgroundTaskIdsSnapshot,
    ).toEqual(["ok1"])

    const missing: ClaudeRawSdkMessage = { type: "system", subtype: "background_tasks_changed" }
    expect(
      (normalizeClaudeStreamMessage(missing)[0] as { backgroundTaskIdsSnapshot?: string[] }).backgroundTaskIdsSnapshot,
    ).toEqual([])
  })

  test("snapshot carries per-task metadata (taskType + description) for the UI", () => {
    const msg: ClaudeRawSdkMessage = {
      type: "system",
      subtype: "background_tasks_changed",
      tasks: [
        { task_id: "a6de6ce841521b5df", task_type: "local_agent", description: "Task 3 implementer" },
        { task_id: "bsh42", task_type: "local_bash", description: "" },
        { task_id: "tm1", task_type: "in_process_teammate", description: "teammate" },
      ],
    }
    const entry = normalizeClaudeStreamMessage(msg)[0] as {
      backgroundTasksSnapshot?: { id: string; taskType: string | null; description: string | null }[]
    }
    expect(entry.backgroundTasksSnapshot).toEqual([
      { id: "a6de6ce841521b5df", taskType: "local_agent", description: "Task 3 implementer" },
      { id: "bsh42", taskType: "local_bash", description: null },
    ])
  })
})

describe("normalizeClaudeStreamMessage compact_boundary", () => {
  const boundary = (msg: ClaudeRawSdkMessage): CompactBoundaryEntry =>
    normalizeClaudeStreamMessage(msg)[0] as CompactBoundaryEntry

  test("reads the SDK stream's snake_case compact_metadata", () => {
    const entry = boundary({
      type: "system",
      subtype: "compact_boundary",
      compact_metadata: { trigger: "auto", pre_tokens: 206978, post_tokens: 7509, duration_ms: 143806 },
    })
    expect(entry.kind).toBe("compact_boundary")
    expect(entry.compactMetadata).toEqual({
      trigger: "auto",
      preTokens: 206978,
      postTokens: 7509,
      durationMs: 143806,
    })
  })

  test("reads the CLI transcript's camelCase compactMetadata", () => {
    const entry = boundary({
      type: "system",
      subtype: "compact_boundary",
      compactMetadata: { trigger: "manual", preTokens: 186796, postTokens: 12602, durationMs: 165736 },
    })
    expect(entry.compactMetadata).toEqual({
      trigger: "manual",
      preTokens: 186796,
      postTokens: 12602,
      durationMs: 165736,
    })
  })

  test("omits the field entirely when the message carries no metadata", () => {
    const entry = boundary({ type: "system", subtype: "compact_boundary" })
    expect(entry.kind).toBe("compact_boundary")
    expect(entry.compactMetadata).toBeUndefined()
  })

  test("an unrecognized trigger is dropped rather than passed through", () => {
    const entry = boundary({
      type: "system",
      subtype: "compact_boundary",
      compact_metadata: { trigger: "sideways", pre_tokens: 10 },
    })
    expect(entry.compactMetadata).toEqual({ preTokens: 10 })
  })

  test("non-numeric token counts are omitted, never coerced to zero", () => {
    const entry = boundary({
      type: "system",
      subtype: "compact_boundary",
      compact_metadata: { trigger: "auto", pre_tokens: "206978", post_tokens: null },
    })
    expect(entry.compactMetadata).toEqual({ trigger: "auto" })
  })
})

describe("normalizeClaudeStreamMessage SDK warnings", () => {
  function statusEntriesOf(message: ClaudeRawSdkMessage) {
    return normalizeClaudeStreamMessage(message).map((entry) => {
      if (entry.kind !== "status") throw new Error(`expected a status entry, got ${entry.kind}`)
      return entry
    })
  }

  test("an informational warning yields one persistent status carrying its content", () => {
    const entries = statusEntriesOf({
      type: "system",
      subtype: "informational",
      level: "warning",
      content: "Settings file .claude/settings.json is not in effect: invalid JSON",
      uuid: "11111111-1111-4111-8111-111111111111",
      session_id: "s",
    })
    expect(entries).toHaveLength(1)
    expect(entries[0].status).toBe("Settings file .claude/settings.json is not in effect: invalid JSON")
    expect(entries[0].persistent).toBe(true)
    expect(entries[0].debugRaw).toBeDefined()
  })

  test("an informational suggestion is shown too", () => {
    const entries = statusEntriesOf({ type: "system", subtype: "informational", level: "suggestion", content: "Try /compact" })
    expect(entries).toHaveLength(1)
    expect(entries[0].persistent).toBe(true)
  })

  test("informational info and notice lines stay out of the transcript", () => {
    expect(normalizeClaudeStreamMessage({ type: "system", subtype: "informational", level: "info", content: "progress" })).toEqual([])
    expect(normalizeClaudeStreamMessage({ type: "system", subtype: "informational", level: "notice", content: "gray" })).toEqual([])
  })

  test("an informational line that prevents continuation is shown whatever its level", () => {
    const entries = statusEntriesOf({
      type: "system",
      subtype: "informational",
      level: "info",
      content: "Stop hook prevented continuation",
      prevent_continuation: true,
    })
    expect(entries).toHaveLength(1)
    expect(entries[0].status).toBe("Stop hook prevented continuation")
    expect(entries[0].persistent).toBe(true)
  })

  test("session_writes_lost yields one persistent status naming the error code and what was lost", () => {
    const entries = statusEntriesOf({
      type: "system",
      subtype: "session_writes_lost",
      error_code: "ENOSPC",
      lost: ["transcript"],
      uuid: "33333333-3333-4333-8333-333333333333",
      session_id: "s",
    })
    expect(entries).toHaveLength(1)
    expect(entries[0].status).toContain("ENOSPC")
    expect(entries[0].status).toContain("transcript")
    expect(entries[0].persistent).toBe(true)
  })

  test("session_writes_lost names the global config when that was lost", () => {
    const [entry] = statusEntriesOf({ type: "system", subtype: "session_writes_lost", error_code: "EDQUOT", lost: ["global_config"] })
    expect(entry.status).toContain("EDQUOT")
    expect(entry.status).toContain("~/.claude.json")
    expect(entry.status).not.toContain("transcript")
  })

  test("a plain status message is not marked persistent", () => {
    const entries = statusEntriesOf({ type: "system", subtype: "status", status: "compacting" })
    expect(entries[0].persistent).toBeUndefined()
  })
})

describe("normalizeClaudeStreamMessage api_retry", () => {
  function retryStatusOf(message: ClaudeRawSdkMessage) {
    const entries = normalizeClaudeStreamMessage(message)
    expect(entries).toHaveLength(1)
    const [entry] = entries
    if (entry.kind !== "status") throw new Error(`expected a status entry, got ${entry.kind}`)
    return entry
  }

  test("an overloaded retry yields one transient status naming the status, the delay and the attempt", () => {
    const entry = retryStatusOf({
      type: "system",
      subtype: "api_retry",
      attempt: 3,
      max_retries: 10,
      retry_delay_ms: 8000,
      error_status: 529,
      uuid: "11111111-1111-4111-8111-111111111111",
      session_id: "s",
    })
    expect(entry.status).toBe("Claude API overloaded (529), retrying in 8 s (attempt 3 of 10)")
    expect(entry.persistent).toBeUndefined()
    expect(entry.messageId).toBe("11111111-1111-4111-8111-111111111111")
    expect(entry.debugRaw).toBeDefined()
  })

  test("a retry after another HTTP status names that status", () => {
    const entry = retryStatusOf({ type: "system", subtype: "api_retry", attempt: 1, max_retries: 10, retry_delay_ms: 1500, error_status: 500 })
    expect(entry.status).toBe("Claude API error (500), retrying in 2 s (attempt 1 of 10)")
  })

  test("a retry after a connection error with no status says so", () => {
    const entry = retryStatusOf({ type: "system", subtype: "api_retry", attempt: 2, max_retries: 10, retry_delay_ms: 2000, error_status: null })
    expect(entry.status).toBe("Claude API connection error, retrying in 2 s (attempt 2 of 10)")
  })

  test("a retry after no response headers names how long it waited", () => {
    const entry = retryStatusOf({
      type: "system",
      subtype: "api_retry",
      attempt: 1,
      max_retries: 10,
      retry_delay_ms: 1000,
      error_status: null,
      no_response: { waited_ms: 90000, retry_wait_ms: 180000 },
      uuid: "22222222-2222-4222-8222-222222222222",
      session_id: "s",
    })
    expect(entry.status).toBe("Claude API sent no response after 90 s, retrying in 1 s (attempt 1 of 10)")
    expect(entry.persistent).toBeUndefined()
  })
})


describe("normalizeClaudeStreamMessage retraction", () => {
  const answer: ClaudeRawSdkMessage = {
    type: "assistant",
    uuid: "B",
    supersedes: ["A"],
    message: { content: [{ type: "text", text: "Here is the answer." }] },
  }

  test("an assistant message that supersedes earlier ones records their retraction before its own entries", () => {
    const entries = normalizeClaudeStreamMessage(answer)
    expect(entries.map((entry) => entry.kind)).toEqual(["status", "assistant_text"])
    expect(entries[0]).toMatchObject({ kind: "status", messageId: "B", hidden: true, retractedMessageIds: ["A"] })
  })

  test("a refusal fallback records the retraction of every message it withdrew", () => {
    const entries = normalizeClaudeStreamMessage({
      type: "system",
      subtype: "model_refusal_fallback",
      uuid: "F",
      retracted_message_uuids: ["A", "A-result"],
    })
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ kind: "status", hidden: true, retractedMessageIds: ["A", "A-result"] })
  })

  test("a refusal fallback from a CLI that names no retracted messages adds nothing", () => {
    expect(normalizeClaudeStreamMessage({ type: "system", subtype: "model_refusal_fallback", uuid: "F" })).toEqual([])
  })

  test("an assistant message with an empty supersedes list adds no retraction", () => {
    const entries = normalizeClaudeStreamMessage({ ...answer, supersedes: [] })
    expect(entries.map((entry) => entry.kind)).toEqual(["assistant_text"])
  })
})
