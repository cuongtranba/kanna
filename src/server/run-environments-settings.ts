import { randomUUID } from "node:crypto"
import { isRecord } from "#shared/errors.ts"
import { assertWithinBound, normalizeBounded, type NumericBound } from "#shared/numeric.ts"
import {
  environmentSupports,
  HARNESS_TRAITS,
  PROVIDER_RUN_TRAITS,
  type RunHarness,
} from "#shared/run-environments/provider-traits.ts"
import {
  CLOUD_ENVIRONMENT_ID,
  defaultRunEnvironment,
  ENVIRONMENT_NAMES,
  isSecretVariableName,
  keptSlotsBound,
  LOCAL_ENVIRONMENT_ID,
  PROVIDER_SLOT_LIMIT_BOUND,
  RUN_QUOTA_PAUSE_BOUND,
  RUN_QUOTA_PAUSE_DEFAULTS,
  RUN_SLOTS_BOUND,
  variableNameViolation,
  WARM_PROCESSES_BOUND,
  WARM_PROCESSES_DEFAULT,
  type EnvironmentVariableInput,
  type EnvironmentVariablePublic,
  type RunEnvironmentInput,
  type RunEnvironmentPatch,
  type RunEnvironmentPublic,
  type RunQuotaPause,
} from "#shared/run-environments/settings.ts"
import { FOLDER_POLICIES, VARIABLE_SCOPES } from "#shared/run-environments/vocabulary.ts"
import { readSettingsSection } from "#shared/settings/read-fields.ts"
import type { CollectionPatch } from "#shared/app-settings-types.ts"
import { applyCollectionPatch, type CollectionCrud } from "#server/settings-collection.ts"
import type { AgentProvider } from "#shared/core-types.ts"

type StoredVariable = Omit<EnvironmentVariablePublic, "value"> & { value: string }

export type StoredRunEnvironment = Omit<RunEnvironmentPublic, "variables"> & { variables: StoredVariable[] }

function checked(bound: NumericBound, value: number | undefined, current: number): number {
  if (value === undefined) return current
  assertWithinBound(bound, value)
  return value
}

function nextVariables(inputs: readonly EnvironmentVariableInput[], current: readonly StoredVariable[]): StoredVariable[] {
  const next: StoredVariable[] = []
  for (const input of inputs) {
    const name = input.name.trim()
    const violation = variableNameViolation(name)
    if (violation) throw new Error(violation)
    if (next.some((other) => other.name === name && other.scope === input.scope)) {
      throw new Error(`${name} is listed twice for the same provider.`)
    }
    const existing = current.find((candidate) => candidate.id === input.id)
    if (input.value === null && !existing) throw new Error(`${name} needs a value.`)
    const kept = input.value === null
    next.push({
      id: existing?.id ?? randomUUID(),
      name,
      value: input.value ?? existing?.value ?? "",
      secret: isSecretVariableName(name) || (kept && existing?.secret === true),
      scope: input.scope,
    })
  }
  return next
}

function defaultEnvironmentRefusal(environment: Pick<StoredRunEnvironment, "name">, action: string): string {
  return `${environment.name} is the default environment. Make another environment the default before you ${action}.`
}

function withOneDefault(environments: readonly StoredRunEnvironment[], preferredId?: string): StoredRunEnvironment[] {
  const usable = environments.filter((environment) => environment.enabled)
  const chosen = usable.find((environment) => environment.id === preferredId)
    ?? usable.find((environment) => environment.isDefault)
    ?? usable[0]
    ?? environments[0]
  return environments.map((environment) => environment === chosen
    ? { ...environment, enabled: true, isDefault: true }
    : { ...environment, isDefault: false })
}

