import {
  ArrowDownToLine,
  CheckLine,
  File,
  FilePen,
  FilePlusCorner,
  FileX,
  GitBranch,
  Image as ImageIcon,
  ListTodo,
  Map,
  MessageCircleQuestion,
  Pencil,
  Search,
  Sparkles,
  SquareX,
  Terminal,
  ToyBrick,
  UserRound,
  type LucideIcon,
} from "lucide-react"
import type { HydratedToolCall, NormalizedToolCall, ReadFileImageBlock } from "#shared/types.ts"
import { normalizeToolCall } from "#shared/tools.ts"
import { formatBashCommandTitle, toTitleCase, truncateEndEllipsis } from "#client/lib/formatters.ts"
import { fileNameOfPath, parentDirOfPath, stripWorkspacePath } from "#client/lib/pathUtils.ts"

type ToolKind = NormalizedToolCall["toolKind"]

type DistributivePick<T, K extends keyof T> = T extends T ? Pick<T, K> : never

type ToolLike = DistributivePick<NormalizedToolCall, "toolKind" | "toolName" | "input">

export interface ToolCategory {
  key: string
  phrase: (count: number) => string
}

function counted(verb: string, singular: string, plural: string): (count: number) => string {
  return (count) => `${verb} ${count} ${count === 1 ? singular : plural}`
}

const OTHER_CATEGORY: ToolCategory = { key: "other", phrase: counted("used", "tool", "tools") }
const TASK_UPDATE_CATEGORY: ToolCategory = { key: "task", phrase: () => "updated tasks" }
const SEARCH_CATEGORY: ToolCategory = { key: "search", phrase: () => "searched code" }

const TOOL_CATEGORIES: Record<ToolKind, ToolCategory> = {
  read_file: { key: "read", phrase: counted("read", "file", "files") },
  edit_file: { key: "edit", phrase: counted("edited", "file", "files") },
  write_file: { key: "write", phrase: counted("wrote", "file", "files") },
  delete_file: { key: "delete", phrase: counted("deleted", "file", "files") },
  bash: { key: "bash", phrase: counted("ran", "command", "commands") },
  grep: SEARCH_CATEGORY,
  glob: SEARCH_CATEGORY,
  subagent_task: { key: "agent", phrase: counted("ran", "agent", "agents") },
  web_search: { key: "websearch", phrase: () => "searched the web" },
  skill: { key: "skill", phrase: counted("used", "skill", "skills") },
  todo_write: { key: "todo", phrase: () => "updated todos" },
  task_create: TASK_UPDATE_CATEGORY,
  task_update: TASK_UPDATE_CATEGORY,
  task_get: TASK_UPDATE_CATEGORY,
  task_list: TASK_UPDATE_CATEGORY,
  ask_user_question: OTHER_CATEGORY,
  exit_plan_mode: OTHER_CATEGORY,
  mcp_generic: OTHER_CATEGORY,
  beacon: OTHER_CATEGORY,
  offer_download: OTHER_CATEGORY,
  preview_file: OTHER_CATEGORY,
  image_generation: OTHER_CATEGORY,
  image_view: OTHER_CATEGORY,
  workflow: OTHER_CATEGORY,
  unknown_tool: OTHER_CATEGORY,
}

export function toolCategory(toolKind: ToolKind): ToolCategory {
  return TOOL_CATEGORIES[toolKind]
}

export function toolActionsSummary(toolKinds: readonly ToolKind[]): string {
  const counted: Array<{ category: ToolCategory; count: number }> = []
  for (const toolKind of toolKinds) {
    const category = toolCategory(toolKind)
    const existing = counted.find((entry) => entry.category.key === category.key)
    if (existing) existing.count++
    else counted.push({ category, count: 1 })
  }
  const summary = counted.map(({ category, count }) => category.phrase(count)).join(", ")
  return summary.charAt(0).toUpperCase() + summary.slice(1)
}

export const DEFAULT_TOOL_ICON: LucideIcon = ToyBrick

const TOOL_ICONS: Record<ToolKind, LucideIcon> = {
  read_file: File,
  edit_file: FilePen,
  write_file: FilePlusCorner,
  delete_file: FileX,
  bash: Terminal,
  grep: Search,
  glob: Search,
  web_search: Search,
  subagent_task: UserRound,
  skill: Sparkles,
  todo_write: CheckLine,
  task_create: CheckLine,
  task_update: CheckLine,
  task_get: CheckLine,
  task_list: CheckLine,
  ask_user_question: MessageCircleQuestion,
  exit_plan_mode: Map,
  image_view: ImageIcon,
  workflow: GitBranch,
  mcp_generic: DEFAULT_TOOL_ICON,
  beacon: DEFAULT_TOOL_ICON,
  offer_download: DEFAULT_TOOL_ICON,
  preview_file: DEFAULT_TOOL_ICON,
  image_generation: DEFAULT_TOOL_ICON,
  unknown_tool: DEFAULT_TOOL_ICON,
}

