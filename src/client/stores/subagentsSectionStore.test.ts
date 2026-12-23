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
  useSubagentsSectionStore.getState().resetForm(draft())
})

describe("subagentsSectionStore", () => {
  test("resetForm seeds the draft and clears error/confirm", () => {
    useSubagentsSectionStore
      .getState()
      .patchForm({ confirmDelete: true, error: { field: "name", message: "taken" } })

    useSubagentsSectionStore.getState().resetForm(draft({ name: "planner" }))

    const form = useSubagentsSectionStore.getState().form
    expect(form.draft.name).toBe("planner")
    expect(form.error).toBeNull()
    expect(form.confirmDelete).toBe(false)
  })

  test("patchForm merges top-level fields and leaves the draft alone", () => {
    useSubagentsSectionStore.getState().patchForm({ confirmDelete: true })

    const form = useSubagentsSectionStore.getState().form
    expect(form.confirmDelete).toBe(true)
    expect(form.draft.name).toBe("reviewer")
    expect(form.error).toBeNull()
  })

  test("patchFormDraft reaches the nested draft that patchForm cannot", () => {
    useSubagentsSectionStore.getState().patchForm({ error: { field: "name", message: "taken" } })
    useSubagentsSectionStore.getState().patchFormDraft({ name: "renamed" })

    const form = useSubagentsSectionStore.getState().form
    expect(form.draft.name).toBe("renamed")
    expect(form.draft.systemPrompt).toBe("review it")
    expect(form.error).toEqual({ field: "name", message: "taken" })
  })

  test("a provider switch rewrites model + options in one draft patch", () => {
    useSubagentsSectionStore.getState().patchFormDraft({
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "low", fastMode: false },
    })

    const { draft: next } = useSubagentsSectionStore.getState().form
    expect(next.provider).toBe("codex")
    expect(next.model).toBe("gpt-5.3-codex")
    expect(next.name).toBe("reviewer")
  })
})
