import { useCallback, useEffect } from "react"
import { ChevronRight, Plus } from "lucide-react"
import { errorMessage } from "#shared/errors.ts"
import type { MemoryDraft, MemoryRecord } from "#shared/memory/document.ts"
import { MetaPill } from "#client/components/messages/shared.tsx"
import { SettingsEmptyState, SettingsList, SettingsRowActions } from "#client/components/settings/SettingsList.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { useNow } from "#client/hooks/useNow.ts"
import { formatAgoLabel } from "#client/lib/formatters.ts"
import { formatDreamOutcome, formatNoteSize, memoryStoreKey, memoryStoreParams, memoryTypeLabel } from "#client/lib/memoryNotes.ts"
import type { CommandPort } from "#client/ports/commandPort.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { selectMemorySettings, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useMemorySectionStore } from "#client/stores/memorySectionStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { MemoryNoteEditor } from "#client/app/MemoryNoteEditor.tsx"
import { MemoryNoteView } from "#client/app/MemoryNoteView.tsx"

const GLOBAL_STORE_VALUE = "__global__"
const AGE_REFRESH_MS = 60_000
const NO_NOTES: readonly MemoryRecord[] = []

export interface MemoryProjectChoice {
  projectId: string
  label: string
}

async function loadMemoryNotes(socket: CommandPort, projectId: string | null): Promise<void> {
  const { notesLoaded, notesFailed } = useMemorySectionStore.getState()
  try {
    const { notes } = await socket.command({ type: "memory.list", ...memoryStoreParams(projectId) })
    notesLoaded(projectId, notes)
  } catch (error) {
    notesFailed(projectId, errorMessage(error))
  }
}

function NoteRow({ note, now, deleteKey, onDelete }: {
  note: MemoryRecord
  now: number
  deleteKey: string
  onDelete: (note: MemoryRecord) => void
}) {
  const beginEdit = useMemorySectionStore((state) => state.beginEdit)
  const openNote = useMemorySectionStore((state) => state.openNote)
  const deletePending = usePendingAction(deleteKey)
  return (
    <li className="flex items-start gap-3 px-4 py-3" aria-busy={deletePending || undefined}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate font-mono text-sm">{note.name}</span>
          <MetaPill className="shrink-0 whitespace-nowrap text-xs">{memoryTypeLabel(note.type)}</MetaPill>
        </div>
        <span className="truncate text-xs text-muted-foreground">{note.description}</span>
        <span className="line-clamp-2 break-words text-xs text-row-meta">{note.content}</span>
        <span className="text-xs tabular-nums text-row-meta">Updated {formatAgoLabel(note.updatedAt, now)} · {formatNoteSize(note.content)}</span>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => openNote(note.name)} aria-label={`Open ${note.name}`}>
          Open
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
        <SettingsRowActions
          label={note.name}
          onEdit={() => beginEdit(note)}
          onDelete={() => onDelete(note)}
          deletePending={deletePending}
        />
      </div>
    </li>
  )
}

interface Props {
  socket: CommandPort
  projects: readonly MemoryProjectChoice[]
  dom?: DomPort
}

