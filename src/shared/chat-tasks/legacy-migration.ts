import type { LegacyTaskNote, LegacyTaskRecord } from "#shared/chat-tasks/read-model.ts"
import { LEGACY_TASK_METADATA_KEY } from "#shared/chat-tasks/read-model.ts"
import { CLAUDE_TASK_CREATE_TOOL_NAME, CLAUDE_TASK_LIST_TOOL_NAME, CLAUDE_TASK_UPDATE_TOOL_NAME } from "#shared/tools.ts"

function taskBlock(task: LegacyTaskRecord, notes: readonly LegacyTaskNote[]): string {
  const lines = [`- ${task.id} [${task.status}] ${task.subject}`]
  if (task.description) lines.push(`  description: ${task.description}`)
  if (task.needs.length > 0) lines.push(`  waits for: ${task.needs.join(", ")}`)
  if (task.worktree) lines.push(`  worktree: ${task.worktree}`)
  if (task.branch) lines.push(`  branch: ${task.branch}`)
  for (const note of notes) {
    if (note.taskId === task.id) lines.push(`  ${note.noteKind}: ${note.text}`)
  }
  if (task.status === "in_progress") lines.push("  REVIEW: it was in progress when the old list was retired; check whether its work already landed.")
  return lines.join("\n")
}

export function renderLegacyTaskMigrationPrompt(
  tasks: readonly LegacyTaskRecord[],
  notes: readonly LegacyTaskNote[],
): string {
  const planNotes = notes.filter((note) => note.taskId === null)
  return [
    "Kanna retired its own task list; this chat's native task list is now the only one.",
    "These unfinished tasks are left in the retired list. Recreate the ones that still matter as native tasks:",
    "",
    ...tasks.map((task) => taskBlock(task, notes)),
    ...(planNotes.length > 0 ? ["", "Plan notes:", ...planNotes.map((note) => `- ${note.noteKind}: ${note.text}`)] : []),
    "",
    `First call ${CLAUDE_TASK_LIST_TOOL_NAME} so you do not duplicate a task that already exists.`,
    "Check each task against the repository before you recreate it: skip one that is already done or no longer applies.",
    `For each task you keep, call ${CLAUDE_TASK_CREATE_TOOL_NAME} with its subject and description, and metadata { "${LEGACY_TASK_METADATA_KEY}": "<its old id>" } so Kanna marks the old task as moved.`,
    `Then restore the order between them with ${CLAUDE_TASK_UPDATE_TOOL_NAME} addBlockedBy, using the new ids.`,
    "Finish with a short list of what you recreated, what you skipped and why.",
  ].join("\n")
}
