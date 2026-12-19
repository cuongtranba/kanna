import { test, expect } from "vite-plus/test"
import { startMcpOAuth, ensureFreshMcpToken } from "#server/mcp-oauth.adapter.ts"
import type { McpServerConfig, McpOAuthState } from "#shared/types.ts"
import type { OAuthClientInformationFull, OAuthTokens, AuthorizationServerMetadata } from "@modelcontextprotocol/sdk/shared/auth.js"

function storedOf(cfg: McpServerConfig): () => McpOAuthState | undefined {
  return () => (cfg.transport === "stdio" ? undefined : cfg.oauth)
}

function baseConfig(): McpServerConfig {
  return {
    id: "s1",
    name: "design",
    enabled: true,
    createdAt: "2026-06-29T00:00:00Z",
    updatedAt: "2026-06-29T00:00:00Z",
    lastTest: { status: "untested" },
    transport: "http",
    url: "https://example.test/v1/mcp",
    headers: {},
    oauth: { enabled: true, status: "unauthenticated" },
  }
}

function fakeFetch(): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString()
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
    if (url === "https://example.test/v1/mcp" && init?.method === "POST" && !(init.headers as Record<string, string>)?.Authorization) {
      return new Response("unauthorized", {
        status: 401,
        headers: {
          "www-authenticate":
            'Bearer resource_metadata="https://example.test/v1/.well-known/oauth-protected-resource"',
        },
      })
    }
    if (url === "https://example.test/v1/.well-known/oauth-protected-resource") {
      return json({ authorization_servers: ["https://as.test/v1/mcp"], scopes_supported: ["a", "b"] })
    }
    if (url === "https://as.test/.well-known/oauth-authorization-server/v1/mcp") {
      return new Response("not found", { status: 404 })
    }
    if (url === "https://as.test/v1/mcp/.well-known/openid-configuration") {
      return json({
        issuer: "https://as.test/v1/mcp",
        authorization_endpoint: "https://as.test/oauth/authorize",
        token_endpoint: "https://as.test/oauth/token",
        registration_endpoint: "https://as.test/oauth/register",
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
      })
    }
    if (url === "https://as.test/oauth/register") {
      return json({ client_id: "client-123", redirect_uris: ["http://localhost:8765/callback"] }, 201)
    }
    throw new Error(`unexpected fetch: ${  url}`)
  }) as unknown as typeof fetch
}

test("startMcpOAuth discovers AS, registers, and returns an authorization URL", async () => {
  const cfg = baseConfig()
  const persisted: McpOAuthState[] = []
  const result = await startMcpOAuth(cfg, {
    fetchFn: fakeFetch(),
    persist: (oauth: McpOAuthState) => persisted.push(oauth),
  })
  expect(result.kind).toBe("authorizationUrl")
  if (result.kind !== "authorizationUrl") throw new Error("unreachable")
  const u = new URL(result.authorizationUrl)
  expect(u.origin + u.pathname).toBe("https://as.test/oauth/authorize")
  expect(u.searchParams.get("client_id")).toBe("client-123")
  expect(u.searchParams.get("code_challenge_method")).toBe("S256")
  expect(u.searchParams.get("resource")).toBe("https://example.test/v1/mcp")
  const last = persisted.at(-1)
  expect(typeof last?.flow?.state).toBe("string")
  expect((last?.flow?.state ?? "").length).toBeGreaterThan(20)
  expect(typeof last?.flow?.codeVerifier).toBe("string")
  expect((last?.flow?.codeVerifier ?? "").length).toBeGreaterThan(20)
  expect(last?.issuer).toBe("https://as.test/v1/mcp")
})

test("registers as a native client, so an AS that refuses a web client a loopback redirect still accepts Kanna", async () => {
  const lenient = fakeFetch()
  const strictAs = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString()
    if (url === "https://as.test/oauth/register" && !String(init?.body).includes('"application_type":"native"')) {
      return new Response(
        JSON.stringify({ error: "invalid_redirect_uri", error_description: "web clients require https redirect URIs" }),
        { status: 400, headers: { "content-type": "application/json" } },
      )
    }
    return lenient(input, init)
  }) as typeof fetch

  const result = await startMcpOAuth(baseConfig(), { fetchFn: strictAs, persist: () => { } })

  expect(result.kind).toBe("authorizationUrl")
})

