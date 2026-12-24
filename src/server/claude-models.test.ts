import { expect, test } from "vite-plus/test"
import type { ModelInfo } from "@anthropic-ai/claude-agent-sdk"
import type { OAuthTokenEntry } from "#shared/types.ts"
import {
  claudeAccountEnvs,
  claudeModelCatalogOf,
  fetchClaudeModels,
  staticClaudeModelCatalog,
  type ClaudeModelQuery,
} from "#server/claude-models.ts"

const SUPPORTED_MODELS: ModelInfo[] = [
  { value: "default", resolvedModel: "claude-opus-5-6", displayName: "Default (recommended)", description: "Use the default model (currently Opus 5.6)", supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] },
  { value: "opus", resolvedModel: "claude-opus-5-6", displayName: "Opus", description: "Opus 5.6 · For complex work and everyday tasks", supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] },
  { value: "fable", resolvedModel: "claude-fable-5-2", displayName: "Fable", description: "Fable 5.2 · For your toughest challenges", supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"], supportsFastMode: true },
  { value: "sonnet", resolvedModel: "claude-sonnet-5-6", displayName: "Sonnet", description: "Sonnet 5.6 · Most efficient for simpler tasks", supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] },
  { value: "haiku", resolvedModel: "claude-haiku-5-5", displayName: "Haiku", description: "Haiku 5.5 · Fastest for quick answers", supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] },
]

function aliasesOf(models: readonly { id: string; aliases?: readonly string[] }[], id: string): readonly string[] {
  return models.find((option) => option.id === id)?.aliases ?? []
}

function answering(rows: ModelInfo[], closed: string[] = []): (env: NodeJS.ProcessEnv) => ClaudeModelQuery {
  return (env) => ({
    supportedModels: async () => rows,
    close: () => {
      closed.push(env.CLAUDE_CODE_OAUTH_TOKEN ?? "ambient")
    },
  })
}

function token(id: string, overrides: Partial<OAuthTokenEntry> = {}): OAuthTokenEntry {
  return {
    id,
    label: id,
    token: `sk-ant-oat01-${id}`,
    status: "active",
    limitedUntil: null,
    lastUsedAt: null,
    lastErrorAt: null,
    lastErrorMessage: null,
    addedAt: 0,
    ...overrides,
  }
}

test("moves opus and sonnet to the models Claude Code resolves them to, and follows its default", () => {
  const catalog = claudeModelCatalogOf([SUPPORTED_MODELS])

  expect(catalog?.defaultModel).toBe("claude-opus-5-6")
  expect(aliasesOf(catalog?.models ?? [], "claude-opus-5-6")).toEqual(["opus-5-6", "opus"])
  expect(aliasesOf(catalog?.models ?? [], "claude-sonnet-5-6")).toEqual(["sonnet-5-6", "sonnet"])
  expect(aliasesOf(catalog?.models ?? [], "claude-opus-5-5")).toEqual(["opus-5-5"])
  expect(aliasesOf(catalog?.models ?? [], "claude-sonnet-5-5")).toEqual(["sonnet-5-5"])
  expect(aliasesOf(catalog?.models ?? [], "claude-haiku-5-5")).toEqual(["haiku", "haiku-5-5"])
})

test("keeps every static model, so an explicit id such as claude-opus-5-5 still resolves to itself", () => {
  const ids = claudeModelCatalogOf([SUPPORTED_MODELS])?.models.map((option) => option.id)

  expect(ids).toEqual(staticClaudeModelCatalog().models.map((option) => option.id))
})

test("adds a model the static catalog lacks, labelled from its description, with its effort levels", () => {
  const rows: ModelInfo[] = [
    ...SUPPORTED_MODELS.filter((row) => row.value !== "opus" && row.value !== "default"),
    { value: "opus", resolvedModel: "claude-opus-5-7", displayName: "Opus", description: "Opus 5.7 · For complex work", supportedEffortLevels: ["low", "high", "max"] },
    { value: "default", resolvedModel: "claude-opus-5-7", displayName: "Default (recommended)", description: "Use the default model (currently Opus 5.7)" },
  ]

  const catalog = claudeModelCatalogOf([rows])

  expect(catalog?.models.find((option) => option.id === "claude-opus-5-7")).toEqual({
    id: "claude-opus-5-7",
    label: "Opus 5.7",
    supportedEfforts: ["low", "high", "max"],
    aliases: ["opus"],
  })
  expect(catalog?.defaultModel).toBe("claude-opus-5-7")
})

