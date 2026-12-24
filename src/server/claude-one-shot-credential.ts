import type { OAuthTokenEntry } from "#shared/types.ts"
import { withPoolCredential } from "#server/claude-spawn-helpers.ts"
import type { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"

const NESTED_CLAUDE_CODE_ENV_KEYS = [
  "CLAUDECODE",
  "CLAUDE_CODE_ENTRYPOINT",
  "CLAUDE_CODE_EXECPATH",
  "CLAUDE_CODE_SUBAGENT_MODEL",
  "CLAUDE_AGENT_SDK_VERSION",
  "AI_AGENT",
] as const

export function envWithoutParentClaudeCode(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const cleaned: NodeJS.ProcessEnv = { ...env }
  for (const key of NESTED_CLAUDE_CODE_ENV_KEYS) {
    delete cleaned[key]
  }
  return cleaned
}

export interface OneShotCredential {
  env: NodeJS.ProcessEnv
  token: OAuthTokenEntry | null
  release(): void
}

export function leaseOneShotCredential(
  pool: OAuthTokenPool | null,
  processEnv: NodeJS.ProcessEnv,
): OneShotCredential | null {
  const parentEnv = envWithoutParentClaudeCode(processEnv)
  const lease = pool?.pickEphemeral() ?? null
  if (lease === null) return pool?.hasAnyToken() ? null : { env: parentEnv, token: null, release: () => {} }
  const env = withPoolCredential(parentEnv, lease.token.token)
  if (lease.token.baseUrl) env.ANTHROPIC_BASE_URL = lease.token.baseUrl
  return { env, token: lease.token, release: () => lease.release() }
}
