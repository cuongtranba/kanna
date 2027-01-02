import { useCallback, useEffect } from "react"
import type { NumericBound } from "#shared/numeric.ts"
import {
  MEMORY_DREAM_MIN_HOURS_BOUND,
  MEMORY_DREAM_MIN_SESSIONS_BOUND,
  MEMORY_SETTINGS_DEFAULTS,
  isMemoryDirectory,
  type MemorySettings,
} from "#shared/settings/memory.ts"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { surfaceErrorIn } from "#client/lib/commandFeedback.ts"
import { resolveNumberCommit } from "#client/lib/numberDraft.ts"
import { handleTextInputKeyDown } from "#client/lib/settings-input.ts"
import { selectMemorySettings, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useMemorySectionStore } from "#client/stores/memorySectionStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { PendingSegmentedControl } from "#client/app/PendingSegmentedControl.tsx"
import { SettingsNumberRow } from "#client/app/SettingsNumberRow.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"

type MemoryRowsState = Pick<KannaState, "handleWriteAppSettings">

const MEMORY_WRITE_SCOPE = "settings.memory"

const DIRECTORY_ERROR = "Use an absolute path, or leave it empty to use Kanna's data folder."

const SWITCH_OPTIONS = [
  { value: "off" as const, label: "Off" },
  { value: "on" as const, label: "On" },
]

type SwitchField = "enabled" | "extractionEnabled" | "dreamEnabled"
type NumberField = "dreamMinHours" | "dreamMinSessions"

function useMemoryWrite(state: MemoryRowsState) {
  const setSettingsError = useMemorySectionStore((s) => s.setSettingsError)
  const { handleWriteAppSettings } = state
  return useCallback(
    (patch: Partial<MemorySettings>) => surfaceErrorIn(setSettingsError, () => handleWriteAppSettings({ memory: patch })),
    [handleWriteAppSettings, setSettingsError],
  )
}

function MemorySwitchRow({ state, field, title, description, bordered }: {
  state: MemoryRowsState
  field: SwitchField
  title: string
  description: string
  bordered?: boolean
}) {
  const write = useMemoryWrite(state)
  const isOn = useAppSettingsStore((s) => selectMemorySettings(s)[field])
  return (
    <SettingsRow title={title} description={description} bordered={bordered}>
      <PendingSegmentedControl
        pendingKey={pendingActionKey(MEMORY_WRITE_SCOPE, field)}
        value={isOn ? "on" : "off"}
        onValueChange={(next) => write({ [field]: next === "on" })}
        options={SWITCH_OPTIONS}
        size="sm"
      />
    </SettingsRow>
  )
}

function MemoryNumberRow({ state, field, bound, title, description, unit }: {
  state: MemoryRowsState
  field: NumberField
  bound: NumericBound
  title: string
  description: string
  unit: string
}) {
  const write = useMemoryWrite(state)
  const current = useAppSettingsStore((s) => selectMemorySettings(s)[field])
  const draft = useMemorySectionStore((s) => s.drafts[field])
  const patchDrafts = useMemorySectionStore((s) => s.patchDrafts)
  const setSettingsError = useMemorySectionStore((s) => s.setSettingsError)
  const pendingKey = pendingActionKey(MEMORY_WRITE_SCOPE, field)
  const pending = usePendingAction(pendingKey)

  useEffect(() => {
    patchDrafts({ [field]: String(current) })
  }, [field, current, patchDrafts])

  function commit() {
    const result = resolveNumberCommit(draft, current, bound)
    if (result.kind === "write") {
      runPendingAction(pendingKey, () => write({ [field]: result.value }))
      return
    }
    patchDrafts({ [field]: String(current) })
    if (result.kind === "invalid") {
      setSettingsError(`${title} must be a whole number between ${bound.min} and ${bound.max}.`)
    }
  }

  return (
    <SettingsNumberRow
      title={title}
      description={description}
      min={bound.min}
      max={bound.max}
      step={1}
      value={draft}
      onValueChange={(value) => patchDrafts({ [field]: value })}
      onCommit={commit}
      unit={unit}
      pending={pending}
      hint={`${bound.min}–${bound.max} ${unit} · default ${MEMORY_SETTINGS_DEFAULTS[field]}`}
    />
  )
}

