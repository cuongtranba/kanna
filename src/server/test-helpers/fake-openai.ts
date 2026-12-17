import { createHash, randomUUID } from "node:crypto"
import { exportJWK, generateKeyPair, SignJWT } from "jose"
import { CHATGPT_SCOPES, type ChatGptEndpoints } from "#server/chatgpt/chatgpt-endpoints.ts"
import type { JsonObject } from "#shared/json.ts"

export interface FakeRequest {
  method: string
  path: string
  headers: Record<string, string>
  body: string
  query: Record<string, string>
}

export type FakeResponses =
  | { kind: "events"; events: JsonObject[]; hang?: boolean }
  | { kind: "http"; status: number; body: JsonObject; requestId?: string }

export interface FakeOpenAiBehavior {
  clientId: string
  sub: string
  email: string
  scope: string
  denyAuthorize: boolean
  callbackClientId: string | null
  idTokenNonce: string | null
  idTokenAudience: string | null
  accessTtlSeconds: number
  refreshFailure: { status: number; code: string } | null
  revokeStatuses: number[]
  responses: FakeResponses
}

export interface FakeOpenAi {
  endpoints: ChatGptEndpoints
  behavior: FakeOpenAiBehavior
  requests: FakeRequest[]
  requestsTo(path: string): FakeRequest[]
  abortedResponses(): number
  holdRefresh(): { started: Promise<void>; release(): void }
  stop(): Promise<void>
}

export function answerEvents(...deltas: string[]): JsonObject[] {
  return [
    ...deltas.map((delta): JsonObject => ({ type: "response.output_text.delta", delta })),
    {
      type: "response.completed",
      response: { id: "resp_fake_1", model: "gpt-test-1", usage: { input_tokens: 11, output_tokens: 7, total_tokens: 18 } },
    },
  ]
}

const MODELS = [
  { slug: "gpt-test-1", display_name: "GPT Test 1", visibility: "list" },
  { slug: "gpt-hidden", display_name: "Hidden", visibility: "hide" },
]

function sse(events: JsonObject[], hang: boolean, signal: AbortSignal): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(`event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`))
      if (!hang) controller.close()
      else signal.addEventListener("abort", () => controller.close(), { once: true })
    },
  })
  return new Response(stream, { headers: { "content-type": "text/event-stream", "x-request-id": "req-fake-sse" } })
}

