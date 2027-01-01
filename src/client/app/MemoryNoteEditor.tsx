import {
  MEMORY_CONTENT_MAX_CHARS,
  MEMORY_DESCRIPTION_MAX_CHARS,
  MEMORY_NAME_MAX_CHARS,
  MEMORY_TYPES,
  type MemoryType,
} from "#shared/memory/vocabulary.ts"
import type { MemoryDraft } from "#shared/memory/document.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { Textarea } from "#client/components/ui/textarea.tsx"
import { checkMemoryDraft, memoryTypeLabel } from "#client/lib/memoryNotes.ts"
import { useMemorySectionStore } from "#client/stores/memorySectionStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { editorSubmitLabel, submitEditorForm } from "#client/app/settingsEditorForm.ts"

function isMemoryType(value: string): value is MemoryType {
  return MEMORY_TYPES.some((type) => type === value)
}

interface Props {
  storeKey: string
  isEdit: boolean
  takenNames: readonly string[]
  onSave: (note: MemoryDraft) => Promise<void>
}

export function MemoryNoteEditor({ storeKey, isEdit, takenNames, onSave }: Props) {
  const form = useMemorySectionStore((state) => state.editorForm)
  const patchEditorForm = useMemorySectionStore((state) => state.patchEditorForm)
  const closeEditor = useMemorySectionStore((state) => state.closeEditor)
  const saveKey = pendingActionKey("memory.save", storeKey)
  const submitting = usePendingAction(saveKey)

  const { name, description, type, content, error } = form
  const trimmedName = name.trim()
  const nameTaken = !isEdit && takenNames.includes(trimmedName)
  const canSave = trimmedName.length > 0 && description.trim().length > 0 && content.trim().length > 0 && !nameTaken

  async function submit() {
    const checked = checkMemoryDraft({ name: trimmedName, description, type, content })
    if (!checked.ok) {
      patchEditorForm({ error: checked.error })
      return
    }
    await submitEditorForm({ patch: patchEditorForm, save: () => onSave(checked.note), onDone: closeEditor })
  }

  function changeType(value: string) {
    if (isMemoryType(value)) patchEditorForm({ type: value })
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-base font-medium">{isEdit ? "Edit note" : "Add note"}</h2>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Name</span>
        <Input
          value={name}
          onChange={(event) => patchEditorForm({ name: event.target.value })}
          placeholder="testing-policy"
          maxLength={MEMORY_NAME_MAX_CHARS}
          disabled={isEdit}
          className="font-mono"
        />
        <span className="text-xs text-muted-foreground">
          {isEdit ? "A note keeps its name." : "Lower-case letters, digits and single dashes. It cannot be changed later."}
        </span>
        {nameTaken ? (
          <span className="text-xs text-destructive-text">A note with this name already exists. Open it to edit it.</span>
        ) : null}
      </label>

      <div className="flex flex-col gap-1">
        <span id="memory-note-type" className="text-sm font-medium">Type</span>
        <Select value={type} onValueChange={changeType}>
          <SelectTrigger aria-labelledby="memory-note-type" className="w-full md:w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MEMORY_TYPES.map((option) => (
              <SelectItem key={option} value={option}>{memoryTypeLabel(option)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Description</span>
        <Input
          value={description}
          onChange={(event) => patchEditorForm({ description: event.target.value })}
          placeholder="One line a future session reads before it opens the note"
          maxLength={MEMORY_DESCRIPTION_MAX_CHARS}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Content</span>
        <Textarea
          value={content}
          onChange={(event) => patchEditorForm({ content: event.target.value })}
          maxLength={MEMORY_CONTENT_MAX_CHARS}
          rows={12}
          className="font-mono"
        />
      </label>

      {error ? <span role="alert" className="break-words text-xs text-destructive-text">{error}</span> : null}

      <div className="flex items-center gap-2">
        <Button onClick={() => runPendingAction(saveKey, submit)} pending={submitting} disabled={!canSave}>
          {editorSubmitLabel({ submitting, isEdit, addLabel: "Add note" })}
        </Button>
        <Button variant="ghost" onClick={closeEditor} disabled={submitting}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
