import { createHash, randomBytes } from "node:crypto"
import { createLocalJWKSet, jwtVerify } from "jose"
import { z } from "zod"
import { toError } from "#shared/errors.ts"
import { isJsonObject, objectField, safeJsonParse, stringField, type JsonValue } from "#shared/json.ts"
import { profileIdOf, type ChatGptProfile } from "#server/chatgpt/chatgpt-credentials.ts"
import {
  CHATGPT_AGENT_NAME,
  CHATGPT_CALLBACK_PATH,
  CHATGPT_DYNAMIC_CLIENT_ID,
  CHATGPT_ISSUED_CLIENT_PREFIX,
  CHATGPT_SCOPES,
  type ChatGptEndpoints,
} from "#server/chatgpt/chatgpt-endpoints.ts"
import { sanitizeProviderText } from "#server/chatgpt/chatgpt-result.ts"

const AUTH_REQUEST_TIMEOUT_MS = 30_000
const REFRESH_SKEW_MS = 60_000
const REVOKE_ATTEMPTS = 3
const REVOKE_BACKOFF_MS = 500
const TERMINAL_REFRESH_CODES: ReadonlySet<string> = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
])

export interface ChatGptOAuthEnv {
  endpoints: ChatGptEndpoints
  fetchFn: typeof fetch
  now(): number
}

export interface LoginAttempt {
  state: string
  nonce: string
  verifier: string
  redirectUri: string
  retained: ChatGptProfile | null
}

export type LoginResult =
  | { kind: "signed_in"; profile: ChatGptProfile }
  | { kind: "rejected"; message: string }
  | { kind: "unknown_state" }

export type RefreshResult =
  | { kind: "refreshed"; profile: ChatGptProfile }
  | { kind: "reauth_required" }
  | { kind: "error"; message: string }

export type RevokeResult = { ok: true } | { ok: false; message: string }

type FormResponse =
  | { kind: "response"; status: number; json: JsonValue | null }
  | { kind: "network_error"; message: string }

const tokenResponseSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  id_token: z.string().optional(),
  expires_in: z.number(),
  scope: z.string().optional(),
})

const jwksSchema = z.object({ keys: z.array(z.object({ kty: z.string() }).loose()) })

function randomToken(bytes: number): string {
  return randomBytes(bytes).toString("base64url")
}

export function hasAuthorizationResult(address: string): boolean {
  if (!URL.canParse(address)) return false
  const query = new URL(address).searchParams
  return query.has("code") || query.has("error")
}

export function withoutIdTokenHint(authorizeUrl: string): string {
  const url = new URL(authorizeUrl)
  url.searchParams.delete("id_token_hint")
  return url.toString()
}

export function isAccessTokenFresh(profile: ChatGptProfile, now: number): boolean {
  return profile.accessToken !== null && profile.expiresAt !== null && profile.expiresAt - REFRESH_SKEW_MS > now
}

export function startLogin(input: {
  endpoints: ChatGptEndpoints
  hostId: string
  port: number
  retained: ChatGptProfile | null
  forceConsent: boolean
}): { url: string; attempt: LoginAttempt } {
  const { endpoints, retained } = input
  const attempt: LoginAttempt = {
    state: randomToken(32),
    nonce: randomToken(32),
    verifier: randomToken(48),
    redirectUri: `http://127.0.0.1:${input.port}${CHATGPT_CALLBACK_PATH}`,
    retained,
  }
  const query = new URLSearchParams({
    client_id: retained?.clientId ?? CHATGPT_DYNAMIC_CLIENT_ID,
    ext_agent_host_id: input.hostId,
    response_type: "code",
    redirect_uri: attempt.redirectUri,
    scope: CHATGPT_SCOPES.join(" "),
    resource: endpoints.resource,
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
    code_challenge_method: "S256",
  })
  if (retained === null) query.set("agent_name_hint", CHATGPT_AGENT_NAME)
  if (retained !== null) query.set("id_token_hint", retained.idToken)
  if (input.forceConsent) query.set("prompt", "consent")
  return { url: `${endpoints.authorize}?${query.toString()}`, attempt }
}

async function postForm(env: ChatGptOAuthEnv, url: string, fields: Record<string, string>): Promise<FormResponse> {
  try {
    const response = await env.fetchFn(url, {
      method: "POST",
      body: new URLSearchParams(fields),
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(AUTH_REQUEST_TIMEOUT_MS),
    })
    return { kind: "response", status: response.status, json: safeJsonParse(await response.text()) }
  } catch (error) {
    return { kind: "network_error", message: toError(error).message }
  }
}

function oauthErrorCode(body: JsonValue | null): string | null {
  if (body === null || !isJsonObject(body)) return null
  const nested = objectField(body, "error")
  const candidates = [stringField(body, "error"), nested === null ? undefined : stringField(nested, "code"), stringField(body, "code")]
  return candidates.find((candidate) => candidate !== undefined) ?? null
}

function describeAuthFailure(what: string, response: FormResponse): string {
  if (response.kind === "network_error") return `${what}: network error (${sanitizeProviderText(response.message)})`
  const code = oauthErrorCode(response.json)
  return `${what}: HTTP ${response.status}${code === null ? "" : ` ${sanitizeProviderText(code)}`}`
}

async function verifyIdToken(
  env: ChatGptOAuthEnv,
  idToken: string,
  clientId: string,
  nonce: string,
): Promise<{ sub: string; email?: string } | string> {
  try {
    const jwksResponse = await env.fetchFn(env.endpoints.jwks, { signal: AbortSignal.timeout(AUTH_REQUEST_TIMEOUT_MS) })
    const jwks = createLocalJWKSet(jwksSchema.parse(safeJsonParse(await jwksResponse.text())))
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: env.endpoints.issuer,
      audience: clientId,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat"],
      currentDate: new Date(env.now()),
    })
    if (payload.nonce !== nonce) return "the ID token nonce does not match this sign-in"
    if (typeof payload.sub !== "string" || payload.sub === "") return "the ID token has no subject"
    return { sub: payload.sub, ...(typeof payload.email === "string" ? { email: payload.email } : {}) }
  } catch (error) {
    return `the ID token could not be verified (${sanitizeProviderText(toError(error).message)})`
  }
}

