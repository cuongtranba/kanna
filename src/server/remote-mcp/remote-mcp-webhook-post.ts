import { createHmac, randomBytes } from "node:crypto"
import { MS_PER_SECOND } from "#server/remote-mcp/remote-mcp-follow-view.ts"
import type { EgressError, WebhookEgress } from "#server/remote-mcp/webhook-egress.adapter.ts"

export type CallbackFailureReason = EgressError | "http_4xx" | "http_5xx"

export interface PostFailure {
  reason: CallbackFailureReason
  retryable: boolean
}

export type PostResult = { ok: true; body: string } | { ok: false; failure: PostFailure }

export interface SignedPost {
  url: string
  id: string
  body: string
  secrets: readonly string[]
  subscriptionId: string
  now: () => number
  signal?: AbortSignal
}

export const WEBHOOK_SECRET_PREFIX = "whsec_"
const SECRET_BYTES_MIN = 24
const SECRET_BYTES_MAX = 64
const STANDARD_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const STATUS_GONE = 410
const STATUS_TOO_LARGE = 413
const STATUS_SERVER_ERROR = 500
const STATUS_OK_MIN = 200
const STATUS_OK_END = 300

export function decodeWebhookSecret(secret: string): Buffer | null {
  if (!secret.startsWith(WEBHOOK_SECRET_PREFIX)) return null
  const encoded = secret.slice(WEBHOOK_SECRET_PREFIX.length)
  if (encoded.length % 4 !== 0 || !STANDARD_BASE64.test(encoded)) return null
  const key = Buffer.from(encoded, "base64")
  return key.length >= SECRET_BYTES_MIN && key.length <= SECRET_BYTES_MAX ? key : null
}

export function randomMessageId(prefix: string): string {
  return `${prefix}${randomBytes(12).toString("hex")}`
}

function signatureHeader(id: string, timestamp: string, body: string, secrets: readonly string[]): string {
  return secrets
    .flatMap((secret) => {
      const key = decodeWebhookSecret(secret)
      return key === null ? [] : [`v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`]
    })
    .join(" ")
}

function failureOfStatus(status: number): PostFailure {
  const serverSide = status >= STATUS_SERVER_ERROR
  return {
    reason: serverSide ? "http_5xx" : "http_4xx",
    retryable: status !== STATUS_GONE && status !== STATUS_TOO_LARGE,
  }
}

export async function postSigned(egress: WebhookEgress, post: SignedPost): Promise<PostResult> {
  const timestamp = String(Math.floor(post.now() / MS_PER_SECOND))
  const result = await egress.post({
    url: new URL(post.url),
    body: post.body,
    signal: post.signal,
    headers: {
      "content-type": "application/json",
      "webhook-id": post.id,
      "webhook-timestamp": timestamp,
      "webhook-signature": signatureHeader(post.id, timestamp, post.body, post.secrets),
      "x-mcp-subscription-id": post.subscriptionId,
    },
  })
  if (!result.ok) {
    return { ok: false, failure: { reason: result.error, retryable: result.error !== "destination_not_allowed" } }
  }
  if (result.status >= STATUS_OK_MIN && result.status < STATUS_OK_END) return { ok: true, body: result.body }
  return { ok: false, failure: failureOfStatus(result.status) }
}
