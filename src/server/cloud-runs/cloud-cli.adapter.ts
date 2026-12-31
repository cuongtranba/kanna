import { isJsonObject, objectField, safeJsonParse, stringField, type JsonObject } from "#shared/json.ts"
import type { ClaudeSessionRecord } from "#server/claude-session-types.ts"
import { claudeCommand, readSignedInAccount, signedInCliEnv, type SignedInAccount } from "#server/signed-in-claude.adapter.ts"
import { spawnCapture } from "#server/process-utils.adapter.ts"
import {
  createdSessionOf,
  followUpFailureOf,
  highlightedTrustChoice,
  localSessionOf,
  spokenOutput,
  transcriptPageOf,
  transcriptRefusalOf,
  type CloudCli,
} from "#server/cloud-runs/cloud-cli.ts"
import { promptPageOf, verdictEvents, type CloudPrompt } from "#server/cloud-runs/cloud-prompts.ts"
import { defaultSchedule } from "#server/service-bus/scheduler.ts"

const LAUNCH_TIMEOUT_MS = 120_000
const FOLLOW_UP_TIMEOUT_MS = 120_000
const TELEPORT_TIMEOUT_MS = 180_000
const TERMINAL_DRAIN_MS = 2_000
const PROMPT_SETTLE_MS = 500
const CLAUDE_API = "https://api.anthropic.com"
const TRANSCRIPT_TIMEOUT_MS = 20_000
const TRANSCRIPT_PAGE_SIZE = 1000
const TRANSCRIPT_PAGE_CAP = 100
const SESSION_EVENTS_BETA = "ccr-byoc-2025-07-29"
const NOT_SIGNED_IN = "The Claude CLI on this machine is not signed in with a Claude account."
const DOWN_KEY = "\u001b[B"
const ENTER_KEY = "\r"

function asArgument(text: string): string {
  return text.startsWith("-") ? `\n${text}` : text
}

async function runInTerminalTrustingRepository(argv: string[], cwd: string): Promise<{ output: string; exitCode: number }> {
  const decoder = new TextDecoder()
  const closed = Promise.withResolvers<void>()
  let output = ""
  let cancelAnswer = () => {}
  const answerTrustPrompt = (terminal: Bun.Terminal) => {
    const highlighted = highlightedTrustChoice(output)
    if (highlighted === null) return
    output = ""
    terminal.write(highlighted === "yes" ? ENTER_KEY : DOWN_KEY)
  }
  const child = Bun.spawn(argv, {
    cwd,
    env: signedInCliEnv(),
    timeout: LAUNCH_TIMEOUT_MS,
    terminal: {
      cols: 400,
      rows: 50,
      data: (terminal, data) => {
        output += decoder.decode(data, { stream: true })
        cancelAnswer()
        cancelAnswer = defaultSchedule(() => { answerTrustPrompt(terminal) }, PROMPT_SETTLE_MS)
      },
      exit: () => { closed.resolve() },
    },
  })
  const exitCode = await child.exited
  cancelAnswer()
  await Promise.race([closed.promise, Bun.sleep(TERMINAL_DRAIN_MS)])
  child.terminal?.close()
  return { output, exitCode }
}

function capture(argv: string[], cwd: string, timeoutMs: number) {
  return spawnCapture(argv, { cwd, env: signedInCliEnv(), signal: AbortSignal.timeout(timeoutMs) })
}

export interface ClaudeApi {
  readonly readAccount: () => Promise<SignedInAccount | null>
  readonly fetch: (url: string, init: { method?: string; headers: Record<string, string>; body?: string; signal: AbortSignal }) => Promise<Response>
}

const signedInClaudeApi: ClaudeApi = {
  readAccount: () => readSignedInAccount(),
  fetch: (url, init) => fetch(url, init),
}

async function askClaude(
  api: ClaudeApi, accessToken: string, organizationUuid: string | null, path: string, sessionEvents?: { send?: JsonObject },
) {
  const response = await api.fetch(`${CLAUDE_API}${path}`, {
    ...(sessionEvents?.send === undefined ? {} : { method: "POST", body: JSON.stringify(sessionEvents.send) }),
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      "anthropic-version": "2023-06-01",
      ...(sessionEvents === undefined ? {} : { "anthropic-beta": SESSION_EVENTS_BETA }),
      ...(organizationUuid === null ? {} : { "x-organization-uuid": organizationUuid }),
    },
    signal: AbortSignal.timeout(TRANSCRIPT_TIMEOUT_MS),
  })
  return { status: response.status, body: safeJsonParse(await response.text()) }
}

