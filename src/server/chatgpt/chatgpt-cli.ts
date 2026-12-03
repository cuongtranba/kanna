import { CLI_COMMAND } from "../../shared/branding"
import { toError } from "../../shared/errors"
import type { LoopbackCallbackCatcher } from "../mcp-oauth-callback.adapter"
import type { ChatGptAdvisor, ChatGptLoginOutcome, ChatGptStatus } from "./chatgpt-advisor"
import { createChatGptCallbackCatcher } from "./chatgpt-callback.adapter"
import { CHATGPT_DEFAULT_PORT, CHATGPT_LOGIN_WAIT_MS } from "./chatgpt-endpoints"
import { readStdinLines } from "./chatgpt-paste.adapter"

export interface ChatGptCliPorts {
  advisor: ChatGptAdvisor
  openUrl: (url: string) => void
  log: (message: string) => void
  warn: (message: string) => void
  createCatcher?: (complete: (callbackUrl: string) => Promise<ChatGptLoginOutcome>) => LoopbackCallbackCatcher
  readPastedLines?: (signal: AbortSignal) => AsyncIterable<string>
  waitMs?: number
}

type ChatGptCommand =
  | { kind: "login"; newAccount: boolean; port: number }
  | { kind: "status" }
  | { kind: "select"; profileId: string }
  | { kind: "logout" }
  | { kind: "error"; message: string }

export const CHATGPT_CLI_USAGE = [
  "Usage:",
  `  ${CLI_COMMAND} chatgpt login [--new] [--port <number>]`,
  `  ${CLI_COMMAND} chatgpt status`,
  `  ${CLI_COMMAND} chatgpt select <profileId>`,
  `  ${CLI_COMMAND} chatgpt logout`,
].join("\n")

const PROFILE_STATE_LABELS: Record<ChatGptStatus["profiles"][number]["state"], string> = {
  plan_usage_enabled: "plan usage enabled",
  plan_usage_disabled: "plan usage disabled",
  reauth_required: "reauth needed",
}

function parseLogin(args: readonly string[]): ChatGptCommand {
  let newAccount = false
  let port = CHATGPT_DEFAULT_PORT
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--new") newAccount = true
    else if (args[index] === "--port") {
      port = Number(args[index + 1])
      index += 1
      if (!Number.isInteger(port) || port < 1 || port > 65535) return { kind: "error", message: "--port needs a number from 1 to 65535" }
    } else return { kind: "error", message: `Unknown option: ${args[index]}` }
  }
  return { kind: "login", newAccount, port }
}

export function parseChatGptCommand(argv: readonly string[]): ChatGptCommand {
  const [name, ...rest] = argv
  if (name === "login") return parseLogin(rest)
  if (name === "status" && rest.length === 0) return { kind: "status" }
  if (name === "logout" && rest.length === 0) return { kind: "logout" }
  if (name === "select" && rest.length === 1) return { kind: "select", profileId: rest[0] }
  return { kind: "error", message: name === undefined ? "Missing chatgpt command" : `Unknown or incomplete chatgpt command: ${argv.join(" ")}` }
}

function withoutIdTokenHint(authorizeUrl: string): string {
  const url = new URL(authorizeUrl)
  url.searchParams.delete("id_token_hint")
  return url.toString()
}

function describeOutcome(outcome: ChatGptLoginOutcome): { ok: boolean; lines: string[] } {
  if (outcome.kind === "connected") {
    const who = outcome.email ?? "your ChatGPT account"
    return {
      ok: true,
      lines: [
        `Signed in as ${who} (profile ${outcome.profileId}).`,
        outcome.planUsage
          ? "ChatGPT plan usage is enabled; agents can now use chatgpt_ask."
          : `Plan usage was not granted, so chatgpt_ask stays hidden. Run "${CLI_COMMAND} chatgpt login" again and approve it.`,
      ],
    }
  }
  return { ok: false, lines: [outcome.kind === "failed" ? `Sign-in failed: ${outcome.message}` : "Sign-in link expired."] }
}

function hasAuthorizationResult(line: string): boolean {
  if (!URL.canParse(line)) return false
  const query = new URL(line).searchParams
  return query.has("code") || query.has("error")
}

