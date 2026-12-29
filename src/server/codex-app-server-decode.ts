
import { isJsonObject, type JsonValue } from "#shared/json.ts"
import type { CodexRequestId } from "#server/codex-app-server-protocol.ts"

export type CodexRequestParams = object

export type OutgoingCodexMessage =
  | { id: CodexRequestId; method: string; params?: CodexRequestParams }
  | { method: string }
  | { id: CodexRequestId; result: JsonValue }
  | { id: CodexRequestId; error: { code?: number; message: string } }

export function decodeNestedId(method: string, reply: JsonValue, key: "thread" | "turn"): string {
  const nested = reply !== null && isJsonObject(reply) ? reply[key] : null
  const id = nested !== null && nested !== undefined && isJsonObject(nested) ? nested.id : null
  if (typeof id !== "string" || id.length === 0) {
    throw new Error(`codex app-server ${method} reply carried no ${key}.id`)
  }
  return id
}

export function isRecoverableResumeError(error: Error): boolean {
  const message = error.message.toLowerCase()
  if (!message.includes("thread/resume")) return false
  return ["not found", "missing thread", "no such thread", "unknown thread", "does not exist"].some((snippet) =>
    message.includes(snippet)
  )
}
