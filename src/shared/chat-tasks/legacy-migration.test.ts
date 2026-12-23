import { expect, test } from "vite-plus/test"
import { renderLegacyTaskMigrationPrompt } from "#shared/chat-tasks/legacy-migration.ts"
import type { LegacyTaskRecord } from "#shared/chat-tasks/read-model.ts"

function legacy(overrides: Partial<LegacyTaskRecord>): LegacyTaskRecord {
  return {
    id: "k:1",
    subject: "A task",
    description: null,
    status: "pending",
    source: "kanna",
    needs: [],
    worktree: null,
    branch: null,
    createdAt: 1,
    updatedAt: 1,
    migratedTo: null,
    dismissed: false,
    ...overrides,
  }
}

test("the recreate prompt carries each task, its failed approaches and a review flag, and asks for native tools only", () => {
  const prompt = renderLegacyTaskMigrationPrompt(
    [
      legacy({ id: "k:a", subject: "Port the parser", needs: ["k:b"] }),
      legacy({ id: "k:b", subject: "Half-done refactor", status: "in_progress", worktree: "/wt/refactor" }),
    ],
    [{ taskId: "k:a", noteKind: "failed_approach", text: "regex parser", createdAt: 2 }],
  )

  expect(prompt).toContain("- k:a [pending] Port the parser")
  expect(prompt).toContain("  waits for: k:b")
  expect(prompt).toContain("  failed_approach: regex parser")
  expect(prompt).toContain("REVIEW: it was in progress")
  expect(prompt).toContain('metadata { "kannaLegacyTaskId": "<its old id>" }')
  expect(prompt).toContain("TaskCreate")
  expect(prompt).not.toContain("mcp__kanna__task_")
})