async function listenForPastedCallback(
  lines: AsyncIterable<string>,
  complete: (callbackUrl: string) => Promise<ChatGptLoginOutcome>,
  finish: (outcome: ChatGptLoginOutcome) => void,
  warn: (message: string) => void,
): Promise<void> {
  for await (const raw of lines) {
    const line = raw.trim()
    if (line === "") continue
    if (!hasAuthorizationResult(line)) {
      warn("That is not a sign-in redirect address: paste the whole address from the browser, including its code= or error= part.")
      continue
    }
    try {
      if ((await complete(line)).kind === "expired") {
        warn("That address belongs to another or an already used sign-in; paste the address from the latest attempt.")
      }
    } catch (error) {
      finish({ kind: "failed", message: toError(error).message })
    }
  }
}

async function runLogin(command: Extract<ChatGptCommand, { kind: "login" }>, deps: ChatGptCliPorts): Promise<number> {
  const start = await deps.advisor.beginLogin({ newAccount: command.newAccount, port: command.port })
  const finished = Promise.withResolvers<ChatGptLoginOutcome>()
  const stopListening = new AbortController()
  const complete = async (callbackUrl: string): Promise<ChatGptLoginOutcome> => {
    const outcome = await deps.advisor.completeLogin(callbackUrl)
    if (outcome.kind !== "expired") finished.resolve(outcome)
    return outcome
  }
  const catcher = (deps.createCatcher ?? createChatGptCallbackCatcher)(complete)
  if (!catcher.arm(command.port)) {
    deps.warn(`Port ${command.port} is busy. Re-run with --port <number> to pick another one.`)
    return 1
  }
  const timer = setTimeout(
    () => finished.resolve({ kind: "failed", message: "timed out waiting for the browser sign-in" }),
    deps.waitMs ?? CHATGPT_LOGIN_WAIT_MS,
  )
  try {
    deps.log(start.reauthorizing ? "Re-authorizing the selected ChatGPT profile in your browser." : "Signing in to ChatGPT in your browser.")
    deps.openUrl(start.authorizeUrl)
    deps.log(`If the browser did not open, visit:\n${withoutIdTokenHint(start.authorizeUrl)}`)
    deps.log(`If your browser is on another machine, approve there, then paste the full ${start.redirectUri}?... address it lands on here and press Enter.`)
    listenForPastedCallback((deps.readPastedLines ?? readStdinLines)(stopListening.signal), complete, finished.resolve, deps.warn).catch(() => undefined)
    const outcome = describeOutcome(await finished.promise)
    for (const line of outcome.lines) (outcome.ok ? deps.log : deps.warn)(line)
    return outcome.ok ? 0 : 1
  } finally {
    clearTimeout(timer)
    stopListening.abort()
    catcher.dispose()
  }
}

function formatStatus(status: ChatGptStatus): string[] {
  const profiles = status.profiles.map((profile) => {
    const expiry = profile.accessTokenExpiresAt === null ? "no access token" : `access token expires ${new Date(profile.accessTokenExpiresAt).toISOString()}`
    const mark = profile.id === status.selectedProfileId ? "*" : " "
    return `  ${mark} ${profile.id}  ${profile.email ?? "(no email)"}  ${PROFILE_STATE_LABELS[profile.state]}  ${expiry}`
  })
  return [
    `Host ID: ${status.hostId}`,
    `Selected profile: ${status.selectedProfileId ?? "none"}`,
    ...(profiles.length === 0 ? [`No ChatGPT profiles. Run "${CLI_COMMAND} chatgpt login".`] : ["Profiles:", ...profiles]),
    `Usage limits are shared with your other ChatGPT apps. ${status.usageSettings}`,
  ]
}

export async function runChatGptCli(argv: readonly string[], deps: ChatGptCliPorts): Promise<number> {
  const command = parseChatGptCommand(argv)
  if (command.kind === "error") {
    deps.warn(command.message)
    deps.warn(CHATGPT_CLI_USAGE)
    return 1
  }
  if (command.kind === "login") return runLogin(command, deps)
  if (command.kind === "status") {
    for (const line of formatStatus(await deps.advisor.status())) deps.log(line)
    return 0
  }
  if (command.kind === "select") {
    const selected = await deps.advisor.select(command.profileId)
    if (selected) deps.log(`Selected profile ${command.profileId}.`)
    else deps.warn(`No ChatGPT profile ${command.profileId}. Run "${CLI_COMMAND} chatgpt status" to list them.`)
    return selected ? 0 : 1
  }
  const loggedOut = await deps.advisor.logout()
  if (!loggedOut.ok) {
    deps.warn(`Sign-out failed and your tokens were kept: ${loggedOut.message}`)
    return 1
  }
  deps.log(loggedOut.signedOut ? "Signed out of ChatGPT; the refresh token was revoked." : "No ChatGPT profile is selected.")
  return 0
}
