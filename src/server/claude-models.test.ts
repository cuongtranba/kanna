import { expect, test } from "vite-plus/test"
import type { ModelInfo } from "@anthropic-ai/claude-agent-sdk"
import type { OAuthTokenEntry } from "#shared/types.ts"
import { claudeModelCatalogOf, fetchClaudeModels, type OpenClaudeModelProbe } from "#server/claude-models.ts"
import { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"

function row(value: string, resolvedModel: string, displayName: string, description: string): ModelInfo {
  return { value, resolvedModel, displayName, description, supportedEffortLevels: ["low", "high"] }
}

const ACCOUNT_ROWS: ModelInfo[] = [
  row("default", "claude-opus-5-6", "Default (recommended)", "Opus 5.6 · For complex work and everyday tasks"),
  row("opus", "claude-opus-5-6", "Opus 5.6", "For complex work and everyday tasks"),
  row("sonnet", "claude-sonnet-5-6", "Sonnet", "Sonnet 5.6 · Most efficient for simpler tasks"),
  row("claude-opus-5-7", "claude-opus-5-7", "Opus 5.7", "For complex work"),
]

function probeAnswering(answer: () => Promise<ModelInfo[]>) {
  const seen = { envs: [] as (Record<string, string | undefined> | undefined)[], closed: 0 }
  const open: OpenClaudeModelProbe = ({ options }) => {
    seen.envs.push(options.env)
    return { supportedModels: answer, close: () => { seen.closed += 1 } }
  }
  return { open, seen }
}

function poolOf(token: Partial<OAuthTokenEntry>): OAuthTokenPool {
  const entry: OAuthTokenEntry = {
    id: "t1", label: "work", token: "sk-ant-oat01-fake", status: "active", limitedUntil: null,
    lastUsedAt: null, lastErrorAt: null, lastErrorMessage: null, addedAt: 0, ...token,
  }
  return new OAuthTokenPool(() => [entry], () => {})
}

const BASE = { pool: null, cwd: "/tmp", processEnv: {} }

test("each alias and the default follow the model the account resolves them to", () => {
  expect(claudeModelCatalogOf(ACCOUNT_ROWS)).toEqual({
    models: [
      { id: "claude-opus-5-6", label: "Opus 5.6", supportedEfforts: ["low", "high"], aliases: ["opus"] },
      { id: "claude-sonnet-5-6", label: "Sonnet 5.6", supportedEfforts: ["low", "high"], aliases: ["sonnet"] },
      { id: "claude-opus-5-7", label: "Opus 5.7", supportedEfforts: ["low", "high"] },
    ],
    defaultModel: "claude-opus-5-6",
  })
})

test("a 1M row names the same model as its plain id", () => {
  const catalog = claudeModelCatalogOf([row("default", "claude-opus-5-6[1m]", "Default", "Opus 5.6 · 1M"), ...ACCOUNT_ROWS.slice(1)])
  expect(catalog?.defaultModel).toBe("claude-opus-5-6")
  expect(catalog?.models.map((model) => model.id)).toEqual(["claude-opus-5-6", "claude-sonnet-5-6", "claude-opus-5-7"])
})

test("the probe asks with the pooled credential a chat would use, then stops", async () => {
  const { open, seen } = probeAnswering(async () => ACCOUNT_ROWS)

  const catalog = await fetchClaudeModels({ ...BASE, pool: poolOf({ baseUrl: "https://proxy.example" }), openProbe: open })

  expect(catalog?.defaultModel).toBe("claude-opus-5-6")
  expect(seen.envs[0]).toMatchObject({ CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-fake", ANTHROPIC_BASE_URL: "https://proxy.example" })
  expect(seen.closed).toBe(1)
})

test("no list is read with another login when every pooled account is unusable", async () => {
  const { open, seen } = probeAnswering(async () => ACCOUNT_ROWS)

  expect(await fetchClaudeModels({ ...BASE, pool: poolOf({ status: "disabled" }), openProbe: open })).toBeNull()
  expect(seen.envs).toEqual([])
})

test("a probe that fails or never answers leaves the built-in catalog in use and is stopped", async () => {
  const failing = probeAnswering(async () => { throw new Error("claude exited") })
  const hanging = probeAnswering(() => new Promise(() => {}))

  expect(await fetchClaudeModels({ ...BASE, openProbe: failing.open })).toBeNull()
  expect(await fetchClaudeModels({ ...BASE, openProbe: hanging.open, timeoutMs: 5 })).toBeNull()
  expect([failing.seen.closed, hanging.seen.closed]).toEqual([1, 1])
})