const ICONS_FOR_UNNORMALIZED_TOOL_NAMES: Readonly<Record<string, LucideIcon>> = {
  Task: ListTodo,
  TaskOutput: ListTodo,
  Delete: FileX,
  NotebookEdit: Pencil,
  WebFetch: ArrowDownToLine,
  KillShell: SquareX,
  TaskStop: SquareX,
  EnterPlanMode: Map,
}

export function toolIcon(tool: DistributivePick<NormalizedToolCall, "toolKind" | "toolName">): LucideIcon {
  if (tool.toolKind === "unknown_tool") {
    return ICONS_FOR_UNNORMALIZED_TOOL_NAMES[tool.toolName] ?? DEFAULT_TOOL_ICON
  }
  return TOOL_ICONS[tool.toolKind]
}

export function toolIconByName(toolName: string): LucideIcon {
  return toolIcon(normalizeToolCall({ toolName, toolId: "", input: {} }))
}

export function toolTitle(tool: ToolLike, localPath: string | null | undefined): string {
  switch (tool.toolKind) {
    case "skill":
      return tool.input.skill
    case "glob":
      return `Search files ${tool.input.pattern === "**/*" ? "in all directories" : `matching ${tool.input.pattern}`}`
    case "grep":
      if (tool.input.outputMode === "count") return `Count \`${tool.input.pattern}\` occurrences`
      if (tool.input.outputMode === "content") return `Find \`${tool.input.pattern}\` in text`
      return `Find \`${tool.input.pattern}\` in files`
    case "bash":
      return tool.input.description || (tool.input.command ? formatBashCommandTitle(tool.input.command) : "Bash")
    case "web_search":
      return tool.input.query || "Web search"
    case "read_file":
      return `Read ${stripWorkspacePath(tool.input.filePath, localPath)}`
    case "image_view":
      return `View ${stripWorkspacePath(tool.input.path, localPath) || tool.input.path}`
    case "write_file":
      return `Write ${stripWorkspacePath(tool.input.filePath, localPath)}`
    case "edit_file":
      return `Edit ${stripWorkspacePath(tool.input.filePath, localPath)}`
    case "delete_file":
      return `Delete ${stripWorkspacePath(tool.input.filePath, localPath)}`
    case "mcp_generic":
      return `${toTitleCase(tool.input.tool)} from ${toTitleCase(tool.input.server)}`
    case "beacon":
      return tool.input.beaconId ? `Beacon ${tool.input.beaconId}: ${tool.input.summary}` : tool.input.summary
    case "subagent_task": {
      const name = tool.input.subagentType || tool.toolName
      return tool.input.model ? `${name} · ${tool.input.model}` : name
    }
    case "workflow":
      return tool.input.name ?? "Workflow"
    case "ask_user_question":
    case "exit_plan_mode":
    case "todo_write":
    case "task_create":
    case "task_update":
    case "task_get":
    case "task_list":
    case "offer_download":
    case "preview_file":
    case "image_generation":
    case "unknown_tool":
      return tool.toolName
  }
}

export type ToolRowLink = { kind: "file"; path: string } | { kind: "url"; href: string }

export interface ToolRowParts {
  verb: string
  target: string
  hint: string
  link: ToolRowLink | null
}

function fileRowParts(verb: string, filePath: string | undefined, localPath: string | null | undefined, opens: boolean): ToolRowParts {
  const relative = stripWorkspacePath(filePath, localPath)
  return {
    verb,
    target: fileNameOfPath(relative),
    hint: parentDirOfPath(relative),
    link: opens && filePath ? { kind: "file", path: filePath } : null,
  }
}

const WEB_URL = /^https?:\/\//i

function fetchedUrlOf(tool: ToolLike): string | null {
  if (tool.toolKind !== "unknown_tool" || tool.toolName !== "WebFetch") return null
  const url = tool.input.payload.url
  return typeof url === "string" && WEB_URL.test(url) ? url : null
}

const GREP_HINTS: Record<string, string> = { count: "counting matches", content: "in text" }