export function MemoryNotesSection({ socket, projects, dom = domAdapter }: Props) {
  const projectId = useMemorySectionStore((state) => state.projectId)
  const loaded = useMemorySectionStore((state) => state.loaded)
  const listError = useMemorySectionStore((state) => state.listError)
  const notice = useMemorySectionStore((state) => state.notice)
  const editing = useMemorySectionStore((state) => state.editing)
  const viewing = useMemorySectionStore((state) => state.viewing)
  const selectStore = useMemorySectionStore((state) => state.selectStore)
  const setNotice = useMemorySectionStore((state) => state.setNotice)
  const beginCreate = useMemorySectionStore((state) => state.beginCreate)
  const directory = useAppSettingsStore((state) => selectMemorySettings(state).directory)
  const now = useNow(AGE_REFRESH_MS)

  const storeKey = memoryStoreKey(projectId)
  const listKey = pendingActionKey("memory.list", storeKey)
  const dreamKey = pendingActionKey("memory.dream", storeKey)
  const dreaming = usePendingAction(dreamKey)
  const notes = loaded?.storeKey === storeKey ? loaded.notes : null
  const loadFailure = listError?.storeKey === storeKey ? listError.text : null
  const storeNotice = notice?.storeKey === storeKey ? notice : null

  const reload = useCallback(() => {
    runPendingAction(listKey, () => loadMemoryNotes(socket, projectId))
  }, [listKey, projectId, socket])

  useEffect(() => {
    reload()
  }, [reload, directory])

  const handleSave = useCallback(async (note: MemoryDraft) => {
    await socket.command({ type: "memory.save", ...memoryStoreParams(projectId), note })
    setNotice(null)
    await loadMemoryNotes(socket, projectId)
  }, [projectId, setNotice, socket])

  const handleDelete = useCallback((note: MemoryRecord) => {
    if (!dom.confirmDialog(`Delete note "${note.name}"?`)) return
    runPendingAction(pendingActionKey("memory.forget", storeKey, note.name), async () => {
      try {
        await socket.command({ type: "memory.forget", ...memoryStoreParams(projectId), name: note.name })
        setNotice(null)
      } catch (error) {
        setNotice({ storeKey, tone: "error", text: errorMessage(error) })
      }
      await loadMemoryNotes(socket, projectId)
    })
  }, [dom, projectId, setNotice, socket, storeKey])

  const handleDream = useCallback(() => {
    runPendingAction(dreamKey, async () => {
      setNotice(null)
      try {
        const outcome = await socket.command({ type: "memory.dream", ...memoryStoreParams(projectId) })
        setNotice({ storeKey, tone: "done", text: formatDreamOutcome(outcome) })
      } catch (error) {
        setNotice({ storeKey, tone: "error", text: errorMessage(error) })
      }
      await loadMemoryNotes(socket, projectId)
    })
  }, [dreamKey, projectId, setNotice, socket, storeKey])

  const handleStoreChange = useCallback((value: string) => {
    selectStore(value === GLOBAL_STORE_VALUE ? null : value)
  }, [selectStore])

  if (editing.kind !== "list") {
    return (
      <div className="pt-6">
        <MemoryNoteEditor
          storeKey={storeKey}
          isEdit={editing.kind === "edit"}
          takenNames={(notes ?? NO_NOTES).map((note) => note.name)}
          onSave={handleSave}
        />
      </div>
    )
  }

  const viewedAt = (notes ?? NO_NOTES).findIndex((note) => note.name === viewing)
  const viewed = notes?.[viewedAt]
  if (notes !== null && viewed !== undefined) {
    return (
      <div className="pt-6">
        <MemoryNoteView
          note={viewed}
          notes={notes}
          position={viewedAt}
          storeLabel={projects.find((project) => project.projectId === projectId)?.label ?? "Global"}
          now={now}
          deleteKey={pendingActionKey("memory.forget", storeKey, viewed.name)}
          onDelete={handleDelete}
        />
        {storeNotice?.tone === "error" ? (
          <div role="alert" className="break-words pt-4 text-sm text-destructive-text">{storeNotice.text}</div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-base font-medium">
          Notes
          {notes !== null && notes.length > 0 ? (
            <span className="ml-2 font-normal tabular-nums text-row-meta">{notes.length}</span>
          ) : null}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={projectId ?? GLOBAL_STORE_VALUE} onValueChange={handleStoreChange}>
            <SelectTrigger aria-label="Notes of" className="w-56 max-w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={GLOBAL_STORE_VALUE}>Global</SelectItem>
              {projects.length > 0 ? (
                <SelectGroup>
                  <SelectLabel>Projects</SelectLabel>
                  {projects.map((project) => (
                    <SelectItem key={project.projectId} value={project.projectId}>{project.label}</SelectItem>
                  ))}
                </SelectGroup>
              ) : null}
            </SelectContent>
          </Select>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleDream}
            pending={dreaming}
            disabled={notes === null || notes.length === 0}
          >
            {dreaming ? "Consolidating…" : "Consolidate now"}
          </Button>
          <Button size="sm" onClick={beginCreate} disabled={dreaming}>
            <Plus className="mr-1 h-4 w-4" />
            Add note
          </Button>
        </div>
      </div>

      {storeNotice ? (
        <div
          role={storeNotice.tone === "error" ? "alert" : "status"}
          className={storeNotice.tone === "error" ? "break-words text-sm text-destructive-text" : "break-words text-sm text-muted-foreground"}
        >
          {storeNotice.text}
        </div>
      ) : null}

      {notes === null && loadFailure === null ? (
        <div role="status" className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
          <Spinner className="shrink-0" />
          <span className="min-w-0 truncate">Loading notes…</span>
        </div>
      ) : null}

      {loadFailure !== null ? (
        <SettingsEmptyState message={loadFailure}>
          <Button variant="secondary" size="sm" onClick={reload}>Try again</Button>
        </SettingsEmptyState>
      ) : null}

      {notes !== null && notes.length === 0 ? (
        <SettingsEmptyState message="No notes here yet. Add one, or let Kanna save them as you chat." />
      ) : null}

      {notes !== null && notes.length > 0 ? (
        <SettingsList>
          {notes.map((note) => (
            <NoteRow
              key={note.name}
              note={note}
              now={now}
              deleteKey={pendingActionKey("memory.forget", storeKey, note.name)}
              onDelete={handleDelete}
            />
          ))}
        </SettingsList>
      ) : null}
    </div>
  )
}