const RUN_ENVIRONMENT_CRUD: CollectionCrud<StoredRunEnvironment, RunEnvironmentInput, RunEnvironmentPatch> = {
  create(input, current) {
    const environment = defaultRunEnvironment(input.kind)
    if (current.some((other) => other.id === environment.id)) throw new Error(`${environment.name} is already added.`)
    return environment
  },
  update(existing, patch) {
    const enabled = patch.enabled ?? existing.enabled
    if (patch.isDefault && !enabled) throw new Error(`Turn ${existing.name} on before you make it the default.`)
    if (existing.isDefault && !enabled) throw new Error(defaultEnvironmentRefusal(existing, "turn it off"))
    const slots = checked(RUN_SLOTS_BOUND, patch.slots, existing.slots)
    const rule = (harness: RunHarness) => {
      const current = existing.providers[harness]
      const change = patch.providers?.[harness]
      if (change?.allowed === true && !environmentSupports(existing.kind, harness)) {
        throw new Error(`${HARNESS_TRAITS[harness].label} cannot run in ${existing.name}.`)
      }
      return {
        allowed: change?.allowed ?? current.allowed,
        slotLimit: checked(PROVIDER_SLOT_LIMIT_BOUND, change?.slotLimit, current.slotLimit),
      }
    }
    return {
      ...existing,
      enabled,
      isDefault: patch.isDefault ?? existing.isDefault,
      slots,
      keptSlots: checked(keptSlotsBound(slots), patch.keptSlots, Math.min(existing.keptSlots, slots - 1)),
      providers: { claude: rule("claude"), codex: rule("codex"), antigravity: rule("antigravity") },
      warmProcesses: checked(WARM_PROCESSES_BOUND, patch.warmProcesses, existing.warmProcesses),
      variables: patch.variables ? nextVariables(patch.variables, existing.variables) : existing.variables,
      folderPolicy: patch.folderPolicy ?? existing.folderPolicy,
    }
  },
  notFound: (id) => new Error(`Run environment ${id} not found`),
}

export function applyRunEnvironmentsPatch(
  current: StoredRunEnvironment[],
  patch: CollectionPatch<RunEnvironmentInput, RunEnvironmentPatch> | undefined,
): StoredRunEnvironment[] {
  if (patch?.delete?.id === LOCAL_ENVIRONMENT_ID) throw new Error(`${ENVIRONMENT_NAMES.local} cannot be removed.`)
  const removed = current.find((environment) => environment.id === patch?.delete?.id)
  if (removed?.isDefault) throw new Error(defaultEnvironmentRefusal(removed, "remove it"))
  const next = applyCollectionPatch(current, patch, RUN_ENVIRONMENT_CRUD)
  if (!next) return current
  return withOneDefault(next, patch?.update?.patch.isDefault ? patch.update.id : undefined)
}

function readVariables<T>(value: T, warnings: string[]): StoredVariable[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((raw): StoredVariable[] => {
    const field = readSettingsSection(raw, "runEnvironments.variables", warnings)
    const name = field.trimmedString("name", "")
    if (variableNameViolation(name)) {
      warnings.push("runEnvironments.variables: dropped an entry without a valid name")
      return []
    }
    return [{
      id: field.trimmedString("id", "") || randomUUID(),
      name,
      value: typeof field.source?.value === "string" ? field.source.value : "",
      secret: field.source?.secret === true || isSecretVariableName(name),
      scope: field.member("scope", VARIABLE_SCOPES, "all", `one of ${VARIABLE_SCOPES.join(", ")}`),
    }]
  })
}

