import { create } from "zustand"
import { fieldState, type FieldState } from "#client/lib/createFieldStore.ts"

interface RemoteMcpSectionFields {
  publicUrlDraft: string | null
  error: string | null
}

export const useRemoteMcpSectionStore = create<FieldState<RemoteMcpSectionFields>>()(
  fieldState<RemoteMcpSectionFields>({ publicUrlDraft: null, error: null }),
)
