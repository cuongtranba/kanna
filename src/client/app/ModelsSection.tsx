import { useCallback, useMemo } from "react"
import { Plus } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#client/components/ui/select.tsx"
import {
  SettingsEmptyState,
  SettingsList,
  SettingsRowActions,
} from "#client/components/settings/SettingsList.tsx"
import { useAppSettingsStore, selectCustomModels } from "#client/stores/appSettingsStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import {
  CLAUDE_CONTEXT_WINDOW_OPTIONS,
  CLAUDE_REASONING_OPTIONS,
  CUSTOM_MODEL_PROVIDERS,
  effectiveContextWindowOptions,
  getProviderCatalog,
  isCustomModelProvider,
  type CustomModelEntry,
  type CustomModelInput,
  type CustomModelPatch,
  type ProviderContextWindowOption,
} from "#shared/types.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import {
  useAppSettingsCrudHandlers,
  type AppSettingsCrudHandlers,
} from "#client/app/appSettingsCrud.ts"
import { editorSubmitLabel, submitEditorForm } from "#client/app/settingsEditorForm.ts"
import {
  useModelsSectionStore,
  type ModelsEditingState,
} from "#client/stores/modelsSectionStore.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

export type ModelsSectionHandlers = AppSettingsCrudHandlers<CustomModelInput, CustomModelPatch>

interface ModelsSectionProps {
  models: readonly CustomModelEntry[]
  handlers: ModelsSectionHandlers
  dom?: DomPort
}

