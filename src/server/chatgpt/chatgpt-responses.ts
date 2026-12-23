import { z } from "zod"
import { toError } from "#shared/errors.ts"
import { isJsonObject, objectField, safeJsonParse, stringField, type JsonObject, type JsonValue } from "#shared/json.ts"
import { CHATGPT_USAGE_SETTINGS_HINT, CHATGPT_USAGE_SETTINGS_URL } from "#shared/chatgpt/usage-settings.ts"
import {
  failure,
  sanitizeProviderText,
  type ChatGptAskResult,
  type ChatGptFailure,
  type ChatGptModel,
  type ChatGptModelsResult,
  type ChatGptUsage,
} from "#server/chatgpt/chatgpt-result.ts"

export interface ChatGptApiCall {
  fetchFn: typeof fetch
  apiBase: string
  accessToken: string
  timeoutMs: number
  signal: AbortSignal | undefined
}

const USAGE_LIMIT_CODE = "subscription_sharing_usage_limit_exceeded"
const UNAVAILABLE_CODE = "subscription_sharing_usage_unavailable"
const NOT_ELIGIBLE_CODE = "subscription_sharing_user_not_eligible"
const UNSUPPORTED_CODE = "subscription_sharing_unsupported_capability"
const USAGE_LIMIT_MESSAGE = `Your ChatGPT plan usage limit is reached. Check ${CHATGPT_USAGE_SETTINGS_HINT} (${CHATGPT_USAGE_SETTINGS_URL}).`

const modelsSchema = z.object({
  models: z.array(z.object({ slug: z.string(), display_name: z.string().optional(), visibility: z.string().optional() })),
})

const completedSchema = z.object({
  response: z.object({
    id: z.string().optional(),
    model: z.string().optional(),
    usage: z.object({ input_tokens: z.number().optional(), output_tokens: z.number().optional(), total_tokens: z.number().optional() }).optional(),
  }),
})

interface ProviderError {
  code?: string
  message?: string
  param?: string
}

type StreamEnd =
  | { kind: "completed"; event: JsonObject }
  | { kind: "failed"; error: ProviderError }
  | { kind: "incomplete"; reason: string | undefined }
  | { kind: "disconnected" }

function requestIdOf(response: Response): { request_id?: string } {
  const id = response.headers.get("x-request-id")
  return id === null ? {} : { request_id: id }
}

function providerErrorOf(body: JsonValue | null): ProviderError {
  if (body === null || !isJsonObject(body)) return {}
  const error = objectField(body, "error") ?? objectField(objectField(body, "response") ?? {}, "error") ?? body
  const detail = stringField(body, "detail")
  const code = stringField(error, "code")
  const message = stringField(error, "message") ?? detail
  const param = stringField(error, "param")
  return {
    ...(code === undefined ? {} : { code }),
    ...(message === undefined ? {} : { message }),
    ...(param === undefined ? {} : { param }),
  }
}

function mapProviderFailure(
  status: number | undefined,
  error: ProviderError,
  extra: { request_id?: string },
  token: string,
): ChatGptFailure {
  const text = error.message === undefined ? "" : sanitizeProviderText(error.message, [token])
  const detail = {
    ...(status === undefined ? {} : { http_status: status }),
    ...(error.code === undefined ? {} : { code: sanitizeProviderText(error.code, [token]) }),
    ...(error.param === undefined ? {} : { param: sanitizeProviderText(error.param, [token]) }),
    ...extra,
  }
  if (error.code === USAGE_LIMIT_CODE || status === 429) {
    return failure("usage_limit", USAGE_LIMIT_MESSAGE, { ...detail, usage_settings: CHATGPT_USAGE_SETTINGS_URL })
  }
  if (error.code === UNAVAILABLE_CODE || status === 503) {
    return failure("unavailable", text === "" ? "ChatGPT plan usage is temporarily unavailable." : text, detail)
  }
  if (error.code === NOT_ELIGIBLE_CODE && status === 403) {
    return failure("not_eligible", text === "" ? "This ChatGPT account is not eligible for plan usage." : text, detail)
  }
  if (error.code === UNSUPPORTED_CODE && status === 400) {
    return failure("unsupported", text === "" ? "The request uses a capability plan usage does not support." : text, detail)
  }
  if (status === undefined) return failure("failed", text === "" ? "The response failed." : text, detail)
  return failure("http_error", text === "" ? `The OpenAI API answered HTTP ${status}.` : text, detail)
}

async function httpFailure(response: Response, token: string): Promise<ChatGptFailure> {
  const error = providerErrorOf(safeJsonParse(await response.text()))
  return mapProviderFailure(response.status, error, requestIdOf(response), token)
}

async function* sseEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<JsonObject> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  const parseBlock = (block: string): JsonObject | null => {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trimStart())
      .join("\n")
    const json = safeJsonParse(data)
    return json !== null && isJsonObject(json) ? json : null
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll("\r\n", "\n")
      for (let boundary = buffer.indexOf("\n\n"); boundary !== -1; boundary = buffer.indexOf("\n\n")) {
        const event = parseBlock(buffer.slice(0, boundary))
        buffer = buffer.slice(boundary + 2)
        if (event !== null) yield event
      }
    }
    const last = parseBlock(buffer)
    if (last !== null) yield last
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}

