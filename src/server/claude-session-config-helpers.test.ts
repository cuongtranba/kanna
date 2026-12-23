import { describe, test, expect, vi } from "vite-plus/test"
import {
  getEnabledCustomMcpServers,
  buildOAuthBearers,
  createCustomMcpServerResolver,
  resolveChatPolicy,
  type ClaudeSessionConfigHelpersDeps,
} from "#server/claude-session-config-helpers.ts"
import { POLICY_DEFAULT } from "#shared/permission-policy.ts"
import type { McpServerConfig, McpOAuthState } from "#shared/types.ts"


function makeServer(overrides: Partial<McpServerConfig & { enabled: boolean }> = {}): McpServerConfig {
  return {
    id: "srv-1",
    name: "test-server",
    enabled: true,
    createdAt: "2024-01-01T00:00:00.000Z",
    updatedAt: "2024-01-01T00:00:00.000Z",
    lastTest: { status: "none" as const },
    transport: "http",
    url: "https://example.com/mcp",
    headers: {},
    ...overrides,
  } as McpServerConfig
}

function makeDeps(overrides: Partial<ClaudeSessionConfigHelpersDeps> = {}): ClaudeSessionConfigHelpersDeps {
  return {
    getAppSettingsSnapshot: () => ({}),
    chatPolicy: POLICY_DEFAULT,
    store: { getChat: () => null },
    ensureFreshToken: async () => "test-token",
    persistOAuthState: null,
    ...overrides,
  }
}


describe("getEnabledCustomMcpServers", () => {
  test("returns only enabled servers", () => {
    const enabled = makeServer({ id: "s1", enabled: true })
    const disabled = makeServer({ id: "s2", enabled: false })
    const deps = makeDeps({
      getAppSettingsSnapshot: () => ({ customMcpServers: [enabled, disabled] }),
    })
    const result = getEnabledCustomMcpServers(deps)
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe("s1")
  })

  test("never offers a server named after Kanna's own MCP server", () => {
    const deps = makeDeps({
      getAppSettingsSnapshot: () => ({
        customMcpServers: [makeServer({ id: "s1", name: "kanna" }), makeServer({ id: "s2", name: "other" })],
      }),
    })
    expect(getEnabledCustomMcpServers(deps).map((s) => s.id)).toEqual(["s2"])
  })

  test("returns empty array when customMcpServers is not an array", () => {
    const deps = makeDeps({ getAppSettingsSnapshot: () => ({}) })
    expect(getEnabledCustomMcpServers(deps)).toEqual([])
  })

  test("returns empty array when all servers are disabled", () => {
    const deps = makeDeps({
      getAppSettingsSnapshot: () => ({
        customMcpServers: [makeServer({ enabled: false })],
      }),
    })
    expect(getEnabledCustomMcpServers(deps)).toEqual([])
  })
})


