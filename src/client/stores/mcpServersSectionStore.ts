import { create } from "zustand"
import type { McpServerConfig } from "#shared/types.ts"
import { mcpServerToDraft, type McpServerDraft, type SecretLinesField } from "#client/lib/mcpServerDraft.ts"
import { sectionFormState, type SectionFormState } from "#client/lib/sectionEditing.ts"

export interface EditorFormState extends McpServerDraft {
  error: string | null
  oauthEnabled: boolean
  authFlowUrl: string | null
  callbackListening: boolean
  showCallbackPaste: boolean
  callbackInput: string
  oauthError: string | null
  authenticating: boolean
  completing: boolean
  revealed: Record<SecretLinesField, boolean>
}

function createEditorFormFromInitial(initial: McpServerConfig | null): EditorFormState {
  const draft = mcpServerToDraft(initial)
  return {
    ...draft,
    error: null,
    oauthEnabled:
      initial !== null && initial.transport !== "stdio"
        ? (initial.oauth?.enabled ?? false)
        : false,
    authFlowUrl: null,
    callbackListening: false,
    showCallbackPaste: false,
    callbackInput: "",
    oauthError: null,
    authenticating: false,
    completing: false,
    revealed: { envText: draft.envText.length === 0, headersText: draft.headersText.length === 0 },
  }
}

interface McpServersSectionState extends SectionFormState<EditorFormState, McpServerConfig | null> {
  revealSecretLines: (field: SecretLinesField, revealed: boolean) => void
}

export const useMcpServersSectionStore = create<McpServersSectionState>()((set) => ({
  ...sectionFormState(set, createEditorFormFromInitial, null),

  revealSecretLines: (field, revealed) =>
    set((state) => ({ editorForm: { ...state.editorForm, revealed: { ...state.editorForm.revealed, [field]: revealed } } })),
}))
