import { describe, expect, test } from "vite-plus/test"
import {
  buildAttachmentHintText,
  buildPromptText,
  isPromptTooLongMessage,
  isUnresumableSessionMessage,
  toSdkEffort,
  backgroundTaskIdsFromToolResult,
  backgroundTaskLaunchesFromToolResult,
  toolCallDescription,
  findLastUserMessageId,
} from "./claude-prompt-helpers"
import type { ChatAttachment, NormalizedToolCall } from "../shared/types"


function makeAttachment(overrides: Partial<ChatAttachment> = {}): ChatAttachment {
  return {
    id: "att-1",
    kind: "file",
    mimeType: "text/plain",
    absolutePath: "/home/user/notes.txt",
    relativePath: "notes.txt",
    contentUrl: "file:///home/user/notes.txt",
    size: 42,
    displayName: "notes.txt",
    ...overrides,
  }
}


describe("buildAttachmentHintText", () => {
  test("returns empty string when no attachments", () => {
    expect(buildAttachmentHintText([])).toBe("")
  })

  test("wraps a single attachment in kanna-attachments XML", () => {
    const result = buildAttachmentHintText([makeAttachment()])
    expect(result).toContain("<kanna-attachments>")
    expect(result).toContain("</kanna-attachments>")
    expect(result).toContain('<attachment kind="file"')
    expect(result).toContain('mime_type="text/plain"')
    expect(result).toContain('path="/home/user/notes.txt"')
    expect(result).toContain('project_path="notes.txt"')
    expect(result).toContain('size_bytes="42"')
    expect(result).toContain('display_name="notes.txt"')
  })

  test("escapes XML special chars in attribute values", () => {
    const result = buildAttachmentHintText([
      makeAttachment({
        displayName: 'a&b"c<d>e',
        absolutePath: "/tmp/test",
        relativePath: "test",
      }),
    ])
    expect(result).toContain("a&amp;b&quot;c&lt;d&gt;e")
    expect(result).not.toContain('a&b"c<d>e')
  })

  test("produces one attachment element per attachment", () => {
    const result = buildAttachmentHintText([makeAttachment(), makeAttachment({ displayName: "second.txt" })])
    const matches = result.match(/<attachment /g)
    expect(matches?.length).toBe(2)
  })
})


describe("buildPromptText", () => {
  test("returns trimmed content when no attachments", () => {
    expect(buildPromptText("  hello  ", [])).toBe("hello")
  })

  test("appends attachment hint when attachments are present", () => {
    const result = buildPromptText("Look at this", [makeAttachment()])
    expect(result).toContain("Look at this")
    expect(result).toContain("<kanna-attachments>")
  })

  test("uses fallback text when content is blank but attachments present", () => {
    const result = buildPromptText("   ", [makeAttachment()])
    expect(result).toContain("Please inspect the attached files.")
    expect(result).toContain("<kanna-attachments>")
  })
})




describe("isPromptTooLongMessage", () => {
  test("detects 'prompt is too long'", () => {
    expect(isPromptTooLongMessage("The prompt is too long for this model")).toBe(true)
  })

  test("detects 'prompt too large'", () => {
    expect(isPromptTooLongMessage("prompt too large to process")).toBe(true)
  })

  test("returns false for unrelated messages", () => {
    expect(isPromptTooLongMessage("Something else entirely")).toBe(false)
    expect(isPromptTooLongMessage("")).toBe(false)
  })
})


describe("isUnresumableSessionMessage", () => {
  test("detects the session-id error string", () => {
    expect(isUnresumableSessionMessage("No conversation found with session ID abc123")).toBe(true)
  })

  test("detects the Code Mode resume refusal", () => {
    expect(isUnresumableSessionMessage("Failed to resume session: This session was started in Code Mode (experimental), which is off in this run, so it can't be resumed.")).toBe(true)
  })

  test("is case-insensitive", () => {
    expect(isUnresumableSessionMessage("no conversation found with session id XYZ")).toBe(true)
  })

  test("returns false for unrelated strings", () => {
    expect(isUnresumableSessionMessage("session not found")).toBe(false)
    expect(isUnresumableSessionMessage("")).toBe(false)
  })
})


describe("toSdkEffort", () => {
  test.each(["low", "medium", "high", "xhigh", "max"] as const)("maps '%s' to itself", (effort) => {
    expect(toSdkEffort(effort)).toBe(effort)
  })

  test("returns undefined for undefined input", () => {
    expect(toSdkEffort(undefined)).toBeUndefined()
  })

  test("returns undefined for unknown string", () => {
    expect(toSdkEffort("ultra")).toBeUndefined()
    expect(toSdkEffort("")).toBeUndefined()
  })
})