export async function startFakeOpenAi(overrides: Partial<FakeOpenAiBehavior> = {}): Promise<FakeOpenAi> {
  const { publicKey, privateKey } = await generateKeyPair("RS256")
  const jwk = { ...(await exportJWK(publicKey)), kid: "fake-key", alg: "RS256", use: "sig" }
  const behavior: FakeOpenAiBehavior = {
    clientId: "oaiapp_fake",
    sub: "user-1",
    email: "owner@example.test",
    scope: CHATGPT_SCOPES.join(" "),
    denyAuthorize: false,
    callbackClientId: null,
    idTokenNonce: null,
    idTokenAudience: null,
    accessTtlSeconds: 3600,
    refreshFailure: null,
    revokeStatuses: [],
    responses: { kind: "events", events: [] },
    ...overrides,
  }
  const requests: FakeRequest[] = []
  const codes = new Map<string, { nonce: string; challenge: string; redirectUri: string; clientId: string; sub: string }>()
  const refreshTokens = new Map<string, { clientId: string; sub: string }>()
  let held: { started: () => void; gate: Promise<void> } | null = null
  let issued = 0
  let aborted = 0

  const signed = async (claims: Record<string, string>, audience: string, nonce: string | null) => {
    const jwt = new SignJWT({ ...claims, ...(nonce === null ? {} : { nonce }) })
      .setProtectedHeader({ alg: "RS256", kid: "fake-key" })
      .setIssuer(endpoints.issuer)
      .setAudience(audience)
      .setSubject(behavior.sub)
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime("2h")
    return jwt.sign(privateKey)
  }

  const issueTokens = async (clientId: string, sub: string, nonce: string | null) => {
    issued += 1
    const refresh = `rt-${issued}-${randomUUID()}`
    refreshTokens.set(refresh, { clientId, sub })
    return {
      access_token: await signed({ kind: "access" }, "https://api.openai.com/v1", null),
      refresh_token: refresh,
      ...(nonce === null ? {} : { id_token: await signed({ email: behavior.email }, behavior.idTokenAudience ?? clientId, behavior.idTokenNonce ?? nonce) }),
      expires_in: behavior.accessTtlSeconds,
      scope: behavior.scope,
    }
  }

  const json = (status: number, body: object) => Response.json(body, { status })

  const authorize = (query: URLSearchParams): Response => {
    const redirect = new URL(query.get("redirect_uri") ?? "")
    redirect.searchParams.set("state", query.get("state") ?? "")
    if (behavior.denyAuthorize) {
      redirect.searchParams.set("error", "access_denied")
      return Response.redirect(redirect.toString(), 302)
    }
    const requested = query.get("client_id") ?? ""
    const clientId = requested === "dynamic_agent_client" ? behavior.clientId : requested
    const code = randomUUID()
    codes.set(code, {
      nonce: query.get("nonce") ?? "",
      challenge: query.get("code_challenge") ?? "",
      redirectUri: query.get("redirect_uri") ?? "",
      clientId,
      sub: behavior.sub,
    })
    redirect.searchParams.set("code", code)
    redirect.searchParams.set("client_id", behavior.callbackClientId ?? clientId)
    return Response.redirect(redirect.toString(), 302)
  }

  const token = async (form: URLSearchParams): Promise<Response> => {
    if (form.get("grant_type") === "authorization_code") {
      const grant = codes.get(form.get("code") ?? "")
      const challenge = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url")
      if (grant === undefined || grant.challenge !== challenge || grant.redirectUri !== form.get("redirect_uri")) {
        return json(400, { error: "invalid_grant" })
      }
      codes.delete(form.get("code") ?? "")
      return json(200, await issueTokens(form.get("client_id") ?? grant.clientId, grant.sub, grant.nonce))
    }
    const gate = held
    if (gate !== null) {
      gate.started()
      await gate.gate
    }
    if (behavior.refreshFailure !== null) return json(behavior.refreshFailure.status, { error: behavior.refreshFailure.code })
    const owner = refreshTokens.get(form.get("refresh_token") ?? "")
    if (owner === undefined) return json(400, { error: "refresh_token_reused" })
    refreshTokens.delete(form.get("refresh_token") ?? "")
    return json(200, await issueTokens(owner.clientId, owner.sub, null))
  }

  const responses = (signal: AbortSignal): Response => {
    const script = behavior.responses
    if (script.kind === "http") return Response.json(script.body, { status: script.status, headers: script.requestId === undefined ? {} : { "x-request-id": script.requestId } })
    signal.addEventListener("abort", () => { aborted += 1 }, { once: true })
    return sse(script.events, script.hang === true, signal)
  }

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url)
      const body = req.method === "POST" ? await req.text() : ""
      requests.push({
        method: req.method,
        path: url.pathname,
        headers: Object.fromEntries(req.headers.entries()),
        body,
        query: Object.fromEntries(url.searchParams.entries()),
      })
      if (url.pathname === "/authorize") return authorize(url.searchParams)
      if (url.pathname === "/token") return token(new URLSearchParams(body))
      if (url.pathname === "/revoke") return json(behavior.revokeStatuses.shift() ?? 200, {})
      if (url.pathname === "/jwks") return json(200, { keys: [jwk] })
      if (url.pathname === "/v1/models") return json(200, { models: MODELS })
      if (url.pathname === "/v1/responses") return responses(req.signal)
      return new Response("not found", { status: 404 })
    },
  })
  const base = `http://127.0.0.1:${server.port}`
  const endpoints: ChatGptEndpoints = {
    issuer: base,
    authorize: `${base}/authorize`,
    token: `${base}/token`,
    revoke: `${base}/revoke`,
    jwks: `${base}/jwks`,
    apiBase: `${base}/v1`,
    resource: `${base}/v1`,
  }

  return {
    endpoints,
    behavior,
    requests,
    requestsTo: (path) => requests.filter((request) => request.path === path),
    abortedResponses: () => aborted,
    holdRefresh() {
      const started = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      held = { started: started.resolve, gate: release.promise }
      return { started: started.promise, release: release.resolve }
    },
    stop: () => server.stop(true),
  }
}
