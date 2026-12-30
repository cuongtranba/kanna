import type { z } from "zod"
import type { NumericBound } from "#shared/numeric.ts"
import { environmentSupports, type RunHarness } from "#shared/run-environments/provider-traits.ts"
import type {
  environmentVariableInputSchema,
  environmentVariablePublicSchema,
  runEnvironmentInputSchema,
  runEnvironmentPatchSchema,
  runEnvironmentPublicSchema,
  runQuotaPauseSchema,
} from "#shared/run-environments/settings.schema.ts"

export type RunEnvironmentPublic = z.output<typeof runEnvironmentPublicSchema>
export type RunEnvironmentInput = z.output<typeof runEnvironmentInputSchema>
export type RunEnvironmentPatch = z.output<typeof runEnvironmentPatchSchema>
export type EnvironmentVariablePublic = z.output<typeof environmentVariablePublicSchema>
export type EnvironmentVariableInput = z.output<typeof environmentVariableInputSchema>
export type RunQuotaPause = z.output<typeof runQuotaPauseSchema>

export type RunVariables = Readonly<Record<string, string>>

export const LOCAL_ENVIRONMENT_ID = "local"
export const CLOUD_ENVIRONMENT_ID = "claude-cloud"
export const ENVIRONMENT_NAMES = { local: "This machine", cloud: "Claude cloud" } as const

export const RUN_SLOTS_DEFAULT = 3
export const KEPT_SLOTS_DEFAULT = 1
export const PROVIDER_SLOT_LIMIT_DEFAULT = 3
export const WARM_PROCESSES_DEFAULT = 4
export const RUN_QUOTA_PAUSE_DEFAULTS: RunQuotaPause = { claude: 80, codex: 80 }

export function defaultRunEnvironment(kind: RunEnvironmentPublic["kind"]): RunEnvironmentPublic & { variables: never[] } {
  const rule = (harness: RunHarness) => ({ allowed: environmentSupports(kind, harness), slotLimit: PROVIDER_SLOT_LIMIT_DEFAULT })
  return {
    id: kind === "local" ? LOCAL_ENVIRONMENT_ID : CLOUD_ENVIRONMENT_ID,
    kind,
    name: ENVIRONMENT_NAMES[kind],
    enabled: true,
    isDefault: kind === "local",
    slots: RUN_SLOTS_DEFAULT,
    keptSlots: KEPT_SLOTS_DEFAULT,
    providers: { claude: rule("claude"), codex: rule("codex"), antigravity: rule("antigravity") },
    warmProcesses: WARM_PROCESSES_DEFAULT,
    variables: [],
    folderPolicy: "worktree",
  }
}

function atLeast(path: string, min: number): NumericBound {
  return { path, min, max: Number.POSITIVE_INFINITY, integer: true }
}

export const RUN_SLOTS_BOUND = atLeast("runEnvironments.slots", 1)
export const PROVIDER_SLOT_LIMIT_BOUND = atLeast("runEnvironments.providers.slotLimit", 1)
export const WARM_PROCESSES_BOUND = atLeast("runEnvironments.warmProcesses", 1)
export const RUN_QUOTA_PAUSE_BOUND: NumericBound = { path: "runQuotaPause", min: 1, max: 100, integer: true }

export function keptSlotsBound(slots: number): NumericBound {
  return { path: "runEnvironments.keptSlots", min: 0, max: slots - 1, integer: true }
}

export function effectiveWarmProcesses(environment: Pick<RunEnvironmentPublic, "slots" | "warmProcesses">): number {
  return Math.max(environment.slots, environment.warmProcesses)
}

export function runEnvironmentFor<E extends Pick<RunEnvironmentPublic, "id" | "enabled" | "isDefault">>(
  environments: readonly E[],
  chosenId: string | null | undefined,
): E | undefined {
  return environments.find((environment) => environment.id === chosenId && environment.enabled)
    ?? environments.find((environment) => environment.isDefault)
}

export function localEnvironmentOf<E extends { readonly id: string }>(environments: readonly E[]): E | undefined {
  return environments.find((environment) => environment.id === LOCAL_ENVIRONMENT_ID)
}

const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
const SECRET_NAME = /key|token|secret|pass|credential|auth|private|dsn|cookie|connection|webhook|ur[il]$|(?:^|_)pat(?:$|_)/i

export function variableNameViolation(name: string): string | null {
  return VARIABLE_NAME.test(name) ? null : "A variable name uses letters, digits and underscores, and does not start with a digit."
}

export function isSecretVariableName(name: string): boolean {
  return SECRET_NAME.test(name)
}
