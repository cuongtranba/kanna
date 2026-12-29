import { Plus, X } from "lucide-react"
import { HARNESS_TRAITS } from "#shared/run-environments/provider-traits.ts"
import type { RunEnvironmentPatch, RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import { VARIABLE_SCOPES } from "#shared/run-environments/vocabulary.ts"
import { oneOf } from "#shared/vocab.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { EnvironmentBlock } from "#client/app/run-environments/EnvironmentBlock.tsx"
import {
  draftInputs,
  draftsViolation,
  EnvironmentVariablesStore,
  isMasked,
  savedDrafts,
} from "#client/app/run-environments/EnvironmentVariables.store.ts"

const isVariableScope = oneOf(VARIABLE_SCOPES)

const scopeLabel = (scope: (typeof VARIABLE_SCOPES)[number]) => (scope === "all" ? "All providers" : HARNESS_TRAITS[scope].label)

interface Props {
  readonly environment: RunEnvironmentPublic
  readonly onUpdate: (patch: RunEnvironmentPatch) => Promise<void>
}

export const EnvironmentVariables = withScopedStore(EnvironmentVariablesStore, EnvironmentVariablesContent)

function EnvironmentVariablesContent({ environment, onUpdate }: Props) {
  const saved = environment.variables
  const drafts = EnvironmentVariablesStore.useScopedStore((state) => state.drafts)
  const add = EnvironmentVariablesStore.useScopedStore((state) => state.add)
  const change = EnvironmentVariablesStore.useScopedStore((state) => state.change)
  const remove = EnvironmentVariablesStore.useScopedStore((state) => state.remove)
  const discard = EnvironmentVariablesStore.useScopedStore((state) => state.discard)
  const saveKey = pendingActionKey("settings.runEnvironments.variables", environment.id)
  const saving = usePendingAction(saveKey)
  const rows = drafts ?? savedDrafts(saved)
  const violation = drafts ? draftsViolation(drafts) : null

  function save(next: NonNullable<typeof drafts>) {
    runPendingAction(saveKey, async () => {
      await onUpdate({ variables: draftInputs(next) })
      discard()
    })
  }

  return (
    <EnvironmentBlock
      title="Environment variables"
      description="Set for every run here, or for one provider only."
      action={(
        <Button variant="outline" size="sm" disabled={saving} onClick={() => add(saved)}>
          <Plus className="size-4" />
          Add variable
        </Button>
      )}
    >
      {rows.length === 0 && drafts === null ? null : (
        <div className="flex flex-col gap-[9px]">
          {rows.map((row) => (
            <div key={row.key} role="group" aria-label={row.name || "New variable"} className="flex flex-wrap gap-[9px]">
              <Input
                aria-label="Variable name"
                placeholder="NAME"
                spellCheck={false}
                autoCapitalize="off"
                disabled={saving}
                value={row.name}
                onChange={(event) => change(saved, row.key, { name: event.target.value })}
                className="h-10 min-w-0 flex-[1_1_180px] py-0 font-mono max-md:h-11"
              />
              <Input
                aria-label="Variable value"
                type={isMasked(row) ? "password" : "text"}
                notLoginCredential
                placeholder={row.value === null ? "Saved. Type to replace it" : "value"}
                spellCheck={false}
                disabled={saving}
                value={row.value ?? ""}
                onChange={(event) => change(saved, row.key, { value: event.target.value })}
                className="h-10 min-w-0 flex-[2_1_240px] py-0 font-mono max-md:h-11"
              />
              <Select value={row.scope} disabled={saving} onValueChange={(scope) => { if (isVariableScope(scope)) change(saved, row.key, { scope }) }}>
                <SelectTrigger aria-label="Applies to" className="h-10 min-w-0 flex-[0_1_160px] max-md:h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {VARIABLE_SCOPES.map((scope) => <SelectItem key={scope} value={scope}>{scopeLabel(scope)}</SelectItem>)}
                </SelectContent>
              </Select>
              <button
                type="button"
                aria-label={`Remove ${row.name || "variable"}`}
                disabled={saving}
                onClick={() => remove(saved, row.key)}
                className="inline-flex h-10 w-[38px] shrink-0 items-center justify-center rounded-[9px] text-muted-foreground hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50 max-md:size-11"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
          ))}
          {drafts ? (
            <div className="flex flex-wrap items-center gap-[9px]">
              <Button size="sm" pending={saving} disabled={violation !== null} onClick={() => save(drafts)}>Save variables</Button>
              <Button variant="outline" size="sm" disabled={saving} onClick={discard}>Discard</Button>
              {violation ? <span className="min-w-0 text-13 text-muted-foreground">{violation}</span> : null}
            </div>
          ) : null}
        </div>
      )}
    </EnvironmentBlock>
  )
}
