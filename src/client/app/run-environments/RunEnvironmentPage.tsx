import { useCallback } from "react"
import { MessageCircle } from "lucide-react"
import { environmentSupports, HARNESS_TRAITS, RUN_HARNESSES, type RunHarness } from "#shared/run-environments/provider-traits.ts"
import type { RunQuotasSnapshot } from "#shared/run-environments/runs-snapshot.ts"
import {
  effectiveWarmProcesses,
  keptSlotsBound,
  LOCAL_ENVIRONMENT_ID,
  PROVIDER_SLOT_LIMIT_BOUND,
  RUN_SLOTS_BOUND,
  RUN_SLOTS_DEFAULT,
  KEPT_SLOTS_DEFAULT,
  WARM_PROCESSES_DEFAULT,
  WARM_PROCESSES_BOUND,
  type RunEnvironmentPatch,
  type RunEnvironmentPublic,
} from "#shared/run-environments/settings.ts"
import { FOLDER_POLICIES } from "#shared/run-environments/vocabulary.ts"
import { oneOf } from "#shared/vocab.ts"
import type { RunEnvironmentsState } from "#client/app/run-environments/useRunQuotas.ts"
import { useAppSettingsCrudHandlers } from "#client/app/appSettingsCrud.ts"
import { PendingSegmentedControl } from "#client/app/PendingSegmentedControl.tsx"
import { useAppDialog } from "#client/components/ui/app-dialog.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { withCommandFeedback } from "#client/lib/commandFeedback.ts"
import { cn } from "#client/lib/utils.ts"
import { useRunEnvironmentsSectionStore } from "#client/stores/runEnvironmentsSectionStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { EnvironmentBlock } from "#client/app/run-environments/EnvironmentBlock.tsx"
import { EnvironmentTable, EnvironmentTableName } from "#client/app/run-environments/EnvironmentTable.tsx"
import { EnvironmentVariables } from "#client/app/run-environments/EnvironmentVariables.tsx"
import { NumberField } from "#client/app/run-environments/NumberField.tsx"
import { useRunQuotas } from "#client/app/run-environments/useRunQuotas.ts"

const MARKS_SHOWN = 12
const isFolderPolicy = oneOf(FOLDER_POLICIES)
const FOLDER_POLICY_LABELS: Readonly<Record<RunEnvironmentPublic["folderPolicy"], string>> = {
  worktree: "One worktree per run",
  project: "The project folder",
}
const ON_OFF_OPTIONS = [
  { value: "off" as const, label: "Off" },
  { value: "on" as const, label: "On" },
]
const ALWAYS_ON_OPTIONS = [
  { value: "off" as const, label: "Off", disabled: true },
  { value: "on" as const, label: "On" },
]
const PROVIDER_COLUMNS = [
  { label: "Provider", width: "w-[33%]" },
  { label: "Quota", width: "w-[19%]" },
  { label: "Can be confined", width: "w-[18%]" },
  { label: "Slot limit", width: "w-[14%]", end: true },
  { label: "Allowed", width: "w-[16%]", end: true },
] as const

type UpdateEnvironment = (patch: RunEnvironmentPatch) => Promise<void>

interface EnvironmentProps {
  readonly environment: RunEnvironmentPublic
  readonly update: UpdateEnvironment
}

const fieldKey = (environment: RunEnvironmentPublic, field: string) => pendingActionKey("settings.runEnvironments", environment.id, field)

function SlotMarks({ slots, keptSlots }: Pick<RunEnvironmentPublic, "slots" | "keptSlots">) {
  const shared = slots - keptSlots
  const marks = Array.from({ length: Math.min(slots, MARKS_SHOWN) }, (_, index) => ({ key: `slot-${index}`, kept: index >= shared }))
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {marks.map(({ key, kept }) => (
        <span key={key} aria-hidden="true" className={cn("inline-flex h-[30px] w-[38px] items-center justify-center rounded-[9px] border text-muted-foreground", kept ? "border-dashed border-input" : "border-card-border bg-field")}>
          {kept ? <MessageCircle strokeWidth={1.7} className="size-4" /> : <WorkspaceIcon name="bolt" className="size-4" />}
        </span>
      ))}
      <span className="ml-1.5 text-13 tabular-nums text-muted-foreground">
        {keptSlots === 0 ? `${shared} shared` : `${shared} shared, ${keptSlots} kept for your sessions`}
      </span>
    </div>
  )
}

function quotaSummary(harness: RunHarness, quotas: RunQuotasSnapshot | null): string {
  const windows = quotas?.[harness]
  if (HARNESS_TRAITS[harness].quotaReadable && !windows) return "Reading\u2026"
  if (!windows || windows.length === 0) return "Not reported"
  return windows.map(({ id, usedPercent }) => `${id === "weekly" ? "Weekly" : "5-hour"} ${Math.round(usedPercent)}%`).join(", ")
}