function withAsScopes(scopesSupported: string[]): { fetchFn: typeof fetch; registrations: string[] } {
  const base = fakeFetch()
  const registrations: string[] = []
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString()
    if (url === "https://as.test/v1/mcp/.well-known/openid-configuration") {
      return new Response(
        JSON.stringify({
          issuer: "https://as.test/v1/mcp",
          authorization_endpoint: "https://as.test/oauth/authorize",
          token_endpoint: "https://as.test/oauth/token",
          registration_endpoint: "https://as.test/oauth/register",
          response_types_supported: ["code"],
          code_challenge_methods_supported: ["S256"],
          scopes_supported: scopesSupported,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    }
    if (url === "https://as.test/oauth/register") registrations.push(String(init?.body))
    return base(input, init)
  }) as typeof fetch
  return { fetchFn, registrations }
}

async function requestedScope(fetchFn: typeof fetch): Promise<string | null> {
  const result = await startMcpOAuth(baseConfig(), { fetchFn, persist: () => { } })
  if (result.kind !== "authorizationUrl") throw new Error("expected an authorization URL")
  return new URL(result.authorizationUrl).searchParams.get("scope")
}

test("asks for offline_access when the authorization server offers it, so a short-lived token can be refreshed", async () => {
  const { fetchFn, registrations } = withAsScopes(["a", "b", "openid", "offline_access"])

  const scope = await requestedScope(fetchFn)

  expect(scope?.split(" ")).toEqual(["a", "b", "offline_access"])
  expect(registrations.at(-1)).toContain('"scope":"a b offline_access"')
})

test("does not ask for offline_access when the authorization server does not offer it", async () => {
  const { fetchFn } = withAsScopes(["a", "b"])

  expect(await requestedScope(fetchFn)).toBe("a b")
})

test("startMcpOAuth returns alreadyAuthenticated when tokens are present", async () => {
  const cfg: McpServerConfig = {
    id: "s1",
    name: "design",
    enabled: true,
    createdAt: "2026-06-29T00:00:00Z",
    updatedAt: "2026-06-29T00:00:00Z",
    lastTest: { status: "untested" },
    transport: "http",
    url: "https://example.test/v1/mcp",
    headers: {},
    oauth: {
      enabled: true,
      status: "authenticated",
      tokens: {
        access_token: "tok",
        token_type: "Bearer",
      },
    },
  }
  const fetchThatThrows = (() => {
    throw new Error("fetch must not be called for alreadyAuthenticated")
  }) as unknown as typeof fetch

  const result = await startMcpOAuth(cfg, {
    fetchFn: fetchThatThrows,
    persist: (_oauth: McpOAuthState) => { },
  })
  expect(result.kind).toBe("alreadyAuthenticated")
})

test("startMcpOAuth starts a new flow when the stored token has expired and cannot be refreshed", async () => {
  const cfg = baseConfig()
  if (cfg.transport === "stdio") throw new Error("unreachable")
  cfg.oauth = {
    enabled: true,
    status: "authenticated",
    tokens: { access_token: "dead", token_type: "Bearer", expires_in: 900 },
    obtainedAt: Date.now() - 3_600_000,
  }

  const result = await startMcpOAuth(cfg, { fetchFn: fakeFetch(), persist: () => { } })

  expect(result.kind).toBe("authorizationUrl")
})

test("startMcpOAuth falls through SPA-HTML candidate to working openid-config", async () => {
  const spaFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString()
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

    if (url === "https://example.test/v1/mcp" && init?.method === "POST") {
      return new Response("unauthorized", {
        status: 401,
        headers: {
          "www-authenticate":
            'Bearer resource_metadata="https://example.test/v1/.well-known/oauth-protected-resource"',
        },
      })
    }
    if (url === "https://example.test/v1/.well-known/oauth-protected-resource") {
      return json({ authorization_servers: ["https://as.test/"], scopes_supported: ["read"] })
    }
    if (url === "https://as.test/.well-known/oauth-authorization-server/") {
      return new Response("<html>SPA</html>", { status: 200, headers: { "content-type": "text/html" } })
    }
    if (url === "https://as.test/.well-known/openid-configuration") {
      return json({
        issuer: "https://as.test/",
        authorization_endpoint: "https://as.test/oauth/authorize",
        token_endpoint: "https://as.test/oauth/token",
        registration_endpoint: "https://as.test/oauth/register",
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
      })
    }
    if (url === "https://as.test/oauth/register") {
      return json({ client_id: "spa-client", redirect_uris: ["http://localhost:8765/callback"] }, 201)
    }
    throw new Error(`unexpected fetch in spaFetch: ${  url}`)
  }) as unknown as typeof fetch

  const cfg = baseConfig()
  const persisted: McpOAuthState[] = []
  const result = await startMcpOAuth(cfg, {
    fetchFn: spaFetch,
    persist: (oauth: McpOAuthState) => persisted.push(oauth),
  })
  expect(result.kind).toBe("authorizationUrl")
  if (result.kind !== "authorizationUrl") throw new Error("unreachable")
  const u = new URL(result.authorizationUrl)
  expect(u.origin + u.pathname).toBe("https://as.test/oauth/authorize")
  expect(persisted.at(-1)?.issuer).toBe("https://as.test/")
})

