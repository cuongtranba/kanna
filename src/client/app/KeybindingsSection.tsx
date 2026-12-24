import { useEffect, useMemo } from "react"
import { DEFAULT_KEYBINDINGS, KEYBINDING_ACTIONS } from "#shared/app-settings-types.ts"
import type { KeybindingAction } from "#shared/app-settings-types.ts"
import { Input } from "#client/components/ui/input.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import {
  KEYBINDING_ACTION_LABELS,
  formatKeybindingInput,
  getResolvedKeybindings,
  parseKeybindingInput,
} from "#client/lib/keybindings.ts"
import { handleTextInputKeyDown } from "#client/lib/settings-input.ts"
import { surfaceErrorIn } from "#client/lib/commandFeedback.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useKeybindingsSectionStore } from "#client/stores/keybindingsSectionStore.ts"
import type { KannaState } from "#client/app/useKannaState.ts"

function buildKeybindingPayload(source: Record<string, string>): Record<KeybindingAction, string[]> {
  const drafted: Partial<Record<KeybindingAction, string[]>> = {}
  for (const action of KEYBINDING_ACTIONS) {
    drafted[action] = parseKeybindingInput(source[action] ?? "", action)
  }
  return { ...DEFAULT_KEYBINDINGS, ...drafted }
}

function keybindingWriteKey(action: KeybindingAction): string {
  return pendingActionKey("settings.writeKeybindings", action)
}

interface KeybindingRowProps {
  action: KeybindingAction
  currentValue: string
  bordered: boolean
  onDraftChange: (action: KeybindingAction, value: string) => void
  onCommit: () => Promise<void>
  onRestoreDefault: (action: KeybindingAction) => Promise<void>
}

function KeybindingRow({ action, currentValue, bordered, onDraftChange, onCommit, onRestoreDefault }: KeybindingRowProps) {
  const writeKey = keybindingWriteKey(action)
  const pending = usePendingAction(writeKey)
  const defaultValue = formatKeybindingInput(DEFAULT_KEYBINDINGS[action])
  const showRestore = currentValue !== defaultValue
  const commit = () => {
    runPendingAction(writeKey, onCommit)
  }

  return (
    <SettingsRow
      title={KEYBINDING_ACTION_LABELS[action]}
      description={(
        <>
          <span>Comma-separated shortcuts.</span>
          {showRestore ? (
            <>
              <span> </span>
              <button
                type="button"
                disabled={pending}
                aria-busy={pending || undefined}
                onClick={() => {
                  runPendingAction(writeKey, () => onRestoreDefault(action))
                }}
                className="inline rounded text-foreground hover:text-foreground/80 disabled:opacity-60"
              >
                Restore: {defaultValue}
              </button>
            </>
          ) : null}
        </>
      )}
      bordered={bordered}
    >
      <div className="flex w-full min-w-0 max-w-full items-center gap-2 md:w-[420px]">
        <Input
          type="text"
          value={currentValue}
          aria-label={KEYBINDING_ACTION_LABELS[action]}
          aria-busy={pending || undefined}
          onChange={(event) => onDraftChange(action, event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => handleTextInputKeyDown(event, commit)}
          className="font-mono"
        />
        {pending ? <Spinner /> : null}
      </div>
    </SettingsRow>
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

  useEffect(() => {
    syncSavedKeybindings(Object.fromEntries(
      KEYBINDING_ACTIONS.map((action) => [
        action,
        formatKeybindingInput(resolvedKeybindings.bindings[action]),
      ])
    ))
  }, [resolvedKeybindings, syncSavedKeybindings])

  async function writeKeybindings(drafts: Record<string, string>) {
    await surfaceErrorIn(setKeybindingsError, async () => {
      await state.socket.command({
        type: "settings.writeKeybindings",
        bindings: buildKeybindingPayload(drafts),
      })
    })
  }

  async function commitKeybindings() {
    await writeKeybindings(keybindingDrafts)
  }

  async function restoreDefaultKeybinding(action: KeybindingAction) {
    const nextDrafts = {
      ...keybindingDrafts,
      [action]: formatKeybindingInput(DEFAULT_KEYBINDINGS[action]),
    }
    setKeybindingDrafts(nextDrafts)
    await writeKeybindings(nextDrafts)
  }

  return (
    <div className="border-b border-border">
      {keybindingsError ? (
        <div role="alert" className="mb-4 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive-text">
          {keybindingsError}
        </div>
      ) : null}
      {resolvedKeybindings.warning ? (
        <div className="mb-4 rounded-lg border border-border bg-card/30 px-4 py-3 text-sm text-muted-foreground">
          {resolvedKeybindings.warning}
        </div>
      ) : null}
      {KEYBINDING_ACTIONS.map((action, index) => (
        <KeybindingRow
          key={action}
          action={action}
          currentValue={keybindingDrafts[action] ?? ""}
          bordered={index !== 0}
          onDraftChange={setKeybindingDraft}
          onCommit={commitKeybindings}
          onRestoreDefault={restoreDefaultKeybinding}
        />
      ))}
    </div>
  )
}
