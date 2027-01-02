import { ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react"
import type { MemoryRecord } from "#shared/memory/document.ts"
import { renderMarkdownToReact } from "#client/components/lexical/markdown/lexicalToReact.tsx"
import { MetaPill } from "#client/components/messages/shared.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import { formatAgoLabel } from "#client/lib/formatters.ts"
import { formatNoteSize, memoryTypeLabel } from "#client/lib/memoryNotes.ts"
import { useMemorySectionStore, type MemoryNoteViewMode } from "#client/stores/memorySectionStore.ts"
import { usePendingAction } from "#client/stores/pendingActionsStore.ts"

const VIEW_MODE_OPTIONS: SegmentedOption<MemoryNoteViewMode>[] = [
  { value: "formatted", label: "Formatted" },
  { value: "source", label: "Source" },
]

interface Props {
  note: MemoryRecord
  notes: readonly MemoryRecord[]
  position: number
  storeLabel: string
  now: number
  deleteKey: string
  onDelete: (note: MemoryRecord) => void
}

export function MemoryNoteView({ note, notes, position, storeLabel, now, deleteKey, onDelete }: Props) {
  const viewMode = useMemorySectionStore((state) => state.viewMode)
  const setViewMode = useMemorySectionStore((state) => state.setViewMode)
  const openNote = useMemorySectionStore((state) => state.openNote)
  const closeNote = useMemorySectionStore((state) => state.closeNote)
  const beginEdit = useMemorySectionStore((state) => state.beginEdit)
  const deletePending = usePendingAction(deleteKey)
  const previous = notes[position - 1]
  const next = notes[position + 1]

  return (
    <article className="flex flex-col gap-4" aria-busy={deletePending || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Button variant="ghost" size="sm" onClick={closeNote} aria-label="Back to notes" className="-ml-3 min-w-0 text-muted-foreground">
          <ChevronLeft className="mr-1 h-4 w-4 shrink-0" />
          <span className="min-w-0 truncate">Notes · {storeLabel}</span>
        </Button>
        <div className="flex shrink-0 items-center gap-2">
          <span className="whitespace-nowrap text-13 tabular-nums text-muted-foreground">{position + 1} of {notes.length}</span>
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={() => previous && openNote(previous.name)}
            disabled={previous === undefined}
            aria-label="Previous note"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={() => next && openNote(next.name)}
            disabled={next === undefined}
            aria-label="Next note"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b border-border pb-4">
        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 className="min-w-0 wrap-anywhere font-mono text-[1.3125rem] font-semibold leading-[1.45]">{note.name}</h2>
            <MetaPill className="shrink-0 whitespace-nowrap text-xs">{memoryTypeLabel(note.type)}</MetaPill>
          </div>
          <p className="min-w-0 break-words text-sm text-muted-foreground">{note.description}</p>
          <span className="text-xs tabular-nums text-row-meta">Updated {formatAgoLabel(note.updatedAt, now)} · {formatNoteSize(note.content)}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => beginEdit(note)} disabled={deletePending} aria-label={`Edit ${note.name}`}>
            <Pencil className="mr-1.5 h-4 w-4" />
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onDelete(note)}
            pending={deletePending}
            aria-label={`Delete ${note.name}`}
            className="text-destructive-text"
          >
            <Trash2 className="mr-1.5 h-4 w-4" />
            Delete
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-base font-medium">Content</h3>
        <SegmentedControl value={viewMode} onValueChange={setViewMode} options={VIEW_MODE_OPTIONS} size="sm" />
      </div>

      <div className="min-w-0 rounded-[14px] border border-card-border px-5 py-5 md:px-7 md:py-6">
        {viewMode === "formatted" ? (
          <div className="prose prose-sm max-w-[680px] break-words text-foreground dark:prose-invert">
            {renderMarkdownToReact(note.content)}
          </div>
        ) : (
          <pre className="whitespace-pre-wrap break-words font-mono text-13 leading-[1.6]">{note.content}</pre>
        )}
      </div>
    </article>
  )
}
