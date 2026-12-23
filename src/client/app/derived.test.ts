import { describe, expect, test } from "vite-plus/test"
import type { HydratedTranscriptMessage } from "#shared/types.ts"
import { getLatestToolIds, isActiveChatStatus, isPrimaryChatInstance } from "#client/app/derived.ts"

describe("isPrimaryChatInstance", () => {
  test("returns true when chatId equals activeChatId (non-null)", () => {
    expect(isPrimaryChatInstance("abc", "abc")).toBe(true)
  })

  test("returns false when chatId differs from activeChatId", () => {
    expect(isPrimaryChatInstance("tab-1", "tab-2")).toBe(false)
  })

  test("returns false when chatId is null", () => {
    expect(isPrimaryChatInstance(null, "abc")).toBe(false)
  })

  test("returns false when activeChatId is null", () => {
    expect(isPrimaryChatInstance("abc", null)).toBe(false)
  })

  test("returns false when both are null", () => {
    expect(isPrimaryChatInstance(null, null)).toBe(false)
  })

  test("is case-sensitive", () => {
    expect(isPrimaryChatInstance("Chat-1", "chat-1")).toBe(false)
  })

  test("single-tab invariant: same chatId used for both args is always true (non-null)", () => {
    const id = "chat-xyz-123"
    expect(isPrimaryChatInstance(id, id)).toBe(true)
  })
})

describe("isActiveChatStatus", () => {
  test("is active while a turn is starting, running or waiting for the user", () => {
    expect(isActiveChatStatus("starting")).toBe(true)
    expect(isActiveChatStatus("running")).toBe(true)
    expect(isActiveChatStatus("waiting_for_user")).toBe(true)
  })

  test("is inactive when idle, failed or unknown", () => {
    expect(isActiveChatStatus("idle")).toBe(false)
    expect(isActiveChatStatus("failed")).toBe(false)
    expect(isActiveChatStatus(null)).toBe(false)
  })
})

function prompt(id: string): HydratedTranscriptMessage {
  return { id, kind: "user_prompt", content: "Tidy the rail", timestamp: new Date().toISOString() }
}

function edit(id: string, outcome: { result?: string; isError?: boolean }): HydratedTranscriptMessage {
  return {
    id,
    kind: "tool",
    toolKind: "edit_file",
    toolName: "Edit",
    toolId: id,
    input: { filePath: "src/RailOrder.ts", oldString: "a", newString: "b" },
    ...outcome,
    timestamp: new Date().toISOString(),
  }
}

function finished(id: string): HydratedTranscriptMessage {
  return { id, kind: "result", success: true, result: "", durationMs: 5, timestamp: new Date().toISOString() }
}

describe("openTurnChangedFiles", () => {
  test("a running turn counts a file change only once its own edit has succeeded", () => {
    expect(getLatestToolIds([prompt("p1"), edit("e1", {})]).openTurnChangedFiles).toBe(false)
    expect(getLatestToolIds([prompt("p1"), edit("e1", { result: "not found", isError: true })]).openTurnChangedFiles).toBe(false)
    expect(getLatestToolIds([prompt("p1"), edit("e1", { result: "updated" })]).openTurnChangedFiles).toBe(true)
  })

  test("an edit from an earlier turn never makes the next running turn look like it changed files", () => {
    expect(getLatestToolIds([prompt("p1"), edit("e1", { result: "updated" }), finished("r1"), prompt("p2")]).openTurnChangedFiles).toBe(false)
    expect(getLatestToolIds([prompt("p1"), edit("e1", { result: "updated" }), finished("r1")]).openTurnChangedFiles).toBe(false)
  })
})