describe("backgroundTaskIdsFromToolResult", () => {
  test("extracts id from string content", () => {
    const ids = backgroundTaskIdsFromToolResult("Command running in background with ID: abc123")
    expect(ids).toEqual(["abc123"])
  })

  test("extracts multiple ids from string content", () => {
    const ids = backgroundTaskIdsFromToolResult(
      "Command running in background with ID: aa1\nCommand running in background with ID: bb2",
    )
    expect(ids).toEqual(["aa1", "bb2"])
  })

  test("extracts id from content-block array", () => {
    const blocks = [{ type: "text", text: "Command running in background with ID: xyz99" }]
    expect(backgroundTaskIdsFromToolResult(blocks)).toEqual(["xyz99"])
  })

  test("returns empty array when no match", () => {
    expect(backgroundTaskIdsFromToolResult("no task here")).toEqual([])
    expect(backgroundTaskIdsFromToolResult([])).toEqual([])
  })

  test("returns empty array for non-string/non-array input", () => {
    expect(backgroundTaskIdsFromToolResult(null)).toEqual([])
    expect(backgroundTaskIdsFromToolResult(42)).toEqual([])
  })

  test("extracts agentId from Agent background-launch result", () => {
    const text =
      "Async agent launched successfully. (This tool result is internal metadata — never quote or paste any part of it, including the agentId below, into a user-facing reply.)\n" +
      "agentId: a6de6ce841521b5df (internal ID - do not mention to user. Use SendMessage with to: 'a6de6ce841521b5df' to continue this agent.)\n" +
      "The agent is working in the background. You will be notified automatically when it completes."
    expect(backgroundTaskIdsFromToolResult(text)).toEqual(["a6de6ce841521b5df"])
  })

  test("extracts agentId from Agent launch in content-block array", () => {
    const blocks = [{ type: "text", text: "Async agent launched successfully.\nagentId: a0e6405fdd8aa967a (internal ID)" }]
    expect(backgroundTaskIdsFromToolResult(blocks)).toEqual(["a0e6405fdd8aa967a"])
  })

  test("does not extract agentId-like text without the launch marker", () => {
    expect(backgroundTaskIdsFromToolResult("the config field agentId: abc123 is deprecated")).toEqual([])
  })

  test("extracts both bash and agent ids from mixed content", () => {
    const text =
      "Command running in background with ID: bsh1\n" +
      "Async agent launched successfully.\nagentId: a17777d9e3cf9a6a3 (internal ID)"
    expect(backgroundTaskIdsFromToolResult(text)).toEqual(["bsh1", "a17777d9e3cf9a6a3"])
  })
})


describe("backgroundTaskLaunchesFromToolResult", () => {
  test("extracts id and outputPath from full launch message", () => {
    const text =
      "Command running in background with ID: bgABC123. Output is being written to: /tmp/x.output. You will be notified when it completes."
    expect(backgroundTaskLaunchesFromToolResult(text)).toEqual([
      { id: "bgABC123", outputPath: "/tmp/x.output" },
    ])
  })

  test("extracts id with null outputPath when path is absent", () => {
    expect(backgroundTaskLaunchesFromToolResult("Command running in background with ID: abc123")).toEqual([
      { id: "abc123", outputPath: null },
    ])
  })

  test("extracts multiple launches from the same string", () => {
    const text =
      "Command running in background with ID: t1. Output is being written to: /tmp/t1.output. You will be notified when it completes.\n" +
      "Command running in background with ID: t2. Output is being written to: /tmp/t2.output. You will be notified when it completes."
    expect(backgroundTaskLaunchesFromToolResult(text)).toEqual([
      { id: "t1", outputPath: "/tmp/t1.output" },
      { id: "t2", outputPath: "/tmp/t2.output" },
    ])
  })

  test("extracts from content-block array", () => {
    const blocks = [
      {
        type: "text",
        text: "Command running in background with ID: xyz99. Output is being written to: /tmp/z.output. You will be notified when it completes.",
      },
    ]
    expect(backgroundTaskLaunchesFromToolResult(blocks)).toEqual([
      { id: "xyz99", outputPath: "/tmp/z.output" },
    ])
  })

  test("agent launches have null outputPath", () => {
    const text =
      "Async agent launched successfully.\nagentId: a6de6ce841521b5df (internal ID)"
    const launches = backgroundTaskLaunchesFromToolResult(text)
    expect(launches).toEqual([{ id: "a6de6ce841521b5df", outputPath: null }])
  })

  test("returns empty array for no match", () => {
    expect(backgroundTaskLaunchesFromToolResult("nothing here")).toEqual([])
  })

  test("backgroundTaskIdsFromToolResult still works unchanged", () => {
    const text =
      "Command running in background with ID: bgABC123. Output is being written to: /tmp/x.output. You will be notified when it completes."
    expect(backgroundTaskIdsFromToolResult(text)).toEqual(["bgABC123"])
  })
})


