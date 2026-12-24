import { test, expect, describe, beforeEach } from "vite-plus/test"
import { useSubagentsSectionStore } from "#client/stores/subagentsSectionStore.ts"
import { DEFAULT_CLAUDE_MODEL_OPTIONS, type SubagentInput } from "#shared/types.ts"

function draft(over: Partial<SubagentInput> = {}): SubagentInput {
  return {
    name: "reviewer",
    provider: "claude",
    model: "claude-opus-4-8",
    modelOptions: { ...DEFAULT_CLAUDE_MODEL_OPTIONS },
    systemPrompt: "review it",
    contextScope: "previous-assistant-reply",
    triggerMode: "auto",
    ...over,
  }
}

beforeEach(() => {
  useSubagentsSectionStore.getState().setEditing({ kind: "list" })
  useSubagentsSectionStore.getState().resetEditorForm(draft())
})

describe("subagentsSectionStore", () => {
  test("resetEditorForm seeds the draft and clears error/confirm", () => {
    useSubagentsSectionStore
      .getState()
      .patchEditorForm({ confirmDelete: true, error: { field: "name", message: "taken" } })

    useSubagentsSectionStore.getState().resetEditorForm(draft({ name: "planner" }))

    const form = useSubagentsSectionStore.getState().editorForm
    expect(form.draft.name).toBe("planner")
    expect(form.error).toBeNull()
    expect(form.confirmDelete).toBe(false)
  })

  test("patchEditorForm merges top-level fields and leaves the draft alone", () => {
    useSubagentsSectionStore.getState().patchEditorForm({ confirmDelete: true })

    const form = useSubagentsSectionStore.getState().editorForm
    expect(form.confirmDelete).toBe(true)
    expect(form.draft.name).toBe("reviewer")
    expect(form.error).toBeNull()
  })

  test("patchFormDraft reaches the nested draft that patchEditorForm cannot", () => {
    useSubagentsSectionStore.getState().patchEditorForm({ error: { field: "name", message: "taken" } })
    useSubagentsSectionStore.getState().patchFormDraft({ name: "renamed" })

    const form = useSubagentsSectionStore.getState().editorForm
    expect(form.draft.name).toBe("renamed")
    expect(form.draft.systemPrompt).toBe("review it")
    expect(form.error).toEqual({ field: "name", message: "taken" })
  })
})