describe("buildOAuthBearers", () => {
  test("skips stdio servers", async () => {
    const ensureFreshToken = vi.fn(async () => "token")
    const deps = makeDeps({ ensureFreshToken })
    const stdioServer = makeServer({ transport: "stdio", command: "node", args: [], env: {} })
    const result = await buildOAuthBearers(deps, [stdioServer as McpServerConfig])
    expect(result.byServerId.size).toBe(0)
    expect(ensureFreshToken).not.toHaveBeenCalled()
  })

  test("skips unauthenticated servers", async () => {
    const ensureFreshToken = vi.fn(async () => "token")
    const unauthOauth: McpOAuthState = { enabled: true, status: "unauthenticated" }
    const server = makeServer({ oauth: unauthOauth })
    const deps = makeDeps({ ensureFreshToken })
    const result = await buildOAuthBearers(deps, [server])
    expect(result.byServerId.size).toBe(0)
    expect(ensureFreshToken).not.toHaveBeenCalled()
  })

  test("fetches token for authenticated network servers and stores by id", async () => {
    const ensureFreshToken = vi.fn(async () => "bearer-xyz")
    const authOauth: McpOAuthState = { enabled: true, status: "authenticated" }
    const server = makeServer({ id: "srv-auth", oauth: authOauth })
    const deps = makeDeps({ ensureFreshToken })
    const result = await buildOAuthBearers(deps, [server])
    expect(result.byServerId.size).toBe(1)
    expect(result.byServerId.get("srv-auth")).toBe("bearer-xyz")
    expect(ensureFreshToken).toHaveBeenCalledTimes(1)
  })

  test("calls persistOAuthState when token is refreshed", async () => {
    const persisted: Array<{ id: string; oauth: McpOAuthState }> = []
    const authOauth: McpOAuthState = { enabled: true, status: "authenticated" }
    const server = makeServer({ id: "srv-p", oauth: authOauth })
    const deps = makeDeps({
      ensureFreshToken: async (_s, opts) => {
        opts.persist(authOauth)
        return "new-token"
      },
      persistOAuthState: async (id, oauth) => { persisted.push({ id, oauth }) },
    })
    await buildOAuthBearers(deps, [server])
    expect(persisted).toHaveLength(1)
    expect(persisted[0].id).toBe("srv-p")
  })

  test("continues processing other servers when one throws", async () => {
    const authOauth: McpOAuthState = { enabled: true, status: "authenticated" }
    const bad = makeServer({ id: "bad", oauth: authOauth })
    const good = makeServer({ id: "good", oauth: authOauth, name: "good-server" })
    const ensureFreshToken = vi.fn(async (s: McpServerConfig) => {
      if (s.id === "bad") throw new Error("refresh failed")
      return "good-token"
    })
    const deps = makeDeps({ ensureFreshToken })
    const result = await buildOAuthBearers(deps, [bad, good])
    expect(result.byServerId.has("bad")).toBe(false)
    expect(result.byServerId.get("good")).toBe("good-token")
  })

  test("reports when the soonest bearer stops being usable, reading the refreshed state when one was refreshed", async () => {
    const stale: McpOAuthState = {
      enabled: true,
      status: "authenticated",
      tokens: { access_token: "old", token_type: "Bearer", expires_in: 900 },
      obtainedAt: 0,
    }
    const refreshed: McpOAuthState = { ...stale, tokens: { access_token: "new", token_type: "Bearer", expires_in: 900 }, obtainedAt: 1_000_000 }
    const longLived: McpOAuthState = { ...stale, tokens: { access_token: "long", token_type: "Bearer", expires_in: 28_800 }, obtainedAt: 1_000_000 }
    const deps = makeDeps({
      ensureFreshToken: async (s, opts) => {
        if (s.id === "short") opts.persist(refreshed)
        return "token"
      },
    })

    const result = await buildOAuthBearers(deps, [
      makeServer({ id: "short", oauth: stale }),
      makeServer({ id: "long", name: "long", oauth: longLived }),
    ])

    expect(result.usableUntil).toBe(1_000_000 + 900_000 - 60_000)
  })

  test("reports no deadline when no bearer carries an expiry", async () => {
    const authOauth: McpOAuthState = {
      enabled: true,
      status: "authenticated",
      tokens: { access_token: "forever", token_type: "Bearer" },
    }

    const result = await buildOAuthBearers(makeDeps(), [makeServer({ oauth: authOauth })])

    expect(result.usableUntil).toBeNull()
  })
})


describe("createCustomMcpServerResolver", () => {
  test("hands every provider the enabled servers with a fresh OAuth bearer in their headers", async () => {
    const authOauth: McpOAuthState = { enabled: true, status: "authenticated" }
    const resolve = createCustomMcpServerResolver(makeDeps({
      getAppSettingsSnapshot: () => ({
        customMcpServers: [
          makeServer({ id: "oauth", name: "oauth", headers: { K: "v" }, oauth: authOauth }),
          makeServer({ id: "off", name: "off", enabled: false }),
        ],
      }),
      ensureFreshToken: async () => "fresh",
    }))

    const grant = await resolve()

    expect(grant.servers).toMatchObject([{ id: "oauth", headers: { K: "v", Authorization: "Bearer fresh" } }])
  })
})


describe("resolveChatPolicy", () => {
  test("returns base chatPolicy when the store has no such chat", () => {
    const deps = makeDeps({ store: { getChat: () => null } })
    const result = resolveChatPolicy(deps, "chat-1")
    expect(result).toBe(POLICY_DEFAULT)
  })

  test("returns base chatPolicy when chat has no policyOverride", () => {
    const deps = makeDeps({
      store: {
        getChat: (chatId) => (chatId === "chat-1" ? { policyOverride: null } : null),
      },
    })
    const result = resolveChatPolicy(deps, "chat-1")
    expect(result).toEqual(POLICY_DEFAULT)
  })

  test("applies policyOverride when present", () => {
    const override = { defaultAction: "auto-allow" as const }
    const deps = makeDeps({
      store: {
        getChat: (chatId) => (chatId === "chat-1" ? { policyOverride: override } : null),
      },
    })
    const result = resolveChatPolicy(deps, "chat-1")
    expect(result.defaultAction).toBe("auto-allow")
  })

  test("falls back to base policy when chat id not in store", () => {
    const deps = makeDeps({
      store: { getChat: () => null },
    })
    const result = resolveChatPolicy(deps, "nonexistent")
    expect(result).toEqual(POLICY_DEFAULT)
  })
})