export function toolRowParts(tool: ToolLike, localPath: string | null | undefined): ToolRowParts {
  switch (tool.toolKind) {
    case "read_file":
      return fileRowParts("Read", tool.input.filePath, localPath, true)
    case "edit_file":
      return fileRowParts("Edited", tool.input.filePath, localPath, true)
    case "write_file":
      return fileRowParts("Wrote", tool.input.filePath, localPath, true)
    case "image_view":
      return fileRowParts("Viewed", tool.input.path, localPath, true)
    case "delete_file":
      return fileRowParts("Deleted", tool.input.filePath, localPath, false)
    case "bash":
      return { verb: "Ran", target: tool.input.description || (tool.input.command ? formatBashCommandTitle(tool.input.command) : "Bash"), hint: "", link: null }
    case "grep":
      return { verb: "Searched", target: tool.input.pattern, hint: GREP_HINTS[tool.input.outputMode ?? "files_with_matches"] ?? "in files", link: null }
    case "glob":
      return { verb: "Searched files", target: tool.input.pattern === "**/*" ? "in all directories" : tool.input.pattern, hint: "", link: null }
    case "web_search":
      return { verb: "Searched the web", target: tool.input.query || "", hint: "", link: null }
    case "skill":
      return { verb: "Used skill", target: tool.input.skill, hint: "", link: null }
    case "mcp_generic":
      return { verb: "Called", target: toTitleCase(tool.input.tool), hint: `from ${toTitleCase(tool.input.server)}`, link: null }
    default: {
      const url = fetchedUrlOf(tool)
      if (url !== null) return { verb: "Fetched", target: url.replace(WEB_URL, ""), hint: "", link: { kind: "url", href: url } }
      return { verb: "", target: toolTitle(tool, localPath), hint: "", link: null }
    }
  }
}

const ACTIVITY_MAX_LEN = 40

function truncateActivity(text: string): string {
  return truncateEndEllipsis(text, ACTIVITY_MAX_LEN)
}

function pathActivity(verb: string, fallback: string, filePath: string, localPath: string): string {
  const relative = stripWorkspacePath(filePath, localPath)
  return relative ? `${verb} ${truncateActivity(relative)}` : fallback
}

export function toolActivity(tool: ToolLike, localPath: string): string {
  switch (tool.toolKind) {
    case "bash": {
      const title = tool.input.description
        || (tool.input.command ? formatBashCommandTitle(tool.input.command) : "")
      return title ? `$ ${truncateActivity(title)}` : "running bash..."
    }
    case "read_file":
      return pathActivity("reading", "reading file...", tool.input.filePath, localPath)
    case "write_file":
      return pathActivity("writing", "writing file...", tool.input.filePath, localPath)
    case "edit_file":
      return pathActivity("editing", "editing file...", tool.input.filePath, localPath)
    case "delete_file":
      return pathActivity("deleting", "deleting file...", tool.input.filePath, localPath)
    case "glob":
      return tool.input.pattern ? `globbing ${truncateActivity(tool.input.pattern)}` : "globbing..."
    case "grep":
      return tool.input.pattern ? `grepping ${truncateActivity(tool.input.pattern)}` : "grepping..."
    case "web_search":
      return tool.input.query ? `searching: ${truncateActivity(tool.input.query)}` : "searching web..."
    case "skill":
      return tool.input.skill ? `skill ${truncateActivity(tool.input.skill)}` : "running skill..."
    case "todo_write":
      return "updating todos..."
    case "task_create":
      return "creating task..."
    case "task_update":
      return "updating task..."
    case "task_get":
    case "task_list":
      return "reading tasks..."
    case "subagent_task":
      return tool.input.subagentType
        ? `delegating ${truncateActivity(tool.input.subagentType)}`
        : "delegating..."
    case "ask_user_question":
      return "asking..."
    case "exit_plan_mode":
      return "presenting plan..."
    case "offer_download":
      return "preparing download..."
    case "image_generation":
      return "generating image..."
    case "image_view":
      return "viewing image..."
    case "mcp_generic":
      return truncateActivity(`${tool.input.server}.${tool.input.tool}`)
    case "unknown_tool":
      return `running ${truncateActivity(tool.toolName)}`
    case "preview_file":
    case "beacon":
    case "workflow":
      return "running..."
  }
}

function isImageBlock(block: { type: string }): block is ReadFileImageBlock {
  return block.type === "image"
}

export function readResultImages(tool: HydratedToolCall): ReadFileImageBlock[] {
  if (tool.toolKind !== "read_file" || typeof tool.result !== "object") return []
  return (tool.result.blocks ?? []).filter(isImageBlock)
}

export function readImageMimeType(image: ReadFileImageBlock): string {
  return image.mimeType || "image/png"
}

export function readImageDataUrl(image: ReadFileImageBlock): string {
  return `data:${readImageMimeType(image)};base64,${image.data}`
}
