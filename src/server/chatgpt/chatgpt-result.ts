export type ChatGptFailureStatus =
  | "not_connected"
  | "plan_usage_disabled"
  | "reauth_required"
  | "not_eligible"
  | "usage_limit"
  | "unavailable"
  | "unsupported"
  | "http_error"
  | "failed"
  | "incomplete"
  | "disconnected"
  | "timed_out"
  | "cancelled"
  | "error"

export interface ChatGptFailure {
  status: ChatGptFailureStatus
  message: string
  http_status?: number
  code?: string
  param?: string
  request_id?: string
  usage_settings?: string
}

export interface ChatGptUsage {
  input_tokens?: number
  output_tokens?: number
  total_tokens?: number
}

export interface ChatGptCompleted {
  status: "completed"
  model: string
  output_text: string
  usage?: ChatGptUsage
  response_id?: string
}

export interface ChatGptModel {
  slug: string
  display_name: string
}

export type ChatGptAskResult = ChatGptCompleted | ChatGptFailure

export type ChatGptModelsResult = { status: "ok"; models: ChatGptModel[] } | ChatGptFailure

export function isFailure(result: { status: string }): result is ChatGptFailure {
  return result.status !== "completed" && result.status !== "ok"
}

const MAX_PROVIDER_TEXT = 500
const JWT_SHAPE = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g

export function sanitizeProviderText(text: string, secrets: readonly string[] = []): string {
  let clean = text.replace(JWT_SHAPE, "[redacted]")
  for (const secret of secrets) {
    if (secret !== "") clean = clean.split(secret).join("[redacted]")
  }
  return clean.length > MAX_PROVIDER_TEXT ? `${clean.slice(0, MAX_PROVIDER_TEXT - 1)}…` : clean
}

export function failure(
  status: ChatGptFailureStatus,
  message: string,
  detail: Omit<ChatGptFailure, "status" | "message"> = {},
): ChatGptFailure {
  return { status, message, ...detail }
}
