import { useEffect, useId, useMemo } from "react"
import { KEYBINDING_DEFINITIONS, KEYBINDING_GROUPS, defaultKeybindingsFor, keybindingActionsIn } from "#shared/app-settings-types.ts"
import { Input } from "#client/components/ui/input.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import {
  findBindingConflicts,
  formatKeybindingInput,
  getResolvedKeybindings,
  parseKeybindingInput,
} from "#client/lib/keybindings.ts"
import { handleTextInputKeyDown } from "#client/lib/settings-input.ts"
import { surfaceErrorIn } from "#client/lib/commandFeedback.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useKeybindingsSectionStore } from "#client/stores/keybindingsSectionStore.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useWorkspacePages } from "#client/app/useWorkspacePages.ts"
import { pageCommandGroups, type WorkspacePages } from "#client/app/workspaceCommands.ts"

interface KeybindingRowModel {
  id: string
  label: string
}

interface KeybindingGroupModel {
  label: string
  rows: readonly KeybindingRowModel[]
}

export function keybindingGroups(pages: WorkspacePages): readonly KeybindingGroupModel[] {
  return [
    ...KEYBINDING_GROUPS.map((group) => ({
      label: group.label,
      rows: keybindingActionsIn(group.id).map((action) => ({ id: action, label: KEYBINDING_DEFINITIONS[action].label })),
    })),
    ...pageCommandGroups(pages).map((group) => ({
      label: group.label,
      rows: group.commands.map((command) => ({ id: command.id, label: command.label })),
    })),
  ]
}

function draftedBindings(rows: readonly KeybindingRowModel[], drafts: Readonly<Record<string, string>>): Record<string, string[]> {
  return Object.fromEntries(rows.map((row) => [row.id, parseKeybindingInput(drafts[row.id] ?? "", row.id)]))
}

export function keybindingConflictLabels(rows: readonly KeybindingRowModel[], drafts: Readonly<Record<string, string>>): Map<string, string[]> {
  const labels = new Map(rows.map((row) => [row.id, row.label]))
  const typed = Object.fromEntries(rows.map((row) => [row.id, (drafts[row.id] ?? "").split(",").map((binding) => binding.trim()).filter(Boolean)]))
  return new Map([...findBindingConflicts(typed)].map(([id, others]) => [id, others.flatMap((other) => labels.get(other) ?? [])]))
}

function keybindingWriteKey(id: string): string {
  return pendingActionKey("settings.writeKeybindings", id)
}

interface KeybindingRowProps {
  row: KeybindingRowModel
  currentValue: string
  sharedWith: readonly string[]
  bordered: boolean
  onDraftChange: (id: string, value: string) => void
  onCommit: () => Promise<void>
  onRestoreDefault: (id: string) => Promise<void>
}

function KeybindingRow({ row, currentValue, sharedWith, bordered, onDraftChange, onCommit, onRestoreDefault }: KeybindingRowProps) {
  const writeKey = keybindingWriteKey(row.id)
  const pending = usePendingAction(writeKey)
  const defaultValue = formatKeybindingInput(defaultKeybindingsFor(row.id))
  const showRestore = currentValue !== defaultValue
  const commit = () => {
    runPendingAction(writeKey, onCommit)
  }

  return (
    <SettingsRow
      title={row.label}
      description={(
        <>
          <span>Comma-separated shortcuts. Leave empty for none.</span>
          {showRestore ? (
            <>
              <span> </span>
              <button
                type="button"
                disabled={pending}
                aria-busy={pending || undefined}
                onClick={() => {
                  runPendingAction(writeKey, () => onRestoreDefault(row.id))
                }}
                className="inline rounded text-foreground hover:text-foreground/80 disabled:opacity-60"
              >
                Restore: {defaultValue === "" ? "none" : defaultValue}
              </button>
            </>
          ) : null}
          {sharedWith.length > 0 ? (
            <span className="mt-1 block break-words text-warning-text">Also used by {sharedWith.join(", ")}.</span>
          ) : null}
        </>
      )}
      bordered={bordered}
    >
      <div className="flex w-full min-w-0 max-w-full items-center gap-2 md:w-[420px]">
        <Input
          type="text"
          value={currentValue}
          aria-label={row.label}
          aria-busy={pending || undefined}
          onChange={(event) => onDraftChange(row.id, event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => handleTextInputKeyDown(event, commit)}
          className="font-mono"
        />
        {pending ? <Spinner /> : null}
      </div>
    </SettingsRow>
  )
}

interface KeybindingGroupProps extends Omit<KeybindingRowProps, "row" | "currentValue" | "sharedWith" | "bordered"> {
  group: KeybindingGroupModel
  drafts: Readonly<Record<string, string>>
  conflicts: ReadonlyMap<string, readonly string[]>
}

const NO_CONFLICTS: readonly string[] = []

function KeybindingGroup({ group, drafts, conflicts, ...handlers }: KeybindingGroupProps) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="text-base font-medium text-foreground">{group.label}</h3>
      {group.rows.map((row, index) => (
        <KeybindingRow
          key={row.id}
          row={row}
          currentValue={drafts[row.id] ?? ""}
          sharedWith={conflicts.get(row.id) ?? NO_CONFLICTS}
          bordered={index !== 0}
          {...handlers}
        />
      ))}
    </section>
  )
}