test("startMcpOAuth derives PRM URL from serverUrl when www-authenticate header is absent", async () => {
  const noHeaderFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString()
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

    if (url === "https://example.test/v1/mcp" && init?.method === "POST") {
      return new Response("unauthorized", { status: 401 })
    }
    if (url === "https://example.test/.well-known/oauth-protected-resource/v1/mcp") {
      return json({ authorization_servers: ["https://as2.test/"], scopes_supported: ["openid"] })
    }
    if (url === "https://as2.test/.well-known/oauth-authorization-server/") {
      return new Response("not found", { status: 404 })
    }
    if (url === "https://as2.test/.well-known/openid-configuration") {
      return json({
        issuer: "https://as2.test/",
        authorization_endpoint: "https://as2.test/oauth/authorize",
        token_endpoint: "https://as2.test/oauth/token",
        registration_endpoint: "https://as2.test/oauth/register",
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
      })
    }
    if (url === "https://as2.test/oauth/register") {
      return json({ client_id: "no-header-client", redirect_uris: ["http://localhost:8765/callback"] }, 201)
    }
    throw new Error(`unexpected fetch in noHeaderFetch: ${  url}`)
  }) as unknown as typeof fetch

  const cfg = baseConfig()
  const persisted: McpOAuthState[] = []
  const result = await startMcpOAuth(cfg, {
    fetchFn: noHeaderFetch,
    persist: (oauth: McpOAuthState) => persisted.push(oauth),
  })
  expect(result.kind).toBe("authorizationUrl")
  if (result.kind !== "authorizationUrl") throw new Error("unreachable")
  const u = new URL(result.authorizationUrl)
  expect(u.origin + u.pathname).toBe("https://as2.test/oauth/authorize")
  expect(persisted.at(-1)?.issuer).toBe("https://as2.test/")
})

import { completeMcpOAuth } from "#server/mcp-oauth.adapter.ts"

function authedConfigWithFlow(): McpServerConfig {
  return {
    id: "s1",
    name: "design",
    enabled: true,
    createdAt: "2026-06-29T00:00:00Z",
    updatedAt: "2026-06-29T00:00:00Z",
    lastTest: { status: "untested" },
    transport: "http",
    url: "https://example.test/v1/mcp",
    headers: {},
    oauth: {
      enabled: true,
      status: "unauthenticated",
      issuer: "https://as.test/v1/mcp",
      clientByIssuer: {
        "https://as.test/v1/mcp": { client_id: "client-123", redirect_uris: ["http://localhost:8765/callback"] } as unknown as OAuthClientInformationFull,
      },
      flow: {
        codeVerifier: "verifier-xyz",
        state: "state-abc",
        issuer: "https://as.test/v1/mcp",
        authorizationUrl: "https://as.test/oauth/authorize?...",
        metadata: {
          issuer: "https://as.test/v1/mcp",
          authorization_endpoint: "https://as.test/oauth/authorize",
          token_endpoint: "https://as.test/oauth/token",
        } as unknown as AuthorizationServerMetadata,
      },
    },
  }
}

function tokenFetch(): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input.toString()
    if (url === "https://as.test/oauth/token") {
      return new Response(
        JSON.stringify({ access_token: "AT", refresh_token: "RT", token_type: "Bearer", expires_in: 28800, scope: "a b" }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    }
    throw new Error(`unexpected fetch: ${  url}`)
  }) as unknown as typeof fetch
}

test("completeMcpOAuth rejects on state mismatch", async () => {
  const cfg = authedConfigWithFlow()
  await expect(
    completeMcpOAuth(cfg, "http://localhost:8765/callback?code=C&state=WRONG", {
      fetchFn: tokenFetch(),
      persist: () => {},
      listTools: async () => 20,
    }),
  ).rejects.toThrow(/state/i)
})

