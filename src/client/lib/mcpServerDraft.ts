import { mcpOAuthRedirectUri } from "../../shared/types"
import type {
  McpOAuthPreRegisteredClient,
  McpOAuthState,
  McpServerConfig,
  McpServerInput,
  McpServerTransport,
} from "../../shared/types"

export interface McpServerDraft {
  name: string
  transport: McpServerTransport
  command: string
  argsText: string
  envText: string
  cwd: string
  url: string
  headersText: string
  savedEnv: Record<string, string>
  savedHeaders: Record<string, string>
  oauthClientId: string
  oauthClientSecret: string
  oauthCallbackPort: string
}

export type SecretLinesField = "envText" | "headersText"

const SECRET_SEPARATOR: Record<SecretLinesField, "=" | ":"> = { envText: "=", headersText: ":" }

const SECRET_MASK = "••••••••"

function secretLine(field: SecretLinesField, key: string, value: string): string {
  return field === "envText" ? `${key}=${value}` : `${key}: ${value}`
}

function secretLinesText(field: SecretLinesField, entries: Record<string, string>): string {
  return Object.entries(entries).map(([key, value]) => secretLine(field, key, value)).join("\n")
}

function unclaimedBlockStart(lines: readonly string[], block: readonly string[], claimed: ReadonlySet<number>): number {
  for (let start = 0; start + block.length <= lines.length; start++) {
    if (block.every((line, offset) => !claimed.has(start + offset) && lines[start + offset] === line)) return start
  }
  return -1
}

type SecretLinesParse = { readonly entries: Record<string, string> } | { readonly problem: string }

function parseSecretLines(text: string, field: SecretLinesField, saved: Record<string, string>): SecretLinesParse {
  const lines = text.split("\n")
  const claimed = new Set<number>()
  const keptAt = new Map<number, [string, string]>()
  const separator = SECRET_SEPARATOR[field]
  const keyOf = (line: string) => line.slice(0, Math.max(0, line.indexOf(separator))).trim()
  const brokenBlocks: Array<[string, ReadonlySet<string>]> = []
  for (const [key, value] of Object.entries(saved)) {
    const block = secretLine(field, key, value).split("\n")
    const start = unclaimedBlockStart(lines, block, claimed)
    if (start < 0) {
      if (block.length > 1) brokenBlocks.push([key, new Set(block.filter((line) => line.trim().length > 0))])
      continue
    }
    for (let offset = 0; offset < block.length; offset++) claimed.add(start + offset)
    keptAt.set(start, [key, value])
  }
  const open = lines.map((line, index) => ({ line, index })).filter(({ line, index }) => !claimed.has(index) && line.trim().length > 0)
  for (const [key, blockLines] of brokenBlocks) {
    if (open.some(({ line }) => blockLines.has(line) || keyOf(line) === key)) {
      return { problem: `${key} holds a value on several lines. Keep all of its lines as they are, or delete all of them to remove it.` }
    }
  }
  const entries: Record<string, string> = {}
  lines.forEach((line, index) => {
    const kept = keptAt.get(index)
    if (kept) {
      entries[kept[0]] = kept[1]
      return
    }
    const at = line.indexOf(separator)
    if (claimed.has(index) || at <= 0) return
    const value = line.slice(at + 1)
    entries[line.slice(0, at).trim()] = field === "headersText" ? value.trim() : value
  })
  return { entries }
}

export function secretLinesEntries(text: string, field: SecretLinesField, saved: Record<string, string>): Record<string, string> {
  const parsed = parseSecretLines(text, field, saved)
  if ("problem" in parsed) throw new Error(parsed.problem)
  return parsed.entries
}

export function maskedSecretLines(text: string, field: SecretLinesField, saved: Record<string, string>): string[] {
  const parsed = parseSecretLines(text, field, saved)
  if ("problem" in parsed) return text.split("\n").filter((line) => line.trim().length > 0).map(() => SECRET_MASK)
  const keys = Object.keys(parsed.entries)
  if (text !== secretLinesText(field, saved)) return keys.map(() => SECRET_MASK)
  return keys.map((key) => secretLine(field, key, SECRET_MASK))
}

