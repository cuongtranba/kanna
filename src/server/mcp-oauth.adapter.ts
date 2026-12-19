import {
  registerClient,
  startAuthorization,
  exchangeAuthorization,
  refreshAuthorization,
} from "@modelcontextprotocol/sdk/client/auth.js"
import { OAuthError, ServerError, TemporarilyUnavailableError } from "@modelcontextprotocol/sdk/server/auth/errors.js"
import type {
  OAuthClientInformationFull,
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
  AuthorizationServerMetadata,
} from "@modelcontextprotocol/sdk/shared/auth.js"
import { toError } from "#shared/errors.ts"
import { mcpOAuthRedirectUri } from "#shared/types.ts"
import type { McpServerConfig, McpOAuthState, McpServerTestResult } from "#shared/types.ts"

function causeText(error: Error): string {
  return error.message || error.name
}

type LoopbackClientMetadata = OAuthClientMetadata & { application_type: "native" }

function clientMetadataFor(redirectUri: string): LoopbackClientMetadata {
  return {
    application_type: "native",
    client_name: "Kanna MCP OAuth",
    redirect_uris: [redirectUri],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  }
}

function resolveClient(oauth: McpOAuthState | undefined, issuer: string): OAuthClientInformationMixed | undefined {
  const preRegistered = oauth?.preRegisteredClient
  if (preRegistered?.clientId) {
    return preRegistered.clientSecret
      ? { client_id: preRegistered.clientId, client_secret: preRegistered.clientSecret }
      : { client_id: preRegistered.clientId }
  }
  return oauth?.clientByIssuer?.[issuer]
}

function noDynamicRegistrationError(redirectUri: string): Error {
  return new Error(
    `This authorization server does not support dynamic client registration. Enter the client ID (and client secret, if required) of an OAuth app registered with that provider, with redirect URL ${redirectUri}`,
  )
}

export interface McpOAuthDeps {
  fetchFn?: typeof fetch
  persist: (oauth: McpOAuthState) => void
}

export type StartResult =
  | { kind: "authorizationUrl"; authorizationUrl: string }
  | { kind: "alreadyAuthenticated" }

function requireNetworkUrl(config: McpServerConfig): string {
  if (config.transport === "stdio") throw new Error("oauth not supported for stdio")
  return config.url
}

function resourceMetadataUrl(header: string | null, serverUrl: string): string {
  const m = header?.match(/resource_metadata="([^"]+)"/)
  if (m) return m[1]!
  const u = new URL(serverUrl)
  return `${u.origin}/.well-known/oauth-protected-resource${u.pathname}`
}

interface ResolvedAuthServer {
  issuer: string
  scope: string
  metadata: AuthorizationServerMetadata
}

const REFRESH_SCOPE = "offline_access"

const GOOGLE_ISSUER_ORIGIN = "https://accounts.google.com"
const GOOGLE_REFRESH_PARAMS: Readonly<Record<string, string>> = { access_type: "offline", prompt: "consent" }

function withRefreshTokenRequest(issuer: string, authorizationUrl: URL): URL {
  if (new URL(issuer).origin !== GOOGLE_ISSUER_ORIGIN) return authorizationUrl
  const url = new URL(authorizationUrl)
  for (const [name, value] of Object.entries(GOOGLE_REFRESH_PARAMS)) url.searchParams.set(name, value)
  return url
}

function requestedScope(resourceScopes: readonly string[], metadata: AuthorizationServerMetadata): string {
  const offersRefresh = metadata.scopes_supported?.includes(REFRESH_SCOPE) === true
  const scopes = offersRefresh && !resourceScopes.includes(REFRESH_SCOPE)
    ? [...resourceScopes, REFRESH_SCOPE]
    : resourceScopes
  return scopes.join(" ")
}