function clientIdProblem(attempt: LoginAttempt, callbackClientId: string | null): string | null {
  if (attempt.retained === null) {
    return callbackClientId?.startsWith(CHATGPT_ISSUED_CLIENT_PREFIX) === true
      ? null
      : "the sign-in did not return an issued client_id"
  }
  return callbackClientId !== null && callbackClientId !== attempt.retained.clientId
    ? "the sign-in returned a different client_id than this profile; use \"kanna chatgpt login --new\" or Add another account in Settings → ChatGPT"
    : null
}

export async function finishLogin(attempt: LoginAttempt, callbackUrl: string, env: ChatGptOAuthEnv): Promise<LoginResult> {
  const query = new URL(callbackUrl).searchParams
  if (query.get("state") !== attempt.state) return { kind: "unknown_state" }
  const providerError = query.get("error")
  if (providerError !== null) {
    const reason = providerError === "access_denied" ? "sign-in was cancelled in ChatGPT" : `ChatGPT returned ${sanitizeProviderText(providerError)}`
    return { kind: "rejected", message: reason }
  }
  const code = query.get("code")
  if (code === null) return { kind: "rejected", message: "the sign-in redirect carried no authorization code" }
  const callbackClientId = query.get("client_id")
  const clientProblem = clientIdProblem(attempt, callbackClientId)
  if (clientProblem !== null) return { kind: "rejected", message: clientProblem }
  const clientId = attempt.retained?.clientId ?? callbackClientId ?? ""

  const exchange = await postForm(env, env.endpoints.token, {
    grant_type: "authorization_code",
    client_id: clientId,
    code,
    code_verifier: attempt.verifier,
    redirect_uri: attempt.redirectUri,
    resource: env.endpoints.resource,
  })
  const tokens = exchange.kind === "response" && exchange.status === 200 ? tokenResponseSchema.safeParse(exchange.json) : null
  if (tokens === null || !tokens.success || tokens.data.id_token === undefined) {
    return { kind: "rejected", message: describeAuthFailure("the token exchange failed", exchange) }
  }
  const identity = await verifyIdToken(env, tokens.data.id_token, clientId, attempt.nonce)
  if (typeof identity === "string") return { kind: "rejected", message: identity }
  if (attempt.retained !== null && identity.sub !== attempt.retained.sub) {
    return { kind: "rejected", message: "this ChatGPT account differs from the profile being re-authorized; use \"kanna chatgpt login --new\" or Add another account in Settings → ChatGPT" }
  }
  const email = identity.email ?? attempt.retained?.email
  return {
    kind: "signed_in",
    profile: {
      id: profileIdOf(clientId, identity.sub),
      clientId,
      sub: identity.sub,
      ...(email === undefined ? {} : { email }),
      idToken: tokens.data.id_token,
      accessToken: tokens.data.access_token,
      refreshToken: tokens.data.refresh_token ?? null,
      expiresAt: env.now() + tokens.data.expires_in * 1000,
      scope: (tokens.data.scope ?? "").split(" ").filter((scope) => scope !== ""),
    },
  }
}

export async function refreshProfile(profile: ChatGptProfile, env: ChatGptOAuthEnv): Promise<RefreshResult> {
  if (profile.refreshToken === null) return { kind: "reauth_required" }
  const response = await postForm(env, env.endpoints.token, {
    grant_type: "refresh_token",
    client_id: profile.clientId,
    refresh_token: profile.refreshToken,
    resource: env.endpoints.resource,
  })
  if (response.kind === "response" && response.status === 200) {
    const tokens = tokenResponseSchema.safeParse(response.json)
    if (tokens.success) {
      return {
        kind: "refreshed",
        profile: {
          ...profile,
          accessToken: tokens.data.access_token,
          refreshToken: tokens.data.refresh_token ?? profile.refreshToken,
          expiresAt: env.now() + tokens.data.expires_in * 1000,
          scope: tokens.data.scope === undefined ? profile.scope : tokens.data.scope.split(" ").filter((scope) => scope !== ""),
        },
      }
    }
  }
  const code = response.kind === "response" ? oauthErrorCode(response.json) : null
  if (response.kind === "response" && response.status < 500 && code !== null && TERMINAL_REFRESH_CODES.has(code)) {
    return { kind: "reauth_required" }
  }
  return { kind: "error", message: describeAuthFailure("the token refresh failed", response) }
}

export async function revokeRefreshToken(
  profile: ChatGptProfile,
  env: ChatGptOAuthEnv,
  wait: (ms: number) => Promise<void>,
): Promise<RevokeResult> {
  if (profile.refreshToken === null) return { ok: true }
  let last = "the revoke request was not sent"
  for (let attempt = 1; attempt <= REVOKE_ATTEMPTS; attempt += 1) {
    const response = await postForm(env, env.endpoints.revoke, {
      token: profile.refreshToken,
      token_type_hint: "refresh_token",
      client_id: profile.clientId,
    })
    if (response.kind === "response" && response.status >= 200 && response.status < 300) return { ok: true }
    last = describeAuthFailure("the token revoke failed", response)
    if (response.kind === "response" && response.status < 500) break
    if (attempt < REVOKE_ATTEMPTS) await wait(REVOKE_BACKOFF_MS * attempt)
  }
  return { ok: false, message: last }
}