test("completeMcpOAuth exchanges code, persists tokens, returns ok", async () => {
  const cfg = authedConfigWithFlow()
  let saved: McpOAuthState | undefined
  const result = await completeMcpOAuth(cfg, "http://localhost:8765/callback?code=C&state=state-abc", {
    fetchFn: tokenFetch(),
    persist: (o: McpOAuthState) => { saved = o },
    listTools: async () => 20,
  })
  expect(result.status).toBe("ok")
  if (result.status !== "ok") throw new Error("unreachable")
  expect(result.toolCount).toBe(20)
  expect(saved?.status).toBe("authenticated")
  expect(saved?.issuer).toBe("https://as.test/v1/mcp")
  expect(saved?.tokens?.access_token).toBe("AT")
  expect(saved?.tokens?.refresh_token).toBe("RT")
  expect(saved?.flow).toBeUndefined()
})


test("completeMcpOAuth returns error and persists error state when token exchange fails", async () => {
  const cfg = authedConfigWithFlow()
  const persistedStates: McpOAuthState[] = []
  const failingFetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input.toString()
    if (url === "https://as.test/oauth/token") {
      return new Response(JSON.stringify({ error: "invalid_grant", error_description: "refresh token revoked" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      })
    }
    throw new Error(`unexpected fetch: ${  url}`)
  }) as unknown as typeof fetch

  const result = await completeMcpOAuth(
    cfg,
    "http://localhost:8765/callback?code=C&state=state-abc",
    {
      fetchFn: failingFetch,
      persist: (o: McpOAuthState) => { persistedStates.push(o) },
      listTools: async () => { throw new Error("should not be called") },
    },
  )
  expect(result.status).toBe("error")
  expect(persistedStates.length).toBeGreaterThan(0)
  const last = persistedStates.at(-1)!
  expect(last.status).toBe("error")
  expect(last.flow).toBeUndefined()
  expect(last.errorMessage).toMatch(/^token exchange failed: .*refresh token revoked/)
})

test("completeMcpOAuth rejects when callback URL has no code", async () => {
  const cfg = authedConfigWithFlow()
  await expect(
    completeMcpOAuth(
      cfg,
      "http://localhost:8765/callback?state=state-abc",
      {
        fetchFn: tokenFetch(),
        persist: () => {},
        listTools: async () => 0,
      },
    ),
  ).rejects.toThrow(/code/i)
})

test("completeMcpOAuth rejects when no registered client for issuer", async () => {
  const cfg = authedConfigWithFlow()
  if (cfg.transport !== "stdio" && cfg.oauth) {
    cfg.oauth = { ...cfg.oauth, clientByIssuer: {} }
  }
  await expect(
    completeMcpOAuth(
      cfg,
      "http://localhost:8765/callback?code=C&state=state-abc",
      {
        fetchFn: tokenFetch(),
        persist: () => {},
        listTools: async () => 0,
      },
    ),
  ).rejects.toThrow(/client/i)
})

test("completeMcpOAuth keeps tokens when listTools throws (Fix 1)", async () => {
  const cfg = authedConfigWithFlow()
  const persistedStates: McpOAuthState[] = []
  const result = await completeMcpOAuth(
    cfg,
    "http://localhost:8765/callback?code=C&state=state-abc",
    {
      fetchFn: tokenFetch(),
      persist: (o: McpOAuthState) => { persistedStates.push(o) },
      listTools: async () => { throw new Error("connection refused") },
    },
  )
  expect(result.status).toBe("error")
  if (result.status !== "error") throw new Error("unreachable")
  expect(result.message).toBe("authenticated but tool check failed: connection refused")
  const last = persistedStates.at(-1)!
  expect(last.status).toBe("authenticated")
  expect(last.tokens?.access_token).toBe("AT")
})

function authedTokenConfig(obtainedAt: number, expiresIn: number, accessToken = "OLD"): McpServerConfig {
  const c = authedConfigWithFlow()
  if (c.transport !== "stdio") {
    c.oauth = {
      enabled: true,
      status: "authenticated",
      issuer: "https://as.test/v1/mcp",
      clientByIssuer: {
        "https://as.test/v1/mcp": { client_id: "client-123", redirect_uris: [new URL("http://localhost:8765/callback")] } as unknown as OAuthClientInformationFull,
      },
      tokens: { access_token: accessToken, refresh_token: "RT", token_type: "Bearer", expires_in: expiresIn } as unknown as OAuthTokens,
      obtainedAt,
    }
  }
  return c
}