export function ModelsSection({ models, handlers, dom = domAdapter }: ModelsSectionProps) {
  const editing = useModelsSectionStore((state) => state.editing)
  const setEditing = useModelsSectionStore((state) => state.setEditing)
  const resetEditorForm = useModelsSectionStore((state) => state.resetEditorForm)

  function navigate(next: ModelsEditingState) {
    if (next.kind === "create") {
      resetEditorForm({
        id: "",
        label: "",
        modelProvider: next.provider,
        supportedEfforts: [],
        offersOneMillionContext: false,
      })
    } else if (next.kind === "edit") {
      const initial = models.find((m) => m.id === next.id) ?? null
      if (initial) {
        resetEditorForm({
          id: initial.id,
          label: initial.label,
          modelProvider: initial.provider,
          supportedEfforts: initial.supportedEfforts ?? [],
          offersOneMillionContext: effectiveContextWindowOptions(
            initial.provider,
            initial.id,
            initial.contextWindowOptions,
          ).some((option) => option.id === "1m"),
        })
      }
    }
    setEditing(next)
  }

  if (editing.kind !== "list") {
    const initial =
      editing.kind === "edit" ? (models.find((m) => m.id === editing.id) ?? null) : null
    return (
      <ModelEditor
        initial={initial}
        existing={models.map((m) => ({ id: m.id, provider: m.provider }))}
        handlers={handlers}
        onDone={() => setEditing({ kind: "list" })}
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {CUSTOM_MODEL_PROVIDERS.map((provider) => {
        const rows = models.filter((m) => m.provider === provider)
        return (
          <div key={provider} className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-4">
              <h2 className="min-w-0 truncate text-base font-medium">{getProviderCatalog(provider).label} models</h2>
              <Button size="sm" onClick={() => navigate({ kind: "create", provider })}>
                <Plus className="mr-1 h-4 w-4" />
                Add model
              </Button>
            </div>
            {rows.length === 0 ? (
              <SettingsEmptyState message={`No ${getProviderCatalog(provider).label} models configured.`} />
            ) : (
              <SettingsList>
                {rows.map((model) => (
                  <ModelRow
                    key={model.id}
                    model={model}
                    onEdit={() => navigate({ kind: "edit", id: model.id })}
                    onDelete={handlers.onDelete}
                    dom={dom}
                  />
                ))}
              </SettingsList>
            )}
          </div>
        )
      })}
    </div>
  )
}

function ModelRow({
  model,
  onEdit,
  onDelete,
  dom,
}: {
  model: CustomModelEntry
  onEdit: () => void
  onDelete: (id: string) => Promise<void>
  dom: DomPort
}) {
  const deleteKey = pendingActionKey("models.delete", model.provider, model.id)
  const deletePending = usePendingAction(deleteKey)
  const handleDelete = useCallback(() => {
    if (!dom.confirmDialog(`Delete model "${model.label}"?`)) return
    runPendingAction(deleteKey, () => onDelete(model.id))
  }, [deleteKey, dom, model.id, model.label, onDelete])

  return (
    <li className="flex items-center gap-3 px-4 py-3 max-roomy:flex-wrap max-roomy:gap-y-1" aria-busy={deletePending || undefined}>
      <div className="flex min-w-0 flex-1 flex-col max-roomy:basis-full">
        <span className="truncate font-medium max-roomy:whitespace-normal max-roomy:[overflow-wrap:anywhere]">{model.label}</span>
        <span data-model-id className="truncate font-mono text-xs text-muted-foreground max-roomy:whitespace-normal max-roomy:[overflow-wrap:anywhere]">{model.id}</span>
      </div>
      <div className="flex shrink-0 items-center gap-2 max-roomy:ml-auto">
        {(model.supportedEfforts?.length ?? 0) > 0 && (
          <span className="rounded bg-muted px-1.5 py-0.5 text-xs">effort</span>
        )}
        {model.supportedEfforts?.includes("max") && (
          <span className="rounded bg-muted px-1.5 py-0.5 text-xs">max</span>
        )}
        <SettingsRowActions label={model.label} onEdit={onEdit} onDelete={handleDelete} deletePending={deletePending} />
      </div>
    </li>
  )
}


function ModelEditor({
  initial,
  existing,
  handlers,
  onDone,
}: {
  initial: CustomModelEntry | null
  existing: ReadonlyArray<{ id: string; provider: string }>
  handlers: ModelsSectionHandlers
  onDone: () => void
}) {
  const editorForm = useModelsSectionStore((state) => state.editorForm)
  const patchEditorForm = useModelsSectionStore((state) => state.patchEditorForm)
  const toggleSupportedEffort = useModelsSectionStore((state) => state.toggleSupportedEffort)
  const toggleOneMillionContext = useModelsSectionStore((state) => state.toggleOneMillionContext)
  const handleProviderChange = useCallback((value: string) => {
    if (isCustomModelProvider(value)) patchEditorForm({ modelProvider: value })
  }, [patchEditorForm])

  const { id, label, modelProvider, supportedEfforts, offersOneMillionContext, error } = editorForm
  const saveKey = pendingActionKey("models.save", initial?.id ?? "new")
  const submitting = usePendingAction(saveKey)

  const contextWindowOptions: readonly ProviderContextWindowOption[] = offersOneMillionContext
    ? CLAUDE_CONTEXT_WINDOW_OPTIONS
    : CLAUDE_CONTEXT_WINDOW_OPTIONS.filter((option) => option.id === "200k")

  const isEdit = initial !== null

  const duplicate = useMemo(
    () =>
      !isEdit
      && existing.some((m) => m.id === id.trim() && m.provider === modelProvider),
    [existing, id, isEdit, modelProvider],
  )

  const canSave = id.trim().length > 0 && label.trim().length > 0 && !duplicate && !submitting

  const onSubmit = () =>
    submitEditorForm({
      patch: patchEditorForm,
      save: async () => {
        if (isEdit && initial) {
          await handlers.onUpdate(initial.id, {
            label: label.trim(),
            supportedEfforts: supportedEfforts.length > 0 ? supportedEfforts : null,
            ...(modelProvider === "claude" ? { contextWindowOptions } : {}),
          })
        } else {
          await handlers.onCreate({
            id: id.trim(),
            label: label.trim(),
            provider: modelProvider,
            ...(supportedEfforts.length > 0 ? { supportedEfforts } : {}),
            ...(modelProvider === "claude" ? { contextWindowOptions } : {}),
          })
        }
      },
      onDone,
    })

  const submitLabel = editorSubmitLabel({ submitting, isEdit, addLabel: "Add model" })

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-base font-medium">{isEdit ? "Edit model" : "Add model"}</h2>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Provider</span>
        <Select
          value={modelProvider}
          onValueChange={handleProviderChange}
          disabled={isEdit}
        >
          <SelectTrigger className="min-w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CUSTOM_MODEL_PROVIDERS.map((provider) => (
              <SelectItem key={provider} value={provider}>{getProviderCatalog(provider).label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Model ID</span>
        <Input
          value={id}
          onChange={(e) => patchEditorForm({ id: e.target.value })}
          placeholder="claude-opus-4-9"
          disabled={isEdit}
          className="font-mono"
        />
        {duplicate && (
          <span className="text-xs text-red-600">A model with this id already exists.</span>
        )}
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Label</span>
        <Input
          value={label}
          onChange={(e) => patchEditorForm({ label: e.target.value })}
          placeholder="Opus 4.9"
        />
      </label>

      {modelProvider === "claude" && (
        <>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Supported effort levels</span>
            {CLAUDE_REASONING_OPTIONS.map((effort) => (
              <label key={effort.id} className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={supportedEfforts.includes(effort.id)}
                  onChange={() => toggleSupportedEffort(effort.id)}
                />
                <span>{effort.label}</span>
              </label>
            ))}
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">Context window</span>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={offersOneMillionContext}
                onChange={toggleOneMillionContext}
              />
              <span>Offer the 1M context window</span>
            </label>
            <span className="text-xs text-muted-foreground">
              Off means every turn on this model runs on the 200k window.
            </span>
          </div>
        </>
      )}

      {error && <span className="text-xs text-red-600">{error}</span>}

      <div className="flex items-center gap-2">
        <Button
          onClick={() => {
            runPendingAction(saveKey, onSubmit)
          }}
          pending={submitting}
          disabled={!canSave}
        >
          {submitLabel}
        </Button>
        <Button variant="ghost" onClick={onDone} disabled={submitting}>
          Cancel
        </Button>
      </div>
    </div>
  )
}


export function ModelsSettingsBranch(props: {
  state: Pick<KannaState, "handleWriteAppSettings">
}) {
  const models = useAppSettingsStore(selectCustomModels)
  const handlers = useAppSettingsCrudHandlers("customModels", props.state)
  return <ModelsSection models={models} handlers={handlers} />
}