const PROVIDER_NOTES: Readonly<Record<RunHarness, string | null>> = {
  claude: "Also OpenRouter and custom endpoints",
  codex: null,
  antigravity: null,
}

function ProviderRow({ environment, update, harness, quotas }: EnvironmentProps & { readonly harness: RunHarness; readonly quotas: RunQuotasSnapshot | null }) {
  const traits = HARNESS_TRAITS[harness]
  const rule = environment.providers[harness]
  return (
    <tr>
      <EnvironmentTableName note={environment.kind === "local" ? PROVIDER_NOTES[harness] : null}>{traits.label}</EnvironmentTableName>
      <td className="p-3 tabular-nums text-muted-foreground">{quotaSummary(harness, quotas)}</td>
      <td className="p-3 text-muted-foreground">{traits.confinable ? "Yes" : "No"}</td>
      <td className="p-3 text-right">
        {rule.allowed ? (
          <div className="flex justify-end">
            <NumberField
              label={`${traits.label} slot limit`}
              value={rule.slotLimit}
              range={PROVIDER_SLOT_LIMIT_BOUND}
              pendingKey={fieldKey(environment, `limit.${harness}`)}
              onCommit={(slotLimit) => update({ providers: { [harness]: { slotLimit } } })}
              inputClassName="w-14 px-2.5 py-[7px] text-right"
            />
          </div>
        ) : <span className="text-muted-foreground">None</span>}
      </td>
      <td className="py-3 pl-3 pr-[18px] text-right">
        <div role="group" aria-label={`Allow ${traits.label}`}>
          <PendingSegmentedControl
            pendingKey={fieldKey(environment, `allowed.${harness}`)}
            value={rule.allowed ? "on" : "off"}
            onValueChange={(next) => update({ providers: { [harness]: { allowed: next === "on" } } })}
            options={ON_OFF_OPTIONS}
            size="sm"
          />
        </div>
      </td>
    </tr>
  )
}

function AvailabilityBlocks({ environment, update }: EnvironmentProps) {
  const { name, enabled, isDefault } = environment
  const defaultKey = fieldKey(environment, "isDefault")
  const makingDefault = usePendingAction(defaultKey)
  return (
    <>
      <EnvironmentBlock
        title="Use this environment"
        description={isDefault
          ? "The default environment is always on. Make another environment the default to turn this one off."
          : "While it is off, no session starts here. A session that chose it runs in the default environment instead."}
        action={(
          <div role="group" aria-label={`Use ${name}`}>
            <PendingSegmentedControl
              pendingKey={fieldKey(environment, "enabled")}
              value={enabled ? "on" : "off"}
              onValueChange={(next) => update({ enabled: next === "on" })}
              options={isDefault ? ALWAYS_ON_OPTIONS : ON_OFF_OPTIONS}
              size="sm"
            />
          </div>
        )}
      />
      <EnvironmentBlock
        title="Default environment"
        description="A session runs in the default environment unless you choose another one for it in the composer."
        action={isDefault ? (
          <span className="shrink-0 text-13 text-muted-foreground">This is the default</span>
        ) : (
          <Button variant="outline" size="sm" pending={makingDefault} disabled={!enabled} onClick={() => runPendingAction(defaultKey, () => update({ isDefault: true }))}>
            Make default
          </Button>
        )}
      />
    </>
  )
}

