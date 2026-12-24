import { createFieldStore } from "#client/lib/createFieldStore.ts"
import type { HydratedTranscriptMessage } from "#shared/types.ts"

const EMPTY_CHILDREN: HydratedTranscriptMessage[] = []

interface SubagentTaskMessageFields {
  expanded: boolean
  loading: boolean
  loaded: boolean
  children: HydratedTranscriptMessage[]
  error: string | null
}

export const SubagentTaskMessageStore = createFieldStore<void, SubagentTaskMessageFields>(
  "SubagentTaskMessage",
  () => ({ expanded: false, loading: false, loaded: false, children: EMPTY_CHILDREN, error: null }),
)
