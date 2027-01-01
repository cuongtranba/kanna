import { isJsonArray, isJsonObject, objectField, parseJsonObject, stringField, type JsonObject, type JsonValue } from "#shared/json.ts"
import { decodeClaudeSessionRecord } from "#server/claude-session-decode.ts"
import type { ClaudeSessionRecord } from "#server/claude-session-types.ts"
import type { CloudPrompt, CloudPromptNews, CloudVerdict } from "#server/cloud-runs/cloud-prompts.ts"

export interface CloudSession {
  readonly sessionId: string
  readonly url: string
}

export type CloudTranscript =
  | { readonly kind: "records"; readonly records: ClaudeSessionRecord[]; readonly resumeAt: string | null }
  | { readonly kind: "unavailable"; readonly reason: string }

export interface CloudCli {
  readTranscript(args: { sessionId: string; resumeAt: string | null }): Promise<CloudTranscript>
  createSession(args: { cwd: string; prompt: string; name: string; model: string | null }): Promise<CloudSession>
  sendMessage(args: { sessionId: string; text: string; cwd: string }): Promise<void>
  bringHere(args: { sessionId: string; cwd: string }): Promise<string>
  readPrompts(args: { sessionId: string; resumeAt: string | null }): Promise<CloudPromptNews | null>
  answerPrompt(args: { sessionId: string; prompt: CloudPrompt; verdict: CloudVerdict }): Promise<void>
}

const ESCAPE_SEQUENCES = /\u001b(?:\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\[[0-9;?<>=]*[A-Za-z]|[()][A-Z0-9]|[=>78])/gu
const SESSION_URL = /https:\/\/claude\.ai\/code\/(session_[A-Za-z0-9_-]+)/u
const NO_REASON = "The Claude CLI gave no reason."

export function spokenOutput(output: string): string {
  return output
    .replace(ESCAPE_SEQUENCES, "")
    .split(/[\r\n]+/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(-8)
    .join("\n")
}

const TRUST_CHOICES = /❯No,exitYes,Itrustthisrepository|No,exit❯Yes,Itrustthisrepository/gu

export function highlightedTrustChoice(output: string): "no" | "yes" | null {
  const shown = output.replace(ESCAPE_SEQUENCES, "").replace(/\s+/gu, "")
  const latest = shown.match(TRUST_CHOICES)?.at(-1)
  if (latest === undefined) return null
  return latest.startsWith("❯") ? "no" : "yes"
}

export function createdSessionOf(output: string): CloudSession {
  const match = SESSION_URL.exec(output.replace(ESCAPE_SEQUENCES, ""))
  if (match?.[1] === undefined) {
    throw new Error(`Claude cloud did not start a session. ${spokenOutput(output) || NO_REASON}`)
  }
  return { sessionId: match[1], url: match[0] }
}

function lastJsonObject(stdout: string): JsonObject | null {
  for (const line of stdout.trim().split("\n").reverse()) {
    const value = parseJsonObject(line)
    if (value) return value
  }
  return null
}

export function followUpFailureOf(stdout: string, exitCode: number, stderr: string): string | null {
  const reply = lastJsonObject(stdout)
  if (reply?.ok === true && exitCode === 0) return null
  const reason = typeof reply?.error === "string" ? reply.error : stderr
  return `Claude cloud did not accept the message. ${reason || NO_REASON}`
}

export function localSessionOf(stdout: string, stderr: string): string {
  const reply = lastJsonObject(stdout)
  if (typeof reply?.session_id === "string" && reply.is_error !== true) return reply.session_id
  const reason = typeof reply?.result === "string" ? reply.result : stderr
  throw new Error(`The cloud session could not be opened on this machine. ${reason || NO_REASON}`)
}

export interface CloudTranscriptPage {
  readonly records: ClaudeSessionRecord[]
  readonly next: string | null
}

export function transcriptPageOf(body: JsonValue | null): CloudTranscriptPage | null {
  if (body === null || !isJsonObject(body)) return null
  const events = body.data
  if (events === undefined || !isJsonArray(events)) return null
  const records = events.flatMap((event) => {
    const payload = isJsonObject(event) ? event.payload : undefined
    const record = payload === undefined ? null : decodeClaudeSessionRecord(payload)
    return record ? [record] : []
  })
  return { records, next: stringField(body, "next_cursor") ?? null }
}

const TRANSCRIPT_REFUSALS: Readonly<Record<number, string>> = {
  401: "The sign-in of the Claude CLI on this machine has expired. Run claude there once to renew it.",
  403: "Claude refused to show this session to this machine.",
  404: "Claude no longer has this session.",
}

export function transcriptRefusalOf(status: number, body: JsonValue | null): string | null {
  const fallback = TRANSCRIPT_REFUSALS[status]
  if (fallback === undefined) return null
  const error = body !== null && isJsonObject(body) ? objectField(body, "error") : null
  return (status === 403 && error ? stringField(error, "message") : undefined) ?? fallback
}
