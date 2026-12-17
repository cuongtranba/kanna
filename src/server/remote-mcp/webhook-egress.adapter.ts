import { lookup } from "node:dns/promises"
import { toError, isRecord } from "#shared/errors.ts"
import { isPubliclyRoutable } from "#server/remote-mcp/webhook-address-policy.ts"

export const EGRESS_TIMEOUT_MS = 10_000
export const EGRESS_MAX_RESPONSE_BYTES = 64 * 1024

export type EgressError = "destination_not_allowed" | "timeout" | "connection_refused" | "tls_error"

export interface EgressRequest {
  url: URL
  headers: Readonly<Record<string, string>>
  body: string
  signal?: AbortSignal
}

export type EgressResult = { ok: true; status: number; body: string } | { ok: false; error: EgressError }

export interface WebhookEgress {
  post(request: EgressRequest): Promise<EgressResult>
}

export interface WebhookEgressPolicy {
  resolve(hostname: string): Promise<readonly string[]>
  permits(hostname: string, address: string): boolean
  ca?: string
}

async function resolveWithDns(hostname: string): Promise<readonly string[]> {
  return (await lookup(hostname, { all: true })).map((entry) => entry.address)
}

export function publicEgressPolicy(resolve: WebhookEgressPolicy["resolve"] = resolveWithDns): WebhookEgressPolicy {
  return { resolve, permits: (_hostname, address) => isPubliclyRoutable(address) }
}

export function allowlistedEgressPolicy(options: {
  resolve: WebhookEgressPolicy["resolve"]
  allowed: Readonly<Record<string, readonly string[]>>
  ca: string
}): WebhookEgressPolicy {
  return {
    resolve: options.resolve,
    permits: (hostname, address) => options.allowed[hostname]?.includes(address) ?? isPubliclyRoutable(address),
    ca: options.ca,
  }
}

function bareHostname(url: URL): string {
  return url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname
}

function pinnedTarget(url: URL, address: string): string {
  const host = address.includes(":") ? `[${address}]` : address
  return `https://${host}${url.port === "" ? "" : `:${url.port}`}${url.pathname}${url.search}`
}

function categorize(error: Error): EgressError {
  const code = isRecord(error) && typeof error.code === "string" ? error.code : ""
  const detail = `${error.name} ${code} ${error.message}`
  if (/timeout|abort/i.test(detail)) return "timeout"
  if (/cert|tls|ssl|self.signed|altname|handshake/i.test(detail)) return "tls_error"
  return "connection_refused"
}

async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader()
  if (reader === undefined) return ""
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < EGRESS_MAX_RESPONSE_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.byteLength
  }
  await reader.cancel()
  return new TextDecoder().decode(Buffer.concat(chunks).subarray(0, EGRESS_MAX_RESPONSE_BYTES))
}

export function createWebhookEgress(policy: WebhookEgressPolicy = publicEgressPolicy()): WebhookEgress {
  return {
    async post({ url, headers, body, signal }) {
      const hostname = bareHostname(url)
      let addresses: readonly string[]
      try {
        addresses = await policy.resolve(hostname)
      } catch {
        return { ok: false, error: "connection_refused" }
      }
      const address = addresses[0]
      if (address === undefined || !addresses.every((candidate) => policy.permits(hostname, candidate))) {
        return { ok: false, error: "destination_not_allowed" }
      }
      const timeout = AbortSignal.timeout(EGRESS_TIMEOUT_MS)
      try {
        const response = await fetch(pinnedTarget(url, address), {
          method: "POST",
          headers: { ...headers, Host: url.host },
          body,
          redirect: "manual",
          signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
          tls: { serverName: hostname, ...(policy.ca === undefined ? {} : { ca: policy.ca }) },
        })
        if (response.status >= 300 && response.status < 400) {
          await response.body?.cancel()
          return { ok: false, error: "destination_not_allowed" }
        }
        return { ok: true, status: response.status, body: await readCapped(response) }
      } catch (error) {
        return { ok: false, error: categorize(toError(error)) }
      }
    },
  }
}