function WorkingFolderBlock({ environment, update }: EnvironmentProps) {
  const key = fieldKey(environment, "folderPolicy")
  const pending = usePendingAction(key)
  return (
    <EnvironmentBlock
      title="Working folder"
      description="Sessions that share a folder work at the same time and can overwrite each other's files. Kanna warns you in both sessions."
      action={(
        <Select
          value={environment.folderPolicy}
          disabled={pending}
          onValueChange={(folderPolicy) => { if (isFolderPolicy(folderPolicy)) runPendingAction(key, () => update({ folderPolicy })) }}
        >
          <SelectTrigger aria-label="Working folder" aria-busy={pending || undefined} className="w-[210px] max-w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {FOLDER_POLICIES.map((policy) => <SelectItem key={policy} value={policy}>{FOLDER_POLICY_LABELS[policy]}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
    />
  )
}

function RemoveEnvironmentBlock({ environment, onDelete }: { readonly environment: RunEnvironmentPublic; readonly onDelete: (id: string) => Promise<void> }) {
  const dialog = useAppDialog()
  const showAllEnvironments = useRunEnvironmentsSectionStore((state) => state.showAllEnvironments)
  const key = fieldKey(environment, "remove")
  const pending = usePendingAction(key)
  const remove = () => runPendingAction(key, async () => {
    const confirmed = await dialog.confirm({
      title: `Remove ${environment.name}?`,
      description: "Its slots and limits are deleted. The next run of a session that works there runs in the default environment instead.",
      confirmLabel: "Remove",
      confirmVariant: "destructive",
    })
    if (!confirmed) return
    await withCommandFeedback(() => onDelete(environment.id))
    showAllEnvironments()
  })
  return (
    <EnvironmentBlock
      title="Remove environment"
      description={environment.isDefault
        ? "The default environment cannot be removed. Make another environment the default first."
        : "Sessions that work here go back to the default environment."}
      action={<Button variant="outline" size="sm" pending={pending} disabled={environment.isDefault} onClick={remove}>Remove</Button>}
    />
  )
}

export function RunEnvironmentPage({ environment, state }: { environment: RunEnvironmentPublic; state: RunEnvironmentsState }) {
  const { onUpdate, onDelete } = useAppSettingsCrudHandlers("runEnvironments", state)
  const { id, kind, slots, keptSlots } = environment
  const update = useCallback<UpdateEnvironment>((patch) => withCommandFeedback(() => onUpdate(id, patch)), [id, onUpdate])
  const quotas = useRunQuotas(state)
  const kept = keptSlotsBound(slots)
  const harnesses = RUN_HARNESSES.filter((harness) => environmentSupports(kind, harness))
  return (
    <div className="border-b border-border">
      <AvailabilityBlocks environment={environment} update={update} />
      <EnvironmentBlock
        title="Run slots"
        description="How many runs can work here at the same time, across all providers. Everything else waits in line. A run that needs your approval releases its slot, then goes first in line once you answer."
        action={(
          <NumberField
            label="Run slots"
            value={slots}
            range={RUN_SLOTS_BOUND}
            pendingKey={fieldKey(environment, "slots")}
            onCommit={(next) => update({ slots: next })}
            steps={{ less: "Remove a slot", more: "Add a slot" }}
            hint={`${RUN_SLOTS_BOUND.min} or more, no upper limit \u00b7 default ${RUN_SLOTS_DEFAULT}`}
            inputClassName="h-[38px] w-16 px-2.5 py-0 text-center max-md:h-11"
          />
        )}
      >
        <SlotMarks slots={slots} keptSlots={keptSlots} />
      </EnvironmentBlock>

      <EnvironmentBlock
        title="Slots kept for your sessions"
        description="Only a message you type can use these, so it starts even when loops, scheduled runs and subagents fill the rest. Provider limits below do not apply to them."
        action={(
          <NumberField
            label="Slots kept for your sessions"
            value={keptSlots}
            range={kept}
            pendingKey={fieldKey(environment, "keptSlots")}
            onCommit={(next) => update({ keptSlots: next })}
            steps={{ less: "Keep one slot fewer", more: "Keep one slot more" }}
            hint={slots === 1 ? "None can be kept with one slot" : `${kept.min} to ${kept.max} \u00b7 default ${KEPT_SLOTS_DEFAULT}`}
            inputClassName="h-[38px] w-16 px-2.5 py-0 text-center max-md:h-11"
          />
        )}
      />

      <EnvironmentBlock
        title="Providers"
        description="Which agents may run here, and how many shared slots each can hold. Keep a limit below the shared slots to leave room for the others."
      >
        <EnvironmentTable label="Providers" minWidth="min-w-[660px]" columns={PROVIDER_COLUMNS}>
          {harnesses.map((harness) => <ProviderRow key={harness} environment={environment} update={update} harness={harness} quotas={quotas} />)}
        </EnvironmentTable>
      </EnvironmentBlock>

      {kind === "local" ? (
        <>
          <EnvironmentBlock
            title="Warm processes"
            description="Provider processes kept in memory, working or idle, so the next message starts fast. Never fewer than the slots. Each one uses memory on this machine."
            action={(
              <NumberField
                label="Warm processes"
                value={effectiveWarmProcesses(environment)}
                range={{ ...WARM_PROCESSES_BOUND, min: slots }}
                pendingKey={fieldKey(environment, "warmProcesses")}
                onCommit={(next) => update({ warmProcesses: next })}
                hint={`${slots} or more \u00b7 default ${WARM_PROCESSES_DEFAULT}`}
                inputClassName="h-[42px] w-28 py-0 text-right"
              />
            )}
          />
          <EnvironmentVariables environment={environment} onUpdate={update} />
          <WorkingFolderBlock environment={environment} update={update} />
        </>
      ) : null}
      {id === LOCAL_ENVIRONMENT_ID ? null : <RemoveEnvironmentBlock environment={environment} onDelete={onDelete} />}
    </div>
  )
}