test("ensureFreshMcpToken returns cached token when still valid", async () => {
  const cfg = authedTokenConfig(Date.now(), 28800)
  let persisted = false
  const token = await ensureFreshMcpToken(cfg, {
    readCurrent: storedOf(cfg),
    fetchFn: (() => { throw new Error("should not refresh") }) as unknown as typeof fetch,
    persist: () => { persisted = true },
    metadataByIssuer: { "https://as.test/v1/mcp": { token_endpoint: "https://as.test/oauth/token" } as unknown as AuthorizationServerMetadata },
  })
  expect(token).toBe("OLD")
  expect(persisted).toBe(false)
})

test("ensureFreshMcpToken refreshes and persists rotated tokens when expired", async () => {
  const cfg = authedTokenConfig(Date.now() - 30000 * 1000, 28800)
  let saved: McpOAuthState | undefined
  const token = await ensureFreshMcpToken(cfg, {
    readCurrent: storedOf(cfg),
    fetchFn: tokenFetch(),
    persist: (o: McpOAuthState) => { saved = o },
    metadataByIssuer: { "https://as.test/v1/mcp": { token_endpoint: "https://as.test/oauth/token" } as unknown as AuthorizationServerMetadata },
  })
  expect(token).toBe("AT")
  expect(saved?.status).toBe("authenticated")
  expect(saved?.tokens?.access_token).toBe("AT")
  expect(saved?.tokens?.refresh_token).toBe("RT")
  expect(saved?.obtainedAt).toBeGreaterThan(0)
})

test("ensureFreshMcpToken throws when not authenticated", async () => {
  const cfg = baseConfig()
  await expect(
    ensureFreshMcpToken(cfg, {
    readCurrent: storedOf(cfg), persist: () => {}, metadataByIssuer: {} }),
  ).rejects.toThrow(/not authenticated/i)
})

test("ensureFreshMcpToken throws when expired and no refresh_token", async () => {
  const cfg = authedTokenConfig(Date.now() - 30000 * 1000, 100, "EXPIRED")
  if (cfg.transport !== "stdio" && cfg.oauth) {
    const { refresh_token: _dropped, ...tokensWithoutRefresh } = cfg.oauth.tokens as OAuthTokens & { refresh_token?: string }
    cfg.oauth = {
      ...cfg.oauth,
      tokens: tokensWithoutRefresh as OAuthTokens,
    }
  }
  const persisted: McpOAuthState[] = []
  await expect(
    ensureFreshMcpToken(cfg, {
    readCurrent: storedOf(cfg),
      fetchFn: (() => { throw new Error("should not fetch") }) as unknown as typeof fetch,
      persist: (oauth) => { persisted.push(oauth) },
      metadataByIssuer: { "https://as.test/v1/mcp": { token_endpoint: "https://as.test/oauth/token" } as unknown as AuthorizationServerMetadata },
    }),
  ).rejects.toThrow(/no refresh token/i)
  expect(persisted.at(-1)?.status).toBe("error")
})

test("ensureFreshMcpToken persists error state when refresh endpoint returns error", async () => {
  const cfg = authedTokenConfig(Date.now() - 30000 * 1000, 100, "STALE")
  const failRefreshFetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input.toString()
    if (url === "https://as.test/oauth/token") {
      return new Response(JSON.stringify({ error: "invalid_grant", error_description: "refresh token revoked" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      })
    }
    throw new Error(`unexpected fetch: ${  url}`)
  }) as unknown as typeof fetch

  const persistedStates: McpOAuthState[] = []
  await expect(
    ensureFreshMcpToken(cfg, {
    readCurrent: storedOf(cfg),
      fetchFn: failRefreshFetch,
      persist: (o: McpOAuthState) => { persistedStates.push(o) },
      metadataByIssuer: { "https://as.test/v1/mcp": { token_endpoint: "https://as.test/oauth/token" } as unknown as AuthorizationServerMetadata },
    }),
  ).rejects.toThrow()
  expect(persistedStates.length).toBeGreaterThan(0)
  expect(persistedStates.at(-1)!.status).toBe("error")
  expect(persistedStates.at(-1)!.errorMessage).toMatch(/^token refresh failed: .*refresh token revoked/)
})

test("a refresh that cannot reach the authorization server leaves the server authenticated, so the next session retries it", async () => {
  const cfg = authedTokenConfig(Date.now() - 30000 * 1000, 100, "STALE")
  const unreachable: typeof fetch = Object.assign(
    async (): Promise<Response> => {
      throw new TypeError("getaddrinfo ENOTFOUND as.test")
    },
    { preconnect: fetch.preconnect },
  )
  const metadata: AuthorizationServerMetadata = {
    issuer: "https://as.test/v1/mcp",
    authorization_endpoint: "https://as.test/oauth/authorize",
    token_endpoint: "https://as.test/oauth/token",
    response_types_supported: ["code"],
  }
  const persisted: McpOAuthState[] = []

  await expect(
    ensureFreshMcpToken(cfg, {
    readCurrent: storedOf(cfg),
      fetchFn: unreachable,
      persist: (oauth) => { persisted.push(oauth) },
      metadataByIssuer: { "https://as.test/v1/mcp": metadata },
    }),
  ).rejects.toThrow(/ENOTFOUND/)
  expect(persisted.filter((oauth) => oauth.status !== "authenticated")).toEqual([])
})

