import { mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach } from "vite-plus/test"
import { parseJsonObject, type JsonObject } from "#shared/json.ts"
import { createChatGptAdvisor, type ChatGptAdvisor } from "#server/chatgpt/chatgpt-advisor.ts"
import { runChatGptCli } from "#server/chatgpt/chatgpt-cli.ts"
import { createChatGptCredentialStore, type ChatGptAuthState, type ChatGptCredentialStore } from "#server/chatgpt/chatgpt-credentials.ts"
import { createChatGptCodexTools, type ChatGptCodexTools } from "#server/chatgpt/chatgpt-tools.ts"
import { startFakeOpenAi, type FakeOpenAi, type FakeOpenAiBehavior } from "#server/test-helpers/fake-openai.ts"

export interface SignInReport {
  code: number
  log: string[]
  warn: string[]
}

export interface ChatGptHarness {
  fake: FakeOpenAi
  dataDir: string
  clock: { now: number }
  advisor: ChatGptAdvisor
  store: ChatGptCredentialStore
  codexTools: ChatGptCodexTools
  newAdvisor(options?: { askTimeoutMs?: number }): ChatGptAdvisor
  ask(args?: JsonObject): Promise<{ isError: boolean; body: JsonObject }>
  signIn(args?: string[], advisor?: ChatGptAdvisor): Promise<SignInReport>
  signInByPaste(pastes: (callbackUrl: string) => string[]): Promise<SignInReport>
  authState(): Promise<ChatGptAuthState>
  authFileMode(): Promise<number>
  stop(): Promise<void>
}

export async function freeLoopbackPort(): Promise<number> {
  const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") })
  const port = probe.port ?? 0
  await probe.stop(true)
  return port
}

async function startHarness(overrides: Partial<FakeOpenAiBehavior>): Promise<ChatGptHarness> {
  const fake = await startFakeOpenAi(overrides)
  const dataDir = await mkdtemp(join(tmpdir(), "kanna-chatgpt-"))
  const clock = { now: Date.now() }
  const store = createChatGptCredentialStore(dataDir)
  const newAdvisor = (options: { askTimeoutMs?: number } = {}) =>
    createChatGptAdvisor({ store, endpoints: fake.endpoints, now: () => clock.now, wait: async () => {}, ...options })
  const advisor = newAdvisor()
  return {
    fake,
    dataDir,
    clock,
    advisor,
    store,
    codexTools: createChatGptCodexTools(advisor),
    newAdvisor,
    async ask(args = { prompt: "Review this plan", model: "gpt-test-1" }) {
      const outcome = await createChatGptCodexTools(advisor).call("chatgpt_ask", args)
      return { isError: outcome?.isError ?? true, body: parseJsonObject(outcome?.text ?? "") ?? {} }
    },
    async signIn(args = [], signingAdvisor = advisor) {
      const report: SignInReport = { code: 0, log: [], warn: [] }
      const visits: Promise<Response>[] = []
      report.code = await runChatGptCli(["login", "--port", String(await freeLoopbackPort()), ...args], {
        advisor: signingAdvisor,
        openUrl: (url) => { visits.push(fetch(url)) },
        log: (message) => report.log.push(message),
        warn: (message) => report.warn.push(message),
        waitMs: 20_000,
      })
      await Promise.all(visits)
      return report
    },
    async signInByPaste(pastes) {
      const report: SignInReport = { code: 0, log: [], warn: [] }
      const landed = Promise.withResolvers<string>()
      report.code = await runChatGptCli(["login", "--port", String(await freeLoopbackPort())], {
        advisor,
        openUrl: (url) => {
          void fetch(url, { redirect: "manual" }).then((response) => landed.resolve(response.headers.get("location") ?? ""))
        },
        async *readPastedLines() {
          for (const line of pastes(await landed.promise)) yield line
        },
        log: (message) => report.log.push(message),
        warn: (message) => report.warn.push(message),
        waitMs: 20_000,
      })
      return report
    },
    authState: () => store.auth.load(),
    authFileMode: async () => (await stat(join(dataDir, "chatgpt-auth.json"))).mode & 0o777,
    async stop() {
      await fake.stop()
      await rm(dataDir, { recursive: true, force: true })
    },
  }
}

export function harnessLifecycle(): { start(overrides?: Partial<FakeOpenAiBehavior>): Promise<ChatGptHarness> } {
  const started: ChatGptHarness[] = []
  afterEach(async () => {
    for (const harness of started.splice(0)) await harness.stop()
  })
  return {
    async start(overrides = {}) {
      const harness = await startHarness(overrides)
      started.push(harness)
      return harness
    },
  }
}
