import { afterEach, describe, expect, test } from "vite-plus/test"
import { createMcpOAuthCallbackCatcher, type McpOAuthCallbackCatcher } from "#server/mcp-oauth-callback.adapter.ts"
import { catchMcpOAuthCallback } from "#server/ws-router-settings.ts"
import { defaultAppSettingsSnapshot } from "#server/app-settings.ts"
import type { AppSettingsPatch, AppSettingsSnapshot, McpServerConfig } from "#shared/types.ts"
import type { McpOAuthCallbackOutcome } from "#server/mcp-oauth-callback-page.ts"

const catchers: McpOAuthCallbackCatcher[] = []
afterEach(() => {
  for (const catcher of catchers.splice(0)) catcher.dispose()
})

function freePort(): number {
  const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") })
  const port = probe.port
  void probe.stop(true)
  if (port === undefined) throw new Error("no port")
  return port
}

function catcher(complete: (callbackUrl: string) => Promise<McpOAuthCallbackOutcome>): McpOAuthCallbackCatcher {
  const created = createMcpOAuthCallbackCatcher(complete)
  catchers.push(created)
  return created
}

function settingsWith(server: McpServerConfig) {
  let snapshot: AppSettingsSnapshot = { ...defaultAppSettingsSnapshot("/tmp/kanna-test-settings.json"), customMcpServers: [server] }
  return {
    getSnapshot: () => snapshot,
    writePatch: async (patch: AppSettingsPatch) => {
      const set = patch.customMcpServers?.setOAuthState
      if (set) {
        snapshot = {
          ...snapshot,
          customMcpServers: snapshot.customMcpServers.map((s) => s.id === set.id && s.transport !== "stdio" ? { ...s, oauth: set.oauth } : s),
        }
      }
      return snapshot
    },
  }
}

function slackWaitingForSignIn(): McpServerConfig {
  return {
    id: "slack-1",
    name: "slack",
    enabled: true,
    createdAt: "",
    updatedAt: "",
    lastTest: { status: "untested" },
    transport: "http",
    url: "https://mcp.slack.test/mcp",
    headers: {},
    oauth: {
      enabled: true,
      status: "unauthenticated",
      flow: {
        codeVerifier: "verifier",
        state: "state-1",
        issuer: "https://as.slack.test",
        authorizationUrl: "https://as.slack.test/authorize?state=state-1",
        metadata: { issuer: "https://as.slack.test", authorization_endpoint: "https://as.slack.test/authorize", token_endpoint: "https://as.slack.test/token", response_types_supported: ["code"] },
      },
    },
  }
}

describe("MCP OAuth redirect catcher", () => {
  test("the provider's redirect to the armed port is completed and answered with the connected page", async () => {
    const port = freePort()
    const received: string[] = []
    const armed = catcher(async (callbackUrl) => {
      received.push(callbackUrl)
      return { kind: "connected", serverName: "slack", toolCount: 12 }
    }).arm(port)

    const response = await fetch(`http://127.0.0.1:${port}/callback?code=C&state=S`)

    expect(armed).toBe(true)
    expect(new URL(received[0] ?? "").searchParams.get("code")).toBe("C")
    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain("Connected to slack")
    expect(page).toContain("12 tools are ready to use.")
  })

  test("a port another program holds is reported, so Settings asks the user to paste the redirect", async () => {
    const holder = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("someone else") })
    try {
      expect(catcher(async () => ({ kind: "expired" })).arm(holder.port ?? 0)).toBe(false)
    } finally {
      void holder.stop(true)
    }
  })

  test("a provider that refuses the sign-in ends the waiting flow and names the reason", async () => {
    const settings = settingsWith(slackWaitingForSignIn())

    const outcome = await catchMcpOAuthCallback(
      settings,
      "http://localhost:8765/callback?state=state-1&error=access_denied&error_description=The%20user%20cancelled",
    )

    expect(outcome).toEqual({ kind: "failed", serverName: "slack", message: "authorization was not granted: The user cancelled" })
    const server = settings.getSnapshot().customMcpServers[0]
    const oauth = server?.transport === "stdio" ? undefined : server?.oauth
    expect(oauth?.status).toBe("error")
    expect(oauth?.flow).toBeUndefined()
  })

  test("a redirect that matches no waiting sign-in is reported as expired and changes nothing", async () => {
    const settings = settingsWith(slackWaitingForSignIn())
    const before = settings.getSnapshot()

    const outcome = await catchMcpOAuthCallback(settings, "http://localhost:8765/callback?code=C&state=stale")

    expect(outcome).toEqual({ kind: "expired" })
    expect(settings.getSnapshot()).toBe(before)
  })
})