test("ensureFreshMcpToken returns cached token without refresh when expires_in is absent", async () => {
  const cfg = authedTokenConfig(Date.now() - 30000 * 1000, 0, "FOREVER")
  if (cfg.transport !== "stdio" && cfg.oauth) {
    const { expires_in: _dropped, ...tokensWithoutExpiry } = cfg.oauth.tokens as OAuthTokens & { expires_in?: number }
    cfg.oauth = {
      ...cfg.oauth,
      tokens: tokensWithoutExpiry as OAuthTokens,
    }
  }

  const fetchThatThrows = (() => {
    throw new Error("fetch must not be called for non-expiring token")
  }) as unknown as typeof fetch

  let persistCalled = false
  const token = await ensureFreshMcpToken(cfg, {
    readCurrent: storedOf(cfg),
    fetchFn: fetchThatThrows,
    persist: () => { persistCalled = true },
    metadataByIssuer: { "https://as.test/v1/mcp": { token_endpoint: "https://as.test/oauth/token" } as unknown as AuthorizationServerMetadata },
  })
  expect(token).toBe("FOREVER")
  expect(persistCalled).toBe(false)
})

test("completeMcpOAuth persists AS metadata for later refresh", async () => {
  const cfg = authedConfigWithFlow()
  let saved: McpOAuthState | undefined
  await completeMcpOAuth(cfg, "http://localhost:8765/callback?code=C&state=state-abc", {
    fetchFn: tokenFetch(),
    persist: (o: McpOAuthState) => { saved = o },
    listTools: async () => 20,
  })
  expect(saved?.metadata).toBeDefined()
  expect((saved?.metadata as { token_endpoint?: string }).token_endpoint).toBe("https://as.test/oauth/token")
})

test("ensureFreshMcpToken refreshes using persisted oauth.metadata when metadataByIssuer is absent", async () => {
  const cfg = authedTokenConfig(Date.now() - 30000 * 1000, 28800)
  if (cfg.transport !== "stdio" && cfg.oauth) {
    cfg.oauth = {
      ...cfg.oauth,
      metadata: { token_endpoint: "https://as.test/oauth/token" } as unknown as AuthorizationServerMetadata,
    }
  }
  let saved: McpOAuthState | undefined
  const token = await ensureFreshMcpToken(cfg, {
    readCurrent: storedOf(cfg),
    fetchFn: tokenFetch(),
    persist: (o: McpOAuthState) => { saved = o },
  })
  expect(token).toBe("AT")
  expect(saved?.status).toBe("authenticated")
  expect(saved?.metadata).toEqual({ token_endpoint: "https://as.test/oauth/token" } as unknown as AuthorizationServerMetadata)
})

interface SlackLikeAs {
  fetchFn: typeof fetch
  registrations: string[]
  tokenBodies: URLSearchParams[]
}

function slackLikeAs(): SlackLikeAs {
  const registrations: string[] = []
  const tokenBodies: URLSearchParams[] = []
  const json = (body: object, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString()
    if (url === "https://mcp.test/mcp" && init?.method === "POST") {
      return new Response("unauthorized", {
        status: 401,
        headers: { "www-authenticate": 'Bearer resource_metadata="https://mcp.test/.well-known/oauth-protected-resource"' },
      })
    }
    if (url === "https://mcp.test/.well-known/oauth-protected-resource") {
      return json({ authorization_servers: ["https://as.slack.test"], scopes_supported: ["search:read"] })
    }
    if (url === "https://as.slack.test/.well-known/oauth-authorization-server/") {
      return json({
        issuer: "https://as.slack.test",
        authorization_endpoint: "https://as.slack.test/oauth/v2_user/authorize",
        token_endpoint: "https://as.slack.test/api/oauth.v2.user.access",
        token_endpoint_auth_methods_supported: ["client_secret_post"],
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
      })
    }
    if (url === "https://as.slack.test/oauth/register") {
      registrations.push(String(init?.body))
      return json({ client_id: "dcr-client" }, 201)
    }
    if (url === "https://as.slack.test/api/oauth.v2.user.access") {
      tokenBodies.push(new URLSearchParams(String(init?.body)))
      return json({ access_token: "AT", refresh_token: "RT", token_type: "Bearer", expires_in: 3600 })
    }
    return new Response("not found", { status: 404 })
  }) as typeof fetch
  return { fetchFn, registrations, tokenBodies }
}

