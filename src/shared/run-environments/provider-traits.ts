import type { AgentProvider } from "#shared/core-types.ts"
import { oneOf } from "#shared/vocab.ts"

export const RUN_HARNESSES = ["claude", "codex", "antigravity"] as const
export type RunHarness = (typeof RUN_HARNESSES)[number]
export const isRunHarness = oneOf(RUN_HARNESSES)

export interface HarnessTraits {
  readonly label: string
  readonly quotaReadable: boolean
  readonly confinable: boolean
}

export const HARNESS_TRAITS: Readonly<Record<RunHarness, HarnessTraits>> = {
  claude: { label: "Claude Code", quotaReadable: true, confinable: true },
  codex: { label: "Codex", quotaReadable: true, confinable: true },
  antigravity: { label: "Antigravity", quotaReadable: false, confinable: false },
}

export interface ProviderRunTraits {
  readonly harness: RunHarness
  readonly drawsHarnessQuota: boolean
  readonly runsInCloud: boolean
}

export const PROVIDER_RUN_TRAITS: Readonly<Record<AgentProvider, ProviderRunTraits>> = {
  claude: { harness: "claude", drawsHarnessQuota: true, runsInCloud: true },
  codex: { harness: "codex", drawsHarnessQuota: true, runsInCloud: false },
  antigravity: { harness: "antigravity", drawsHarnessQuota: true, runsInCloud: false },
  openrouter: { harness: "claude", drawsHarnessQuota: false, runsInCloud: false },
  custom: { harness: "claude", drawsHarnessQuota: false, runsInCloud: false },
}

export function environmentSupports(kind: "local" | "cloud", harness: RunHarness): boolean {
  return kind === "local" || Object.values(PROVIDER_RUN_TRAITS).some((traits) => traits.runsInCloud && traits.harness === harness)
}
