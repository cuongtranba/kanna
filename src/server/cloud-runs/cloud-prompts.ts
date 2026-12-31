import { isJsonArray, isJsonObject, objectField, stringField, type JsonObject, type JsonValue } from "#shared/json.ts"
import { CLAUDE_ASK_USER_QUESTION_TOOL_NAME, normalizeToolCall } from "#shared/tools.ts"
import type { HarnessToolRequest } from "#server/harness-types.ts"

export interface CloudPrompt {
  readonly requestId: string
  readonly toolUseId: string
  readonly toolName: string
  readonly title: string
  readonly input: JsonObject
}

export type CloudVerdict =
  | { readonly behavior: "allow"; readonly updatedInput: JsonObject }
  | { readonly behavior: "deny"; readonly message: string }

export interface CloudPromptNews {
  readonly asked: CloudPrompt[]
  readonly settled: string[]
  readonly resumeAt: string | null
}

export interface CloudPromptPage {
  readonly asked: CloudPrompt[]
  readonly settled: string[]
  readonly lastId: string | null
  readonly hasMore: boolean
}

const ALLOW = "Allow"
const DENY = "Deny"
const SHOWN_INPUT_CHARS = 600

export const DENIED_IN_KANNA = "The user denied this in Kanna."
export const NOBODY_ANSWERS =
  "Nobody watches this run, so nobody can answer. Go on without it, or hand back with status blocked and say what you need."

function promptOf(event: JsonObject): CloudPrompt | null {
  const request = objectField(event, "request")
  const requestId = stringField(event, "request_id")
  const toolName = request ? stringField(request, "tool_name") : undefined
  const toolUseId = request ? stringField(request, "tool_use_id") : undefined
  if (!request || request.subtype !== "can_use_tool" || !requestId || !toolName || !toolUseId) return null
  return {
    requestId,
    toolUseId,
    toolName,
    title: stringField(request, "server_ask_title") ?? `Claude wants to use ${stringField(request, "display_name") ?? toolName}`,
    input: objectField(request, "input") ?? {},
  }
}

function settledBy(event: JsonObject): string | undefined {
  if (event.type === "control_cancel_request") return stringField(event, "request_id")
  const response = event.type === "control_response" ? objectField(event, "response") : null
  return response ? stringField(response, "request_id") : undefined
}

export function promptPageOf(body: JsonValue | null): CloudPromptPage | null {
  if (body === null || !isJsonObject(body)) return null
  const events = body.data
  if (events === undefined || !isJsonArray(events)) return null
  const asked: CloudPrompt[] = []
  const settled: string[] = []
  for (const event of events) {
    if (!isJsonObject(event)) continue
    const prompt = event.type === "control_request" ? promptOf(event) : null
    const answered = settledBy(event)
    if (prompt) asked.push(prompt)
    if (answered !== undefined) settled.push(answered)
  }
  return { asked, settled, lastId: stringField(body, "last_id") ?? null, hasMore: body.has_more === true }
}

export function verdictEvents(prompt: CloudPrompt, verdict: CloudVerdict): JsonObject {
  return {
    events: [{
      type: "control_response",
      response: { subtype: "success", request_id: prompt.requestId, response: { ...verdict, toolUseID: prompt.toolUseId } },
    }],
  }
}

export function questionOf(prompt: CloudPrompt): HarnessToolRequest["tool"] | null {
  const tool = normalizeToolCall({ toolName: prompt.toolName, toolId: prompt.toolUseId, input: prompt.input })
  return tool.toolKind === "ask_user_question" || tool.toolKind === "exit_plan_mode" ? tool : null
}

export function permissionCardOf(prompt: CloudPrompt): HarnessToolRequest["tool"] {
  const input = JSON.stringify(prompt.input)
  const shown = input.length > SHOWN_INPUT_CHARS ? `${input.slice(0, SHOWN_INPUT_CHARS)}…` : input
  const tool = normalizeToolCall({
    toolName: CLAUDE_ASK_USER_QUESTION_TOOL_NAME,
    toolId: `cloud-permission-${prompt.requestId}`,
    input: {
      questions: [{
        question: `${prompt.title}\n\n${prompt.toolName} ${shown}`,
        header: "Permission",
        options: [
          { label: ALLOW, description: "The cloud session runs it." },
          { label: DENY, description: "The cloud session is told you said no." },
        ],
        multiSelect: false,
      }],
    },
  })
  if (tool.toolKind !== "ask_user_question") throw new Error("The permission card is not a question.")
  return tool
}

export function permissionVerdictOf(prompt: CloudPrompt, response: JsonValue): CloudVerdict {
  const answers = isJsonObject(response) && response.answers !== undefined && isJsonObject(response.answers) ? Object.values(response.answers) : []
  const allowed = answers.some((answer) => answer === ALLOW || (isJsonArray(answer) && answer.includes(ALLOW)))
  return allowed ? { behavior: "allow", updatedInput: prompt.input } : { behavior: "deny", message: DENIED_IN_KANNA }
}
