import { create } from "zustand"
import type { MemoryDraft, MemoryRecord } from "#shared/memory/document.ts"
import { sectionFormState, type SectionFormState } from "#client/lib/sectionEditing.ts"
import { memoryStoreKey } from "#client/lib/memoryNotes.ts"

export interface MemorySettingsDrafts {
  dreamMinHours: string
  dreamMinSessions: string
  directory: string
}

interface MemoryNoteList {
  storeKey: string
  notes: readonly MemoryRecord[]
}

interface MemoryStoreMessage {
  storeKey: string
  text: string
}

export interface MemoryNotice extends MemoryStoreMessage {
  tone: "done" | "error"
}

export interface MemoryNoteFormState extends MemoryDraft {
  error: string | null
}

export type MemoryNoteViewMode = "formatted" | "source"

const EMPTY_NOTE: MemoryDraft = { name: "", description: "", type: "project", content: "" }

interface MemorySectionState extends SectionFormState<MemoryNoteFormState, MemoryDraft> {
  drafts: MemorySettingsDrafts
  settingsError: string | null
  directoryError: string | null
  projectId: string | null
  loaded: MemoryNoteList | null
  listError: MemoryStoreMessage | null
  notice: MemoryNotice | null
  viewing: string | null
  viewMode: MemoryNoteViewMode

  patchDrafts: (patch: Partial<MemorySettingsDrafts>) => void
  setSettingsError: (message: string | null) => void
  setDirectoryError: (message: string | null) => void
  selectStore: (projectId: string | null) => void
  notesLoaded: (projectId: string | null, notes: readonly MemoryRecord[]) => void
  notesFailed: (projectId: string | null, text: string) => void
  setNotice: (notice: MemoryNotice | null) => void
  beginCreate: () => void
  beginEdit: (note: MemoryRecord) => void
  closeEditor: () => void
  openNote: (name: string) => void
  closeNote: () => void
  setViewMode: (viewMode: MemoryNoteViewMode) => void
}

export const useMemorySectionStore = create<MemorySectionState>()((set, get) => ({
  ...sectionFormState(set, (note) => ({ ...note, error: null }), EMPTY_NOTE),
  drafts: { dreamMinHours: "", dreamMinSessions: "", directory: "" },
  settingsError: null,
  directoryError: null,
  projectId: null,
  loaded: null,
  listError: null,
  notice: null,
  viewing: null,
  viewMode: "formatted",

  patchDrafts: (patch) => set((state) => ({ drafts: { ...state.drafts, ...patch } })),
  setSettingsError: (settingsError) => set({ settingsError }),
  setDirectoryError: (directoryError) => set({ directoryError }),
  selectStore: (projectId) => set({ projectId, notice: null, editing: { kind: "list" }, viewing: null }),
  notesLoaded: (projectId, notes) => {
    if (projectId !== get().projectId) return
    const { viewing } = get()
    set({
      loaded: { storeKey: memoryStoreKey(projectId), notes },
      listError: null,
      viewing: notes.some((note) => note.name === viewing) ? viewing : null,
    })
  },
  notesFailed: (projectId, text) => {
    if (projectId !== get().projectId) return
    set({ loaded: null, listError: { storeKey: memoryStoreKey(projectId), text }, viewing: null })
  },
  setNotice: (notice) => set({ notice }),
  beginCreate: () =>
    set((state) => ({
      editing: { kind: "create" },
      editorForm: { ...EMPTY_NOTE, type: state.projectId === null ? "user" : "project", error: null },
    })),
  beginEdit: ({ name, description, type, content }) =>
    set({ editing: { kind: "edit", id: name }, editorForm: { name, description, type, content, error: null } }),
  closeEditor: () => set({ editing: { kind: "list" } }),
  openNote: (viewing) => set({ viewing }),
  closeNote: () => set({ viewing: null }),
  setViewMode: (viewMode) => set({ viewMode }),
}))
