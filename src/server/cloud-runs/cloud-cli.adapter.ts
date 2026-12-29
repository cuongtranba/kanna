import { claudeCommand, signedInCliEnv } from "#server/signed-in-claude.adapter.ts"
import { spawnCapture } from "#server/process-utils.adapter.ts"
import {
  createdSessionOf,
  followUpFailureOf,
  localSessionOf,
  spokenOutput,
  type CloudCli,
} from "#server/cloud-runs/cloud-cli.ts"

const LAUNCH_TIMEOUT_MS = 120_000
const FOLLOW_UP_TIMEOUT_MS = 120_000
const TELEPORT_TIMEOUT_MS = 180_000
const TERMINAL_DRAIN_MS = 2_000

function asArgument(text: string): string {
  return text.startsWith("-") ? `\n${text}` : text
}

async function runInTerminal(argv: string[], cwd: string): Promise<{ output: string; exitCode: number }> {
  const decoder = new TextDecoder()
  const closed = Promise.withResolvers<void>()
  let output = ""
  const child = Bun.spawn(argv, {
    cwd,
    env: signedInCliEnv(),
    timeout: LAUNCH_TIMEOUT_MS,
    terminal: {
      cols: 400,
      rows: 50,
      data: (_terminal, data) => { output += decoder.decode(data, { stream: true }) },
      exit: () => { closed.resolve() },
    },
  })
  const exitCode = await child.exited
  await Promise.race([closed.promise, Bun.sleep(TERMINAL_DRAIN_MS)])
  child.terminal?.close()
  return { output, exitCode }
}

function capture(argv: string[], cwd: string, timeoutMs: number) {
  return spawnCapture(argv, { cwd, env: signedInCliEnv(), signal: AbortSignal.timeout(timeoutMs) })
}

export const claudeCloudCli: CloudCli = {
  async createSession({ cwd, prompt, name, model }) {
    const { output } = await runInTerminal(
      claudeCommand("--cloud", asArgument(prompt), "--name", name, ...(model ? ["--model", model] : [])),
      cwd,
    )
    return createdSessionOf(output)
  },

  async sendMessage({ sessionId, text, cwd }) {
    const run = await capture(claudeCommand("-p", asArgument(text), "--cloud", sessionId, "--output-format", "json"), cwd, FOLLOW_UP_TIMEOUT_MS)
    const failure = followUpFailureOf(run.stdout, run.exitCode, spokenOutput(run.stderr))
    if (failure !== null) throw new Error(failure)
  },

  async bringHere({ sessionId, cwd }) {
    const run = await capture(claudeCommand("-p", "/context", "--teleport", sessionId, "--output-format", "json"), cwd, TELEPORT_TIMEOUT_MS)
    return localSessionOf(run.stdout, spokenOutput(run.stderr))
  },
}