async function readStream(body: ReadableStream<Uint8Array>, signal: AbortSignal): Promise<{ end: StreamEnd; text: string }> {
  let text = ""
  try {
    for await (const event of sseEvents(body)) {
      const type = stringField(event, "type")
      if (type === "response.output_text.delta") text += stringField(event, "delta") ?? ""
      else if (type === "response.completed") return { end: { kind: "completed", event }, text }
      else if (type === "response.failed" || type === "error") return { end: { kind: "failed", error: providerErrorOf(event) }, text }
      else if (type === "response.incomplete") {
        const details = objectField(objectField(event, "response") ?? {}, "incomplete_details")
        return { end: { kind: "incomplete", reason: details === null ? undefined : stringField(details, "reason") }, text }
      }
    }
  } catch (error) {
    if (signal.aborted) throw error
  }
  return { end: { kind: "disconnected" }, text }
}

function usageOf(source: NonNullable<z.output<typeof completedSchema>["response"]["usage"]>): ChatGptUsage {
  return {
    ...(source.input_tokens === undefined ? {} : { input_tokens: source.input_tokens }),
    ...(source.output_tokens === undefined ? {} : { output_tokens: source.output_tokens }),
    ...(source.total_tokens === undefined ? {} : { total_tokens: source.total_tokens }),
  }
}

function completedResult(event: JsonObject, text: string, requested: string): ChatGptAskResult {
  const parsed = completedSchema.safeParse(event)
  if (!parsed.success) return failure("failed", "The completed response was malformed.")
  const { id, model, usage } = parsed.data.response
  return {
    status: "completed",
    model: model ?? requested,
    output_text: text,
    ...(usage === undefined ? {} : { usage: usageOf(usage) }),
    ...(id === undefined ? {} : { response_id: id }),
  }
}

async function withDeadline<T>(call: ChatGptApiCall, run: (signal: AbortSignal) => Promise<T>): Promise<T | ChatGptFailure> {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, call.timeoutMs)
  const onAbort = () => controller.abort()
  call.signal?.addEventListener("abort", onAbort, { once: true })
  if (call.signal?.aborted === true) controller.abort()
  try {
    return await run(controller.signal)
  } catch (error) {
    if (!controller.signal.aborted) return failure("error", `The OpenAI API request failed: ${sanitizeProviderText(toError(error).message, [call.accessToken])}`)
    return timedOut ? failure("timed_out", "The ChatGPT call timed out.") : failure("cancelled", "The ChatGPT call was cancelled.")
  } finally {
    clearTimeout(timer)
    call.signal?.removeEventListener("abort", onAbort)
  }
}

function bearer(call: ChatGptApiCall): Record<string, string> {
  return { authorization: `Bearer ${call.accessToken}`, accept: "application/json" }
}

export async function listChatGptModels(call: ChatGptApiCall): Promise<ChatGptModelsResult> {
  return withDeadline<ChatGptModelsResult>(call, async (signal) => {
    const response = await call.fetchFn(`${call.apiBase}/models`, { headers: bearer(call), signal })
    if (!response.ok) return httpFailure(response, call.accessToken)
    const parsed = modelsSchema.safeParse(safeJsonParse(await response.text()))
    if (!parsed.success) return failure("error", "The models response was malformed.", requestIdOf(response))
    const models: ChatGptModel[] = parsed.data.models
      .filter((model) => model.visibility === "list")
      .map((model) => ({ slug: model.slug, display_name: model.display_name ?? model.slug }))
    return { status: "ok", models }
  })
}

export async function askChatGpt(call: ChatGptApiCall, model: string, prompt: string): Promise<ChatGptAskResult> {
  return withDeadline<ChatGptAskResult>(call, async (signal) => {
    const response = await call.fetchFn(`${call.apiBase}/responses`, {
      method: "POST",
      headers: { ...bearer(call), "content-type": "application/json", accept: "text/event-stream" },
      body: JSON.stringify({
        model,
        input: [{ role: "user", content: [{ type: "input_text", text: prompt }] }],
        store: false,
        stream: true,
      }),
      signal,
    })
    if (!response.ok) return httpFailure(response, call.accessToken)
    const ids = requestIdOf(response)
    if (response.body === null) return failure("disconnected", "The response stream was empty.", ids)
    const { end, text } = await readStream(response.body, signal)
    if (end.kind === "completed") return completedResult(end.event, text, model)
    if (end.kind === "failed") return mapProviderFailure(undefined, end.error, ids, call.accessToken)
    if (end.kind === "incomplete") return failure("incomplete", `The response was incomplete${end.reason === undefined ? "" : `: ${sanitizeProviderText(end.reason)}`}.`, ids)
    return failure("disconnected", "The response stream ended before it completed.", ids)
  })
}