export function KeybindingsSection({ state }: { state: KannaState }) {
  const keybindingDrafts = useKeybindingsSectionStore((s) => s.drafts)
  const setKeybindingDrafts = useKeybindingsSectionStore((s) => s.setDrafts)
  const syncSavedKeybindings = useKeybindingsSectionStore((s) => s.syncSaved)
  const setKeybindingDraft = useKeybindingsSectionStore((s) => s.setDraft)
  const keybindingsError = useKeybindingsSectionStore((s) => s.error)
  const setKeybindingsError = useKeybindingsSectionStore((s) => s.setError)
  const resolvedKeybindings = useMemo(() => getResolvedKeybindings(state.keybindings), [state.keybindings])
  const pages = useWorkspacePages()
  const groups = useMemo(() => keybindingGroups(pages), [pages])
  const rows = useMemo(() => groups.flatMap((group) => group.rows), [groups])
  const conflicts = useMemo(() => keybindingConflictLabels(rows, keybindingDrafts), [keybindingDrafts, rows])

  useEffect(() => {
    syncSavedKeybindings(Object.fromEntries(
      rows.map((row) => [
        row.id,
        formatKeybindingInput(resolvedKeybindings.bindings[row.id] ?? defaultKeybindingsFor(row.id)),
      ])
    ))
  }, [resolvedKeybindings, rows, syncSavedKeybindings])

  async function writeKeybindings(drafts: Readonly<Record<string, string>>) {
    await surfaceErrorIn(setKeybindingsError, async () => {
      await state.socket.command({
        type: "settings.writeKeybindings",
        bindings: { ...resolvedKeybindings.bindings, ...draftedBindings(rows, drafts) },
      })
    })
  }

  async function commitKeybindings() {
    await writeKeybindings(keybindingDrafts)
  }

  async function restoreDefaultKeybinding(id: string) {
    const nextDrafts = {
      ...keybindingDrafts,
      [id]: formatKeybindingInput(defaultKeybindingsFor(id)),
    }
    setKeybindingDrafts(nextDrafts)
    await writeKeybindings(nextDrafts)
  }

  return (
    <div className="flex flex-col gap-6 border-b border-border">
      {keybindingsError ? (
        <div role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive-text">
          {keybindingsError}
        </div>
      ) : null}
      {resolvedKeybindings.warning ? (
        <div className="rounded-lg border border-border bg-card/30 px-4 py-3 text-sm text-muted-foreground">
          {resolvedKeybindings.warning}
        </div>
      ) : null}
      {groups.map((group) => (
        <KeybindingGroup
          key={group.label}
          group={group}
          drafts={keybindingDrafts}
          conflicts={conflicts}
          onDraftChange={setKeybindingDraft}
          onCommit={commitKeybindings}
          onRestoreDefault={restoreDefaultKeybinding}
        />
      ))}
    </div>
  )
}
