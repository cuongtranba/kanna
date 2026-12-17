import { oneOf } from "#shared/vocab.ts"
import type { AgentProvider } from "#shared/core-types.ts"
import {
  isAntigravityReasoningEffort,
  isClaudeReasoningEffort,
  isCodexReasoningEffort,
  type ModelOptions,
} from "#shared/provider-model-types.ts"
import type { TurnModelSelection } from "#shared/turn-model-selection.ts"

export const HARNESS_BOUNDARIES = ["workspace", "full"] as const
export type HarnessBoundary = (typeof HARNESS_BOUNDARIES)[number]
export const isHarnessBoundary = oneOf(HARNESS_BOUNDARIES)

export const HARNESS_NETWORKS = ["open", "allowlist"] as const
export type HarnessNetwork = (typeof HARNESS_NETWORKS)[number]

export const HARNESS_IDENTITIES = ["coding", "general"] as const
export type HarnessIdentity = (typeof HARNESS_IDENTITIES)[number]

export const HARNESS_SECTIONS = ["genui", "mermaid", "workflow"] as const
export type HarnessSection = (typeof HARNESS_SECTIONS)[number]
export type HarnessSections = Readonly<Record<HarnessSection, boolean>>

export const HARNESS_DEFAULT_PROVIDERS = ["claude", "codex", "antigravity"] as const
export type HarnessDefaultProvider = (typeof HARNESS_DEFAULT_PROVIDERS)[number]
export const isHarnessDefaultProvider = oneOf(HARNESS_DEFAULT_PROVIDERS)

export const HARNESS_ALLOWED_DOMAINS_MAX = 50
export const HARNESS_MODEL_ID_MAX_CHARS = 200
export const HARNESS_DOMAIN_PATTERN = /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/

export interface HarnessProviderDefaults {
  model?: string
  effort?: string
}

export interface HarnessProfile {
  boundary: HarnessBoundary
  network: HarnessNetwork
  allowedDomains: string[]
  sections: HarnessSections
  identity: HarnessIdentity
  defaults: Partial<Record<HarnessDefaultProvider, HarnessProviderDefaults>>
  unattendedTimeBudgetMinutes?: number
}

export const FULL_ACCESS_HARNESS: HarnessProfile = {
  boundary: "full",
  network: "open",
  allowedDomains: [],
  sections: { genui: true, mermaid: true, workflow: true },
  identity: "coding",
  defaults: {},
}

export const WORKSPACE_HARNESS: HarnessProfile = { ...FULL_ACCESS_HARNESS, boundary: "workspace" }

export interface NewProjectHarnessFacts {
  workspaceBoundaryEnabled: boolean
  sandboxAvailable: boolean
}

export function newProjectHarness(facts: NewProjectHarnessFacts): HarnessProfile {
  return facts.workspaceBoundaryEnabled && facts.sandboxAvailable ? WORKSPACE_HARNESS : FULL_ACCESS_HARNESS
}

export const SANDBOX_UNAVAILABLE_MESSAGE =
  "This project's workspace boundary needs a command sandbox, and this machine cannot run one, so Kanna did not start the session without it."
  + " Install the sandbox (on Linux, bubblewrap and socat; native Windows has none), or switch the project's Harness boundary to Full access."

export function harnessOf(project: { harness?: HarnessProfile } | null | undefined): HarnessProfile {
  return project?.harness ?? FULL_ACCESS_HARNESS
}

export function isHarnessEffortFor(provider: HarnessDefaultProvider, effort: string): boolean {
  if (provider === "claude") return isClaudeReasoningEffort(effort)
  if (provider === "codex") return isCodexReasoningEffort(effort)
  return isAntigravityReasoningEffort(effort)
}

export function harnessDefaultSelection(profile: HarnessProfile, provider: AgentProvider): TurnModelSelection {
  if (!isHarnessDefaultProvider(provider)) return {}
  const preferred = profile.defaults[provider]
  if (preferred === undefined) return {}
  const modelOptions: ModelOptions | undefined = preferred.effort === undefined
    ? undefined
    : { [provider]: { reasoningEffort: preferred.effort } }
  return {
    ...(preferred.model === undefined ? {} : { model: preferred.model }),
    ...(modelOptions === undefined ? {} : { modelOptions }),
  }
}
