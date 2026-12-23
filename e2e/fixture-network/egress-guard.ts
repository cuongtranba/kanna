import { appendFileSync, readFileSync } from "node:fs"

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"])
const LOCAL_PROTOCOLS: ReadonlySet<string> = new Set(["data:", "blob:", "file:"])
const RELEASE_FEED_URL = "https://api.github.com/repos/cuongtranba/kanna/releases"
const logPath = process.env.KANNA_E2E_EGRESS_LOG
const releaseFeedPath = process.env.KANNA_E2E_RELEASE_FEED
const passthrough = globalThis.fetch

function requestUrl(input: string | URL | Request): URL {
  if (typeof input === "string") return new URL(input)
  if (input instanceof URL) return input
  return new URL(input.url)
}

function record(url: URL, outcome: "served" | "blocked"): void {
  if (logPath) appendFileSync(logPath, `${JSON.stringify({ url: `${url.origin}${url.pathname}`, outcome })}\n`)
}

async function guardedFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = requestUrl(input)
  if (LOCAL_PROTOCOLS.has(url.protocol) || LOOPBACK_HOSTS.has(url.hostname)) return passthrough(input, init)
  if (releaseFeedPath && `${url.origin}${url.pathname}` === RELEASE_FEED_URL) {
    record(url, "served")
    return new Response(readFileSync(releaseFeedPath), { headers: { "content-type": "application/json" } })
  }
  record(url, "blocked")
  throw new TypeError(`e2e egress guard blocked ${url.origin}`)
}

globalThis.fetch = Object.assign(guardedFetch, passthrough)
