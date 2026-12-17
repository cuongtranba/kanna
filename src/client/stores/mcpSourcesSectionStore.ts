import { create } from "zustand"
import { applyPreset, draftFromMcpSource, emptyMcpSourceDraft, type McpSourceDraft } from "#client/lib/mcpSourceDraft.ts"
import type { McpSourcePresetId } from "#shared/mcp-sources/presets.ts"
import type { McpSource } from "#shared/mcp-sources/types.ts"
import { LIST_EDITING, type SectionEditing } from "#client/lib/sectionEditing.ts"

interface McpSourcesSectionState {
  editing: SectionEditing
  draft: McpSourceDraft
  error: string | null
  confirmingDeleteId: string | null
  startCreate(): void
  startEdit(source: McpSource): void
  closeEditor(): void
  patchDraft(patch: Partial<McpSourceDraft>): void
  applyPreset(presetId: McpSourcePresetId): void
  setError(error: string | null): void
  askDelete(id: string): void
  cancelDelete(): void
}

export const useMcpSourcesSectionStore = create<McpSourcesSectionState>()((set) => ({
  editing: LIST_EDITING,
  draft: emptyMcpSourceDraft(),
  error: null,
  confirmingDeleteId: null,
  startCreate: () => set({ editing: { kind: "create" }, draft: emptyMcpSourceDraft(), error: null }),
  startEdit: (source) => set({ editing: { kind: "edit", id: source.id }, draft: draftFromMcpSource(source), error: null }),
  closeEditor: () => set({ editing: LIST_EDITING, error: null }),
  patchDraft: (patch) => set((state) => ({ draft: { ...state.draft, ...patch } })),
  applyPreset: (presetId) => set((state) => ({ draft: applyPreset(state.draft, presetId) })),
  setError: (error) => set({ error }),
  askDelete: (id) => set({ confirmingDeleteId: id }),
  cancelDelete: () => set({ confirmingDeleteId: null }),
}))