function slackConfig(oauth: McpOAuthState): McpServerConfig {
  return { ...baseConfig(), url: "https://mcp.test/mcp", transport: "http", headers: {}, oauth }
}

test("a pre-registered client skips dynamic registration and carries its id, secret and callback port through the whole flow", async () => {
  const as = slackLikeAs()
  const persisted: McpOAuthState[] = []
  const preRegisteredClient = { clientId: "slack-app-id", clientSecret: "slack-app-secret", callbackPort: 3118 }

  const started = await startMcpOAuth(slackConfig({ enabled: true, status: "unauthenticated", preRegisteredClient }), {
    fetchFn: as.fetchFn,
    persist: (oauth) => persisted.push(oauth),
  })

  if (started.kind !== "authorizationUrl") throw new Error("expected an authorization URL")
  const authorization = new URL(started.authorizationUrl)
  expect(as.registrations).toEqual([])
  expect(authorization.searchParams.get("client_id")).toBe("slack-app-id")
  expect(authorization.searchParams.get("redirect_uri")).toBe("http://localhost:3118/callback")
  const flowState = persisted.at(-1)
  expect(flowState?.preRegisteredClient).toEqual(preRegisteredClient)
  expect(flowState?.clientByIssuer).toBeUndefined()

  const completed = await completeMcpOAuth(
    slackConfig(flowState ?? { enabled: true, status: "unauthenticated" }),
    `http://localhost:3118/callback?code=C&state=${authorization.searchParams.get("state")}`,
    { fetchFn: as.fetchFn, persist: (oauth) => persisted.push(oauth), listTools: async () => 3 },
  )

  expect(completed.status).toBe("ok")
  const body = as.tokenBodies.at(0)
  expect(body?.get("client_id")).toBe("slack-app-id")
  expect(body?.get("client_secret")).toBe("slack-app-secret")
  expect(body?.get("redirect_uri")).toBe("http://localhost:3118/callback")
  expect(persisted.at(-1)?.preRegisteredClient).toEqual(preRegisteredClient)
})

function googleLikeFetch(): typeof fetch {
  const json = (body: object) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } })
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString()
    if (url === "https://gmail.test/mcp/v1" && init?.method === "POST") {
      return new Response("unauthorized", {
        status: 401,
        headers: { "www-authenticate": 'Bearer resource_metadata="https://gmail.test/.well-known/oauth-protected-resource/mcp/v1"' },
      })
    }
    if (url === "https://gmail.test/.well-known/oauth-protected-resource/mcp/v1") {
      return json({ authorization_servers: ["https://accounts.google.com/"], scopes_supported: ["https://mail.google.com/"] })
    }
    if (url === "https://accounts.google.com/.well-known/openid-configuration") {
      return json({
        issuer: "https://accounts.google.com",
        authorization_endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
        token_endpoint: "https://oauth2.googleapis.com/token",
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
        scopes_supported: ["openid", "email", "profile"],
      })
    }
    return new Response("not found", { status: 404 })
  }) as typeof fetch
}