const DIRECTORY_KEY = pendingActionKey(MEMORY_WRITE_SCOPE, "directory")

function MemoryDirectoryRow({ state }: { state: MemoryRowsState }) {
  const write = useMemoryWrite(state)
  const directory = useAppSettingsStore((s) => selectMemorySettings(s).directory)
  const draft = useMemorySectionStore((s) => s.drafts.directory)
  const error = useMemorySectionStore((s) => s.directoryError)
  const patchDrafts = useMemorySectionStore((s) => s.patchDrafts)
  const setDirectoryError = useMemorySectionStore((s) => s.setDirectoryError)
  const saving = usePendingAction(DIRECTORY_KEY)

  useEffect(() => {
    patchDrafts({ directory })
  }, [directory, patchDrafts])

  function commit() {
    const next = draft.trim()
    if (!isMemoryDirectory(next)) {
      setDirectoryError(DIRECTORY_ERROR)
      return
    }
    setDirectoryError(null)
    patchDrafts({ directory: next })
    if (next === directory) return
    runPendingAction(DIRECTORY_KEY, () => write({ directory: next }))
  }

  return (
    <SettingsRow
      title="Notes folder"
      description="Where the notes are kept on this machine. Leave it empty to use Kanna's data folder."
      alignStart={error !== null}
    >
      <div className="flex w-full min-w-0 flex-col gap-2 md:w-72">
        <Input
          value={draft}
          onChange={(event) => patchDrafts({ directory: event.target.value })}
          onBlur={commit}
          onKeyDown={(event) => handleTextInputKeyDown(event, commit)}
          readOnly={saving}
          aria-busy={saving || undefined}
          aria-invalid={error !== null || undefined}
          aria-label="Notes folder"
          placeholder="Kanna's data folder"
          className="w-full font-mono"
        />
        {error ? <div role="alert" className="break-words text-xs text-destructive-text">{error}</div> : null}
      </div>
    </SettingsRow>
  )
}

export function MemorySettingsRows({ state }: { state: MemoryRowsState }) {
  const enabled = useAppSettingsStore((s) => selectMemorySettings(s).enabled)
  const settingsError = useMemorySectionStore((s) => s.settingsError)
  return (
    <>
      {settingsError ? (
        <div role="alert" className="mb-4 break-words rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive-text">
          {settingsError}
        </div>
      ) : null}
      <div className="border-b border-border">
        <MemorySwitchRow
          state={state}
          field="enabled"
          title="Memory"
          description="Kanna keeps notes about you and your projects and gives them to every session. The notes belong to Kanna, so every provider shares them: Claude, Codex, Antigravity and custom endpoints. While this is on, Claude Code's own auto memory is turned off for Kanna sessions."
          bordered={false}
        />
        {enabled ? (
          <>
            <MemorySwitchRow
              state={state}
              field="extractionEnabled"
              title="Save notes in the background"
              description="After each message you send, a background model call saves what is worth remembering."
            />
            <MemorySwitchRow
              state={state}
              field="dreamEnabled"
              title="Consolidate notes (dream)"
              description="From time to time, a background model call merges duplicate notes and drops stale ones."
            />
            <MemoryNumberRow
              state={state}
              field="dreamMinHours"
              bound={MEMORY_DREAM_MIN_HOURS_BOUND}
              title="Hours between consolidations"
              description="The shortest time a store waits before it is consolidated again."
              unit="hours"
            />
            <MemoryNumberRow
              state={state}
              field="dreamMinSessions"
              bound={MEMORY_DREAM_MIN_SESSIONS_BOUND}
              title="Sessions between consolidations"
              description="How many sessions must have finished a message of yours since the last consolidation before the next one runs."
              unit="sessions"
            />
          </>
        ) : null}
        <MemoryDirectoryRow state={state} />
      </div>
    </>
  )
}