test("leaves an alias on its static model when an account resolves it elsewhere", () => {
  const enterprise = SUPPORTED_MODELS.map((row) => (row.value === "opus" || row.value === "default"
    ? { ...row, resolvedModel: "claude-opus-5-5" }
    : row))

  const catalog = claudeModelCatalogOf([SUPPORTED_MODELS, enterprise])

  expect(aliasesOf(catalog?.models ?? [], "claude-opus-5-5")).toEqual(["opus", "opus-5-5"])
  expect(aliasesOf(catalog?.models ?? [], "claude-sonnet-5-6")).toEqual(["sonnet-5-6", "sonnet"])
  expect(catalog?.defaultModel).toBe(staticClaudeModelCatalog().defaultModel)
})

test("ignores rows without a plain resolved id, such as a 1M variant or an older CLI that omits resolvedModel", () => {
  const rows: ModelInfo[] = [
    { value: "sonnet[1m]", resolvedModel: "claude-sonnet-5-6[1m]", displayName: "Sonnet 1M", description: "Sonnet 5.6 (1M context)" },
    { value: "opus", displayName: "Opus", description: "Opus 5.6" },
  ]

  expect(claudeModelCatalogOf([rows])).toBeNull()
  expect(claudeModelCatalogOf([])).toBeNull()
})

test("asks every account once and closes each query", async () => {
  const closed: string[] = []

  const catalog = await fetchClaudeModels(answering(SUPPORTED_MODELS, closed), [{ CLAUDE_CODE_OAUTH_TOKEN: "a" }, { CLAUDE_CODE_OAUTH_TOKEN: "b" }])

  expect(catalog?.defaultModel).toBe("claude-opus-5-6")
  expect(closed.sort()).toEqual(["a", "b"])
})

test("yields null so the static catalog is used when the probe fails", async () => {
  const closed: string[] = []
  const failing = (): ClaudeModelQuery => ({
    supportedModels: async () => {
      throw new Error("Claude Code process exited with code 1")
    },
    close: () => {
      closed.push("closed")
    },
  })

  expect(await fetchClaudeModels(failing, [{}])).toBeNull()
  expect(closed).toEqual(["closed"])
})

test("yields null when the probe times out, and still closes it", async () => {
  const closed: string[] = []
  const hanging = (): ClaudeModelQuery => ({
    supportedModels: () => new Promise<ModelInfo[]>(() => {}),
    close: () => {
      closed.push("closed")
    },
  })

  expect(await fetchClaudeModels(hanging, [{}], 5)).toBeNull()
  expect(closed).toEqual(["closed"])
})

test("yields null when the CLI cannot be started", async () => {
  const unstartable = (): ClaudeModelQuery => {
    throw new Error("spawn claude ENOENT")
  }

  expect(await fetchClaudeModels(unstartable, [{}])).toBeNull()
})

test("asks with the credential each chat runs with", () => {
  const parent = { PATH: "/usr/bin", CLAUDECODE: "1", CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-ambient" }

  expect(claudeAccountEnvs([], parent)).toEqual([{ PATH: "/usr/bin", CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-ambient" }])
  const pooled = claudeAccountEnvs([
    token("a"),
    token("b", { status: "limited", limitedUntil: 1, baseUrl: "https://pool.example" }),
    token("c", { status: "error" }),
    token("d", { status: "disabled" }),
  ], parent)
  expect(pooled).toEqual([
    { PATH: "/usr/bin", CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-a" },
    { PATH: "/usr/bin", CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-b", ANTHROPIC_BASE_URL: "https://pool.example" },
  ])
})

test("asks nobody when every pooled account is unusable", async () => {
  const envs = claudeAccountEnvs([token("c", { status: "error" })], {})

  expect(envs).toEqual([])
  expect(await fetchClaudeModels(answering(SUPPORTED_MODELS), envs)).toBeNull()
})
