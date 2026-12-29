import {
  MEMORY_FORGET_TOOL,
  MEMORY_READ_TOOL,
  MEMORY_SAVE_TOOL,
  MEMORY_SEARCH_TOOL,
} from "#shared/memory/vocabulary.ts"

export const MEMORY_PROMPT_ACCESS = ["write", "read", "none"] as const

export type MemoryPromptAccess = (typeof MEMORY_PROMPT_ACCESS)[number]

export interface MemoryPromptOptions {
  projectIndex: string | null
  globalIndex: string
  access: MemoryPromptAccess
}

const EMPTY_INDEX = "(no notes yet)"

const TRUST_RULE =
  "A note records what was true when it was written. Before acting on one that names a file, function, flag or command, check that it still exists. When a note disagrees with the code, the project instructions or what the user says now, those win."

const READ_RULE =
  `Each line above is only a summary. Call \`${MEMORY_READ_TOOL}\` for a note's full text before relying on it, and \`${MEMORY_SEARCH_TOOL}\` to find notes by keywords.`

const WRITE_RULES = [
  `Save with \`${MEMORY_SAVE_TOOL}\` what a later chat could not work out from the repository: who the user is and how they work (\`user\`), a correction or a confirmed approach together with its reason (\`feedback\`), goals, decisions and deadlines of the work (\`project\`), and where outside information lives (\`reference\`).`,
  "Do not save what the code, the git history or the project instructions already say, the state of the task in progress, or any secret.",
  "Keep one fact per note. Saving under an existing name replaces that note, so update a note instead of adding a second one about the same thing. Write dates as absolute dates.",
  `When the user asks you to remember something, save it in the same turn. When they ask you to forget something, or a note turns out wrong, call \`${MEMORY_FORGET_TOOL}\` or save the corrected note.`,
  "Use the `global` store only for what holds in every project; everything else goes in `project`.",
]

export function renderMemoryPromptSection(options: MemoryPromptOptions): string {
  const lines = [
    "## Memory",
    "",
    "Kanna keeps notes between chats, written in earlier chats by the agent or by Kanna's background pass. The `project` store belongs to this project and the `global` store is shared by every project. Each line is one note: its name, type and a one-line description.",
  ]
  if (options.projectIndex !== null) {
    lines.push("", "### Project memory", "", options.projectIndex || EMPTY_INDEX)
  }
  lines.push("", "### Global memory", "", options.globalIndex || EMPTY_INDEX, "", "### Using memory", "")
  if (options.access !== "none") lines.push(`- ${READ_RULE}`)
  lines.push(`- ${TRUST_RULE}`)
  if (options.access === "write") lines.push(...WRITE_RULES.map((rule) => `- ${rule}`))
  if (options.access === "read") lines.push("- You can read these notes but not change them in this run.")
  return lines.join("\n")
}