test("a Google sign-in asks for offline access with fresh consent, so Google returns a refresh token and the server stays signed in past one hour", async () => {
  const config: McpServerConfig = {
    ...baseConfig(),
    url: "https://gmail.test/mcp/v1",
    transport: "http",
    headers: {},
    oauth: { enabled: true, status: "unauthenticated", preRegisteredClient: { clientId: "google-app-id", clientSecret: "google-app-secret" } },
  }

  const started = await startMcpOAuth(config, { fetchFn: googleLikeFetch(), persist: () => {} })

  if (started.kind !== "authorizationUrl") throw new Error("expected an authorization URL")
  const authorization = new URL(started.authorizationUrl)
  expect(authorization.origin + authorization.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth")
  expect(authorization.searchParams.get("access_type")).toBe("offline")
  expect(authorization.searchParams.get("prompt")).toBe("consent")
})

test("an authorization server without dynamic registration and no pre-registered client says which client to enter", async () => {
  const as = slackLikeAs()

  await expect(
    startMcpOAuth(slackConfig({ enabled: true, status: "unauthenticated" }), { fetchFn: as.fetchFn, persist: () => {} }),
  ).rejects.toThrow(/client ID.*http:\/\/localhost:8765\/callback/)
  expect(as.registrations).toEqual([])
})

interface RotatingAuthServer {
  fetchFn: typeof fetch
  refreshTokensSent: string[]
  revoked: () => boolean
}

function rotatingAuthServer(initialRefreshToken: string): RotatingAuthServer {
  const live = new Set([initialRefreshToken])
  const used = new Set<string>()
  const refreshTokensSent: string[] = []
  let generation = 0
  let familyRevoked = false
  const json = (body: object, status: number) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  const fetchFn: typeof fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString()
      if (url !== "https://as.test/oauth/token") throw new Error(`unexpected fetch: ${url}`)
      const sent = new URLSearchParams(String(init?.body)).get("refresh_token") ?? ""
      refreshTokensSent.push(sent)
      if (used.has(sent)) {
        familyRevoked = true
        live.clear()
        return json({ error: "invalid_grant", error_description: "the refresh token was already used" }, 400)
      }
      if (familyRevoked || !live.has(sent)) return json({ error: "invalid_grant", error_description: "invalid refresh token" }, 400)
      live.delete(sent)
      used.add(sent)
      generation += 1
      live.add(`RT-${generation}`)
      return json({ access_token: `AT-${generation}`, refresh_token: `RT-${generation}`, token_type: "Bearer", expires_in: 3600 }, 200)
    },
    { preconnect: fetch.preconnect },
  )
  return { fetchFn, refreshTokensSent, revoked: () => familyRevoked }
}

function storedOAuthFor(initial: McpOAuthState | undefined) {
  let current = initial
  return {
    readCurrent: () => current,
    persist: async (oauth: McpOAuthState) => {
      await Promise.resolve()
      current = oauth
    },
    replace: (oauth: McpOAuthState) => { current = oauth },
    current: () => current,
  }
}

const rotatingMetadata: Record<string, AuthorizationServerMetadata> = {
  "https://as.test/v1/mcp": {
    issuer: "https://as.test/v1/mcp",
    authorization_endpoint: "https://as.test/oauth/authorize",
    token_endpoint: "https://as.test/oauth/token",
    response_types_supported: ["code"],
  },
}

test("concurrent refreshes of one server send its refresh token once, so a rotating server never sees a replay", async () => {
  const cfg = authedTokenConfig(Date.now() - 30000 * 1000, 100, "STALE")
  const as = rotatingAuthServer("RT")
  const store = storedOAuthFor(cfg.transport === "stdio" ? undefined : cfg.oauth)
  const deps = { fetchFn: as.fetchFn, readCurrent: store.readCurrent, persist: store.persist, metadataByIssuer: rotatingMetadata }

  const tokens = await Promise.all(Array.from({ length: 5 }, () => ensureFreshMcpToken(cfg, deps)))
  const afterwards = await ensureFreshMcpToken(cfg, deps)

  expect(tokens).toEqual(["AT-1", "AT-1", "AT-1", "AT-1", "AT-1"])
  expect(afterwards).toBe("AT-1")
  expect(as.refreshTokensSent).toEqual(["RT"])
  expect(as.revoked()).toBe(false)
  expect(store.current()?.tokens?.refresh_token).toBe("RT-1")
})

test("a rejected refresh does not overwrite tokens stored while it was in flight", async () => {
  const cfg = authedTokenConfig(Date.now() - 30000 * 1000, 100, "STALE")
  const store = storedOAuthFor(cfg.transport === "stdio" ? undefined : cfg.oauth)
  const reauthorized: McpOAuthState = {
    enabled: true,
    status: "authenticated",
    issuer: "https://as.test/v1/mcp",
    tokens: { access_token: "AT-NEW", refresh_token: "RT-NEW", token_type: "Bearer", expires_in: 3600 },
    obtainedAt: Date.now(),
  }
  const rejectAfterReauth: typeof fetch = Object.assign(
    async (): Promise<Response> => {
      store.replace(reauthorized)
      return new Response(JSON.stringify({ error: "invalid_grant", error_description: "invalid refresh token" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      })
    },
    { preconnect: fetch.preconnect },
  )

  await expect(
    ensureFreshMcpToken(cfg, { fetchFn: rejectAfterReauth, readCurrent: store.readCurrent, persist: store.persist, metadataByIssuer: rotatingMetadata }),
  ).rejects.toThrow(/invalid refresh token/)
  expect(store.current()).toEqual(reauthorized)
})