describe("toolCallDescription", () => {
  test("bash: prefers description, falls back to command", () => {
    const withDescription = {
      kind: "tool",
      toolKind: "bash",
      toolName: "Bash",
      toolId: "t1",
      input: { command: "sleep 600", description: "Watch the deploy" },
    } as unknown as NormalizedToolCall
    expect(toolCallDescription(withDescription)).toBe("Watch the deploy")

    const commandOnly = {
      kind: "tool",
      toolKind: "bash",
      toolName: "Bash",
      toolId: "t2",
      input: { command: "bun test --watch" },
    } as unknown as NormalizedToolCall
    expect(toolCallDescription(commandOnly)).toBe("bun test --watch")
  })

  test("non-bash: reads description off rawInput, null when absent", () => {
    const agentCall = {
      kind: "tool",
      toolKind: "subagent_task",
      toolName: "Agent",
      toolId: "t3",
      input: { subagentType: "general-purpose" },
      rawInput: { description: "Summarise benchmark", prompt: "..." },
    } as unknown as NormalizedToolCall
    expect(toolCallDescription(agentCall)).toBe("Summarise benchmark")

    const bare = {
      kind: "tool",
      toolKind: "glob",
      toolName: "Glob",
      toolId: "t4",
      input: { pattern: "*" },
    } as unknown as NormalizedToolCall
    expect(toolCallDescription(bare)).toBeNull()
  })
})


describe("findLastUserMessageId", () => {
  test("returns the most recent user_prompt id", () => {
    const messages = [
      { kind: "user_prompt", _id: "m1" },
      { kind: "assistant_text", _id: "m2" },
      { kind: "user_prompt", _id: "m3" },
      { kind: "tool_call", _id: "m4" },
    ]
    expect(findLastUserMessageId(messages)).toBe("m3")
  })

  test("returns null when no user prompts exist", () => {
    expect(findLastUserMessageId([{ kind: "assistant_text", _id: "m1" }])).toBeNull()
    expect(findLastUserMessageId([])).toBeNull()
  })
})


describe("backgroundTaskLaunchesFromToolResult: every Claude Code 2.1.332 Bash launch wording", () => {
  const path = "/tmp/claude-1500/-work/tasks/b7x2k9q1.output"
  const wordings: ReadonlyArray<readonly [string, string]> = [
    ["explicit run_in_background", `Command running in background with ID: b7x2k9q1. Output is being written to: ${path}.`],
    ["timeout auto-background", `Command did not complete within its 120s timeout and was moved to the background (ID: b7x2k9q1). Output is being written to: ${path}.`],
    ["message arrived mid-command", `Command was moved to the background (ID: b7x2k9q1) so that a message that arrived while it was running can reach you; it was not interrupted. Output is being written to: ${path}.`],
    ["subagent cap", `Command was moved to the background (ID: b7x2k9q1) after running for 600s. Output is being written to: ${path}.`],
    ["user Ctrl+B", `Command was manually backgrounded by user with ID: b7x2k9q1. Output is being written to: ${path}.`],
  ]

  test.each(wordings)("%s, text ending right after the path", (_case, text) => {
    expect(backgroundTaskLaunchesFromToolResult(text)).toEqual([{ id: "b7x2k9q1", outputPath: path }])
  })

  test.each(wordings)("%s, text going on after the path", (_case, text) => {
    const full = `${text} If it exits while you are still working you will be notified.`
    expect(backgroundTaskLaunchesFromToolResult(full)).toEqual([{ id: "b7x2k9q1", outputPath: path }])
  })

  test.each(wordings)("%s, after partial output on earlier lines", (_case, text) => {
    expect(backgroundTaskLaunchesFromToolResult(`building...\nstep 1 of 3\n${text}`)).toEqual([{ id: "b7x2k9q1", outputPath: path }])
  })

  test("a notice quoted inside a line of ordinary output is not a launch", () => {
    const grepOutput =
      'src/a.test.ts:12:    const t = "Command running in background with ID: abc123"\n' +
      "src/b.test.ts:40:  Command did not complete within its 5s timeout and was moved to the background (ID: def456). Output is being written to: /tmp/d.output."
    expect(backgroundTaskLaunchesFromToolResult(grepOutput)).toEqual([])
  })

  test("the refusal for a command already running in the background is not a launch", () => {
    const refusal =
      "Not started: this same command, in this directory, was moved to the background and has been running for 300s (ID: b7x2k9q1). Its output is being written to: /tmp/b7x2k9q1.output. Let it finish."
    expect(backgroundTaskLaunchesFromToolResult(refusal)).toEqual([])
  })
})
