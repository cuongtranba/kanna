
import type { ChatAttachment, NormalizedToolCall } from "#shared/types.ts"
import { isRecord } from "#shared/errors.ts"


function escapeXmlAttribute(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("\"", "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}


export function buildAttachmentHintText(attachments: ChatAttachment[]) {
  if (attachments.length === 0) return ""

  const lines = attachments.map((attachment) => (
    `<attachment kind="${escapeXmlAttribute(attachment.kind)}" mime_type="${escapeXmlAttribute(attachment.mimeType)}" path="${escapeXmlAttribute(attachment.absolutePath)}" project_path="${escapeXmlAttribute(attachment.relativePath)}" size_bytes="${attachment.size}" display_name="${escapeXmlAttribute(attachment.displayName)}" />`
  ))

  return [
    "<kanna-attachments>",
    ...lines,
    "</kanna-attachments>",
  ].join("\n")
}

export function buildPromptText(content: string, attachments: ChatAttachment[]) {
  const attachmentHint = buildAttachmentHintText(attachments)
  if (!attachmentHint) {
    return content.trim()
  }

  const trimmed = content.trim()
  return [
    trimmed || "Please inspect the attached files.",
    attachmentHint,
  ].join("\n\n").trim()
}


export function isPromptTooLongMessage(message: string): boolean {
  return /\bprompt\b.*\btoo\s+long\b/i.test(message)
    || /\bprompt\b.*\btoo\s+large\b/i.test(message)
}

const UNRESUMABLE_SESSION_PATTERNS: readonly RegExp[] = [
  /This session was started in Code Mode/i,
]

export function isUnresumableSessionMessage(message: string): boolean {
  return UNRESUMABLE_SESSION_PATTERNS.some((pattern) => pattern.test(message))
}


export function toSdkEffort(effort: string | undefined): "low" | "medium" | "high" | "xhigh" | "max" | undefined {
  if (effort === "low" || effort === "medium" || effort === "high" || effort === "xhigh" || effort === "max") {
    return effort
  }
  return undefined
}


const BACKGROUND_TASK_LAUNCH_RE =
  /^Command (?:running in background with ID:|was manually backgrounded by user with ID:|(?:did not complete within its \d+s timeout and )?was moved to the background \(ID:)\s*(\w+)(?:[^\n]*?\s*Output is being written to:\s*(.+?)(?=\.?$|\.\s+[A-Z]))?/gm

const ASYNC_AGENT_LAUNCH_MARKER = "Async agent launched successfully"
const ASYNC_AGENT_ID_RE = /agentId:\s*(\w+)/g

export interface BackgroundTaskLaunch {
  id: string
  outputPath: string | null
}

function toolResultText<T>(content: T): string | null {
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    let text = ""
    for (const block of content) {
      if (isRecord(block)) {
        const blockText = block.text
        if (typeof blockText === "string") text += `${blockText}\n`
      }
    }
    return text
  }
  return null
}

export function backgroundTaskLaunchesFromToolResult<T>(content: T): BackgroundTaskLaunch[] {
  const text = toolResultText(content)
  if (text === null) return []
  const launches: BackgroundTaskLaunch[] = []
  for (const match of text.matchAll(BACKGROUND_TASK_LAUNCH_RE)) {
    if (match[1]) {
      launches.push({ id: match[1], outputPath: match[2]?.trim() ?? null })
    }
  }
  if (text.includes(ASYNC_AGENT_LAUNCH_MARKER)) {
    const seen = new Set(launches.map((l) => l.id))
    for (const match of text.matchAll(ASYNC_AGENT_ID_RE)) {
      if (match[1] && !seen.has(match[1])) {
        launches.push({ id: match[1], outputPath: null })
        seen.add(match[1])
      }
    }
  }
  return launches
}

export function toolCallDescription(tool: NormalizedToolCall): string | null {
  if (tool.toolKind === "bash") {
    const description = tool.input.description ?? tool.input.command
    return typeof description === "string" && description.length > 0 ? description : null
  }
  const raw = tool.rawInput?.description
  return typeof raw === "string" && raw.length > 0 ? raw : null
}

export function buildBackgroundTaskWakePrompt(
  taskIds: string[],
  wakeNumber: number,
  maxWakes: number,
): string {
  const ids = taskIds.join(", ")
  const isLastCheck = wakeNumber >= maxWakes
  return [
    "<background-task-check>",
    `Background task(s) still pending: ${ids}. Kanna woke this session to keep them alive and keep the user informed (check ${wakeNumber} of ${maxWakes} before the session is reclaimed).`,
    "Check each task's status now (use TaskOutput with block=false, or Read its output file).",
    "- If a task has finished: deliver its results to the user now.",
    isLastCheck
      ? "- If it is still running and making progress: tell the user what is still running and how to pick it up, then end your turn. You will be woken if it completes, but this is the last check: if it is still running when the next one would be due, Kanna closes this session and the task with it."
      : "- If it is still running and making progress: post a one-line progress update for the user, then end your turn — you will be woken again when it completes or at the next check.",
    "- If it looks stuck or pointless: stop it with TaskStop and tell the user what happened and what you recommend instead.",
    "</background-task-check>",
  ].join("\n")
}

export function buildBackgroundTasksAbandonedMessage(taskIds: string[]): string {
  const ids = taskIds.join(", ")
  return [
    `Background task(s) ${ids} did not settle after repeated watchdog checks, so the idle session holding them was reclaimed and the task(s) were terminated.`,
    "Ask me to re-check whatever they were watching (e.g. the CI run) and I will pick it up in a fresh session.",
  ].join(" ")
}



export interface UserMessageEntry {
  kind: string
  _id: string
}

export function findLastUserMessageId(messages: readonly UserMessageEntry[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const entry = messages[i]
    if (entry.kind === "user_prompt") return entry._id
  }
  return null
}