async function resolveAuthServer(
  serverUrl: string,
  fetchFn: typeof fetch,
): Promise<ResolvedAuthServer> {
  const probe = await fetchFn(serverUrl, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    signal: AbortSignal.timeout(10_000),
  })
  await probe.body?.cancel()
  const prmUrl = resourceMetadataUrl(probe.headers.get("www-authenticate"), serverUrl)
  const prm: { authorization_servers?: string[]; scopes_supported?: string[] } = await (await fetchFn(prmUrl, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) })).json()
  const issuer = prm.authorization_servers?.[0]
  if (!issuer) throw new Error("protected-resource metadata has no authorization_servers")
  const resourceScopes = prm.scopes_supported ?? []

  const issuerClean = issuer.replace(/\/$/, "")
  const issuerUrl = new URL(issuer)
  const { origin, pathname } = issuerUrl
  const seen = new Set<string>()
  const candidates: string[] = []
  for (const c of [
    `${origin}/.well-known/oauth-authorization-server${pathname}`,
    `${issuerClean}/.well-known/openid-configuration`,
    `${origin}/.well-known/openid-configuration${pathname}`,
    `${origin}/.well-known/oauth-authorization-server`,
    `${origin}/.well-known/openid-configuration`,
  ]) {
    if (!seen.has(c)) { seen.add(c); candidates.push(c) }
  }

  for (const c of candidates) {
    const r = await fetchFn(c, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) })
    const ct = r.headers.get("content-type") ?? ""
    if (r.ok && ct.includes("json")) {
      const metadata: AuthorizationServerMetadata = await r.json()
      if (metadata.authorization_endpoint && metadata.token_endpoint) {
        return { issuer, scope: requestedScope(resourceScopes, metadata), metadata }
      }
    }
  }
  throw new Error("could not resolve authorization-server metadata")
}

export async function startMcpOAuth(
  config: McpServerConfig,
  deps: McpOAuthDeps,
): Promise<StartResult> {
  const fetchFn = deps.fetchFn ?? fetch
  const serverUrl = requireNetworkUrl(config)
  const prev = config.transport === "stdio" ? undefined : config.oauth
  if (prev?.status === "authenticated" && prev.tokens && canStillAuthorize(prev, Date.now())) {
    return { kind: "alreadyAuthenticated" }
  }
  const { issuer, scope, metadata } = await resolveAuthServer(serverUrl, fetchFn)
  const redirectUri = mcpOAuthRedirectUri(prev?.preRegisteredClient)
  let client = resolveClient(prev, issuer)
  let registeredClient: OAuthClientInformationFull | undefined
  if (!client) {
    if (!metadata.registration_endpoint) throw noDynamicRegistrationError(redirectUri)
    registeredClient = await registerClient(issuer, {
      metadata,
      clientMetadata: clientMetadataFor(redirectUri),
      scope,
      fetchFn,
    })
    client = registeredClient
  }
  const state = crypto.randomUUID()
  const started = await startAuthorization(issuer, {
    metadata,
    clientInformation: client,
    redirectUrl: redirectUri,
    scope,
    state,
    resource: new URL(serverUrl),
  })
  const authorizationUrl = withRefreshTokenRequest(issuer, started.authorizationUrl)
  const codeVerifier = started.codeVerifier
  const next: McpOAuthState = {
    enabled: true,
    status: "unauthenticated",
    issuer,
    clientByIssuer: registeredClient
      ? { ...(prev?.clientByIssuer ?? {}), [issuer]: registeredClient }
      : prev?.clientByIssuer,
    preRegisteredClient: prev?.preRegisteredClient,
    tokens: prev?.tokens,
    obtainedAt: prev?.obtainedAt,
    flow: {
      codeVerifier,
      state,
      issuer,
      authorizationUrl: authorizationUrl.toString(),
      metadata,
    },
  }
  deps.persist(next)
  return { kind: "authorizationUrl", authorizationUrl: authorizationUrl.toString() }
}

export interface CompleteDeps {
  fetchFn?: typeof fetch
  persist: (oauth: McpOAuthState) => void
  listTools: (serverUrl: string, accessToken: string) => Promise<number>
}

export async function completeMcpOAuth(
  config: McpServerConfig,
  callbackUrl: string,
  deps: CompleteDeps,
): Promise<McpServerTestResult> {
  const fetchFn = deps.fetchFn ?? fetch
  const oauth = config.transport === "stdio" ? undefined : config.oauth
  const flow = oauth?.flow
  if (!oauth || !flow) throw new Error("no pending OAuth flow; start authentication first")
  const params = new URL(callbackUrl).searchParams
  if (params.get("state") !== flow.state) throw new Error("OAuth state mismatch (possible CSRF)")
  const providerError = params.get("error")
  if (providerError) {
    const message = `authorization was not granted: ${params.get("error_description") ?? providerError}`
    deps.persist({ ...oauth, status: "error", errorMessage: message, flow: undefined })
    return { status: "error", testedAt: new Date().toISOString(), message }
  }
  const code = params.get("code")
  if (!code) throw new Error("callback URL missing authorization code")
  const client = resolveClient(oauth, flow.issuer)
  if (!client) throw new Error("missing registered client for issuer")

  let tokens: OAuthTokens
  try {
    tokens = await exchangeAuthorization(flow.issuer, {
      metadata: flow.metadata,
      clientInformation: client,
      authorizationCode: code,
      codeVerifier: flow.codeVerifier,
      redirectUri: mcpOAuthRedirectUri(oauth.preRegisteredClient),
      resource: new URL(requireNetworkUrl(config)),
      fetchFn,
    })
  } catch (err) {
    const message = `token exchange failed: ${causeText(toError(err))}`
    const next: McpOAuthState = { ...oauth, status: "error", errorMessage: message, flow: undefined }
    deps.persist(next)
    return { status: "error", testedAt: new Date().toISOString(), message }
  }

  const authenticatedState: McpOAuthState = {
    enabled: true,
    status: "authenticated",
    issuer: flow.issuer,
    metadata: flow.metadata,
    clientByIssuer: oauth.clientByIssuer,
    preRegisteredClient: oauth.preRegisteredClient,
    tokens,
    obtainedAt: Date.now(),
    flow: undefined,
  }
  deps.persist(authenticatedState)

  const testedAt = new Date().toISOString()
  try {
    const toolCount = await deps.listTools(requireNetworkUrl(config), tokens.access_token)
    return { status: "ok", testedAt, toolCount }
  } catch (err) {
    return { status: "error", testedAt, message: `authenticated but tool check failed: ${causeText(toError(err))}` }
  }
}