function readEnvironment<T>(value: T, fallback: StoredRunEnvironment, warnings: string[]): StoredRunEnvironment {
  const field = readSettingsSection(value, "runEnvironments", warnings)
  const slots = field.bounded("slots", RUN_SLOTS_BOUND, fallback.slots, "clamp")
  const providers = isRecord(field.source?.providers) ? field.source.providers : null
  const rule = (harness: RunHarness) => {
    const stored = readSettingsSection(providers?.[harness], `runEnvironments.providers.${harness}`, warnings)
    return {
      allowed: environmentSupports(fallback.kind, harness) && stored.boolean("allowed", fallback.providers[harness].allowed),
      slotLimit: stored.bounded("slotLimit", PROVIDER_SLOT_LIMIT_BOUND, fallback.providers[harness].slotLimit, "clamp"),
    }
  }
  return {
    ...fallback,
    enabled: field.boolean("enabled", fallback.enabled),
    isDefault: field.boolean("isDefault", fallback.isDefault),
    slots,
    keptSlots: field.bounded("keptSlots", keptSlotsBound(slots), Math.min(fallback.keptSlots, slots - 1), "clamp"),
    providers: { claude: rule("claude"), codex: rule("codex"), antigravity: rule("antigravity") },
    warmProcesses: field.bounded("warmProcesses", WARM_PROCESSES_BOUND, fallback.warmProcesses, "clamp"),
    variables: readVariables(field.source?.variables, warnings),
    folderPolicy: field.member("folderPolicy", FOLDER_POLICIES, fallback.folderPolicy, "worktree or project"),
  }
}

function warmProcessesBeforeEnvironments<T>(claudeDriver: T): number {
  const lifecycle = isRecord(claudeDriver) && isRecord(claudeDriver.lifecycle) ? claudeDriver.lifecycle : null
  return normalizeBounded(WARM_PROCESSES_BOUND, lifecycle?.maxConcurrent, WARM_PROCESSES_DEFAULT, "clamp", [])
}

export function normalizeRunEnvironments<T, D>(value: T, claudeDriver: D, warnings: string[]): StoredRunEnvironment[] {
  if (value !== undefined && !Array.isArray(value)) warnings.push("runEnvironments must be an array")
  const stored: ReadonlyArray<object | null> = Array.isArray(value) ? value.map((entry) => (isRecord(entry) ? entry : null)) : []
  const byId = (id: string) => stored.find((entry) => isRecord(entry) && entry.id === id)
  const local = readEnvironment(
    byId(LOCAL_ENVIRONMENT_ID) ?? undefined,
    { ...defaultRunEnvironment("local"), warmProcesses: warmProcessesBeforeEnvironments(claudeDriver) },
    warnings,
  )
  const cloud = byId(CLOUD_ENVIRONMENT_ID)
  return withOneDefault(cloud ? [local, readEnvironment(cloud, defaultRunEnvironment("cloud"), warnings)] : [local])
}

export function normalizeRunQuotaPause<T>(value: T, warnings: string[]): RunQuotaPause {
  const field = readSettingsSection(value, "runQuotaPause", warnings)
  return {
    claude: field.bounded("claude", RUN_QUOTA_PAUSE_BOUND, RUN_QUOTA_PAUSE_DEFAULTS.claude, "clamp"),
    codex: field.bounded("codex", RUN_QUOTA_PAUSE_BOUND, RUN_QUOTA_PAUSE_DEFAULTS.codex, "clamp"),
  }
}

export function assertRunQuotaPause(patch: Partial<RunQuotaPause> | undefined): void {
  for (const percent of [patch?.claude, patch?.codex]) {
    if (percent !== undefined) assertWithinBound(RUN_QUOTA_PAUSE_BOUND, percent)
  }
}

export function toPublicRunEnvironment(environment: StoredRunEnvironment): RunEnvironmentPublic {
  return {
    ...environment,
    variables: environment.variables.map((variable) => ({ ...variable, value: variable.secret ? null : variable.value })),
  }
}

export function environmentVariablesFor(
  environments: readonly StoredRunEnvironment[],
  environmentId: string,
  provider: AgentProvider,
): Readonly<Record<string, string>> {
  const variables = environments.find((environment) => environment.id === environmentId)?.variables ?? []
  const { harness } = PROVIDER_RUN_TRAITS[provider]
  const forScope = (scope: StoredVariable["scope"]) =>
    variables.filter((variable) => variable.scope === scope).map((variable) => [variable.name, variable.value])
  return Object.fromEntries([...forScope("all"), ...forScope(harness)])
}