async function organizationOf(api: ClaudeApi, account: SignedInAccount): Promise<string | null> {
  if (account.organizationUuid !== null) return account.organizationUuid
  const profile = (await askClaude(api, account.accessToken, null, "/api/oauth/profile")).body
  const organization = profile !== null && isJsonObject(profile) ? objectField(profile, "organization") : null
  return organization ? stringField(organization, "uuid") ?? null : null
}

export function createClaudeCloudCli(command: typeof claudeCommand = claudeCommand, api: ClaudeApi = signedInClaudeApi): CloudCli {
  const askAboutEvents = async (sessionId: string, query: string, send?: JsonObject) => {
    const account = await api.readAccount()
    const organizationUuid = account && await organizationOf(api, account)
    if (!account || !organizationUuid) return null
    return askClaude(api, account.accessToken, organizationUuid, `/v1/sessions/${encodeURIComponent(sessionId)}/events${query}`, { send })
  }

  return {
    async readPrompts({ sessionId, resumeAt }) {
      const asked: CloudPrompt[] = []
      const settled: string[] = []
      let after = resumeAt
      for (let read = 0; read < TRANSCRIPT_PAGE_CAP; read += 1) {
        const query = new URLSearchParams({ limit: String(TRANSCRIPT_PAGE_SIZE), ...(after === null ? {} : { after_id: after }) })
        const answer = await askAboutEvents(sessionId, `?${query.toString()}`)
        if (answer === null || transcriptRefusalOf(answer.status, answer.body) !== null) return null
        const page = answer.status === 200 ? promptPageOf(answer.body) : null
        if (page === null) throw new Error(`Claude answered ${answer.status} when asked for the prompts of the cloud session.`)
        asked.push(...page.asked)
        settled.push(...page.settled)
        after = page.lastId ?? after
        if (!page.hasMore || page.lastId === null) break
      }
      return { asked, settled, resumeAt: after }
    },

    async answerPrompt({ sessionId, prompt, verdict }) {
      const answer = await askAboutEvents(sessionId, "", verdictEvents(prompt, verdict))
      if (answer?.status !== 200) throw new Error(answer ? `Claude answered ${answer.status}.` : NOT_SIGNED_IN)
    },

    async readTranscript({ sessionId, resumeAt }) {
      const account = await api.readAccount()
      const organizationUuid = account && await organizationOf(api, account)
      if (!account || !organizationUuid) return { kind: "unavailable", reason: NOT_SIGNED_IN }
      const records: ClaudeSessionRecord[] = []
      let cursor = resumeAt
      for (let read = 0; read < TRANSCRIPT_PAGE_CAP; read += 1) {
        const query = new URLSearchParams({ limit: String(TRANSCRIPT_PAGE_SIZE), ...(cursor === null ? {} : { cursor }) })
        const { status, body } = await askClaude(
          api, account.accessToken, organizationUuid,
          `/v1/code/sessions/${encodeURIComponent(sessionId)}/teleport-events?${query.toString()}`,
        )
        const refusal = transcriptRefusalOf(status, body)
        if (refusal !== null) return { kind: "unavailable", reason: refusal }
        const page = status === 200 ? transcriptPageOf(body) : null
        if (page === null) throw new Error(`Claude answered ${status} when asked for the messages of the cloud session.`)
        records.push(...page.records)
        if (page.next === null) break
        cursor = page.next
      }
      return { kind: "records", records, resumeAt: cursor }
    },

    async createSession({ cwd, prompt, name, model }) {
      const { output } = await runInTerminalTrustingRepository(
        command("--cloud", asArgument(prompt), "--name", name, ...(model ? ["--model", model] : [])),
        cwd,
      )
      return createdSessionOf(output)
    },

    async sendMessage({ sessionId, text, cwd }) {
      const run = await capture(command("-p", asArgument(text), "--cloud", sessionId, "--output-format", "json"), cwd, FOLLOW_UP_TIMEOUT_MS)
      const failure = followUpFailureOf(run.stdout, run.exitCode, spokenOutput(run.stderr))
      if (failure !== null) throw new Error(failure)
    },

    async bringHere({ sessionId, cwd }) {
      const run = await capture(command("-p", "/context", "--teleport", sessionId, "--output-format", "json"), cwd, TELEPORT_TIMEOUT_MS)
      return localSessionOf(run.stdout, spokenOutput(run.stderr))
    },
  }
}