const EXPIRY_SKEW_MS = 60_000

export function bearerUsableUntil(oauth: McpOAuthState): number | null {
  const expiresIn = oauth.tokens?.expires_in
  if (expiresIn === undefined || expiresIn === null) return null
  if (oauth.obtainedAt === undefined) return 0
  return oauth.obtainedAt + expiresIn * 1000 - EXPIRY_SKEW_MS
}

function canStillAuthorize(oauth: McpOAuthState, now: number): boolean {
  if (oauth.tokens?.refresh_token) return true
  const usableUntil = bearerUsableUntil(oauth)
  return usableUntil === null || usableUntil > now
}

export interface EnsureFreshDeps {
  fetchFn?: typeof fetch
  persist: (oauth: McpOAuthState) => Promise<void> | void
  readCurrent: () => McpOAuthState | undefined
  metadataByIssuer?: Record<string, AuthorizationServerMetadata>
}

export function storedMcpOAuth(servers: readonly McpServerConfig[], serverId: string): McpOAuthState | undefined {
  const server = servers.find((s) => s.id === serverId)
  return server?.transport === "stdio" ? undefined : server?.oauth
}

const refreshesInFlight = new Map<string, Promise<string>>()

export function ensureFreshMcpToken(
  config: McpServerConfig,
  deps: EnsureFreshDeps,
): Promise<string> {
  const pending = refreshesInFlight.get(config.id)
  if (pending) return pending
  const run = freshMcpToken(config, deps).finally(() => refreshesInFlight.delete(config.id))
  refreshesInFlight.set(config.id, run)
  return run
}

async function freshMcpToken(
  config: McpServerConfig,
  deps: EnsureFreshDeps,
): Promise<string> {
  const fetchFn = deps.fetchFn ?? fetch
  const oauth = deps.readCurrent()
  if (!oauth?.tokens?.access_token) throw new Error("server is not authenticated")
  const tokens = oauth.tokens
  const usableUntil = bearerUsableUntil(oauth)
  if (usableUntil === null || usableUntil > Date.now()) return tokens.access_token
  if (!tokens.refresh_token) {
    const errorMessage = "access token expired and no refresh token"
    await deps.persist({ ...oauth, status: "error", errorMessage })
    throw new Error(errorMessage)
  }
  const issuer = oauth.issuer
  if (!issuer) throw new Error("missing issuer for refresh")
  const client = resolveClient(oauth, issuer)
  if (!client) throw new Error("missing client for refresh")
  const metadata = deps.metadataByIssuer?.[issuer] ?? oauth.metadata
  const sentRefreshToken = tokens.refresh_token
  let next: OAuthTokens
  try {
    next = await refreshAuthorization(issuer, {
      metadata,
      clientInformation: client,
      refreshToken: sentRefreshToken,
      resource: new URL(requireNetworkUrl(config)),
      fetchFn,
    })
  } catch (err) {
    const error = toError(err)
    const stored = deps.readCurrent()
    if (authorizationServerRejected(error) && stored?.tokens?.refresh_token === sentRefreshToken) {
      await deps.persist({ ...stored, status: "error", errorMessage: `token refresh failed: ${causeText(error)}` })
    }
    throw error
  }
  await deps.persist({
    ...(deps.readCurrent() ?? oauth),
    status: "authenticated",
    tokens: next,
    obtainedAt: Date.now(),
  })
  return next.access_token
}

function authorizationServerRejected(error: Error): boolean {
  return error instanceof OAuthError && !(error instanceof ServerError) && !(error instanceof TemporarilyUnavailableError)
}
