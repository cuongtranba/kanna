import type { RunHarness } from "#shared/run-environments/provider-traits.ts"
import {
  isSecretVariableName,
  variableNameViolation,
  type EnvironmentVariableInput,
  type EnvironmentVariablePublic,
} from "#shared/run-environments/settings.ts"
import { createScopedStore } from "#client/lib/createScopedStore.tsx"

export interface VariableDraft {
  readonly key: string
  readonly id?: string
  readonly name: string
  readonly value: string | null
  readonly secret: boolean
  readonly scope: "all" | RunHarness
}

interface EnvironmentVariablesState {
  drafts: readonly VariableDraft[] | null
  added: number
  add(saved: readonly EnvironmentVariablePublic[]): void
  change(saved: readonly EnvironmentVariablePublic[], key: string, change: Partial<Pick<VariableDraft, "name" | "value" | "scope">>): void
  remove(saved: readonly EnvironmentVariablePublic[], key: string): void
  discard(): void
}

export function savedDrafts(saved: readonly EnvironmentVariablePublic[]): readonly VariableDraft[] {
  return saved.map(({ id, name, value, secret, scope }) => ({ key: id, id, name, value, secret, scope }))
}

export const EnvironmentVariablesStore = createScopedStore<undefined, EnvironmentVariablesState>("EnvironmentVariables", () => (set) => ({
  drafts: null,
  added: 0,
  add: (saved) => set(({ drafts, added }) => ({
    added: added + 1,
    drafts: [...(drafts ?? savedDrafts(saved)), { key: `new-${added}`, name: "", value: "", secret: false, scope: "all" }],
  })),
  change: (saved, key, change) => set(({ drafts }) => ({
    drafts: (drafts ?? savedDrafts(saved)).map((draft) => (draft.key === key ? { ...draft, ...change } : draft)),
  })),
  remove: (saved, key) => set(({ drafts }) => ({ drafts: (drafts ?? savedDrafts(saved)).filter((draft) => draft.key !== key) })),
  discard: () => set({ drafts: null }),
}))

export function isMasked({ name, secret }: VariableDraft): boolean {
  return secret || isSecretVariableName(name)
}

export function draftsViolation(drafts: readonly VariableDraft[]): string | null {
  const taken = new Set<string>()
  for (const { name, scope } of drafts) {
    if (name.trim() === "") return "Give each variable a name."
    const violation = variableNameViolation(name.trim())
    if (violation) return violation
    const place = `${scope} ${name.trim()}`
    if (taken.has(place)) return `${name.trim()} is listed twice for the same provider.`
    taken.add(place)
  }
  return null
}

export function draftInputs(drafts: readonly VariableDraft[]): EnvironmentVariableInput[] {
  return drafts.map(({ id, name, value, scope }) => ({ ...(id === undefined ? {} : { id }), name: name.trim(), value, scope }))
}