export function mcpServerToDraft(config: McpServerConfig | null): McpServerDraft {
  if (config === null) {
    return { name: "", transport: "stdio", command: "", argsText: "", envText: "", cwd: "", url: "", headersText: "", savedEnv: {}, savedHeaders: {}, oauthClientId: "", oauthClientSecret: "", oauthCallbackPort: "" }
  }
  if (config.transport === "stdio") {
    return {
      name: config.name,
      transport: "stdio",
      command: config.command,
      argsText: config.args.join("\n"),
      envText: secretLinesText("envText", config.env),
      cwd: config.cwd ?? "",
      url: "",
      headersText: "",
      savedEnv: config.env,
      savedHeaders: {},
      oauthClientId: "",
      oauthClientSecret: "",
      oauthCallbackPort: "",
    }
  }
  return {
    name: config.name,
    transport: config.transport,
    command: "",
    argsText: "",
    envText: "",
    cwd: "",
    url: config.url,
    headersText: secretLinesText("headersText", config.headers),
    savedEnv: {},
    savedHeaders: config.headers,
    oauthClientId: config.oauth?.preRegisteredClient?.clientId ?? "",
    oauthClientSecret: config.oauth?.preRegisteredClient?.clientSecret ?? "",
    oauthCallbackPort: String(config.oauth?.preRegisteredClient?.callbackPort ?? ""),
  }
}

const MAX_PORT = 65535

function parseCallbackPort(text: string): number | undefined {
  const port = Number(text.trim())
  return Number.isInteger(port) && port >= 1 && port <= MAX_PORT ? port : undefined
}

export function mcpPreRegisteredClientFromDraft(draft: McpServerDraft): McpOAuthPreRegisteredClient | undefined {
  const clientId = draft.oauthClientId.trim()
  if (clientId.length === 0) return undefined
  const clientSecret = draft.oauthClientSecret.trim()
  const callbackPort = parseCallbackPort(draft.oauthCallbackPort)
  return {
    clientId,
    ...(clientSecret.length > 0 ? { clientSecret } : {}),
    ...(callbackPort !== undefined ? { callbackPort } : {}),
  }
}

export function mcpOAuthRedirectUriFromDraft(draft: McpServerDraft): string {
  return mcpOAuthRedirectUri(mcpPreRegisteredClientFromDraft(draft))
}

function samePreRegisteredClient(a: McpOAuthPreRegisteredClient | undefined, b: McpOAuthPreRegisteredClient | undefined): boolean {
  return a?.clientId === b?.clientId && a?.clientSecret === b?.clientSecret && a?.callbackPort === b?.callbackPort
}

export function mcpOAuthFromDraft(
  draft: McpServerDraft,
  oauthEnabled: boolean,
  current: McpOAuthState | undefined,
): McpOAuthState | undefined {
  const preRegisteredClient = mcpPreRegisteredClientFromDraft(draft)
  if (current === undefined) {
    return oauthEnabled ? { enabled: true, status: "unauthenticated", preRegisteredClient } : undefined
  }
  if (samePreRegisteredClient(current.preRegisteredClient, preRegisteredClient)) return undefined
  return { ...current, enabled: oauthEnabled, preRegisteredClient }
}

export function mcpServerInputFromDraft(draft: McpServerDraft, oauth?: McpOAuthState): McpServerInput {
  if (draft.transport === "stdio") {
    return {
      name: draft.name,
      transport: "stdio",
      command: draft.command,
      args: draft.argsText
        .split("\n")
        .map((arg) => arg.trim())
        .filter((arg) => arg.length > 0),
      env: secretLinesEntries(draft.envText, "envText", draft.savedEnv),
      cwd: draft.cwd || undefined,
    }
  }
  return {
    name: draft.name,
    transport: draft.transport,
    url: draft.url,
    headers: secretLinesEntries(draft.headersText, "headersText", draft.savedHeaders),
    ...(oauth ? { oauth } : {}),
  }
}
