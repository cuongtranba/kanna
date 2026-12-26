import type { ContextWindowUsageSnapshot } from "#shared/types.ts"
import type { JsonValue } from "#shared/json.ts"
import type { TurnPlanStep } from "#server/codex-app-server-protocol.ts"
import type { CodexApprovalAsk } from "#server/codex-boundary.ts"
import type { HarnessEvent, HarnessToolRequest } from "#server/harness-types.ts"
import type { AsyncQueue } from "#server/async-queue.ts"
import type { CodexLiveBlocks } from "#server/codex-live-block.ts"

export interface PendingTurn {
  turnId: string | null
  model: string
  planMode: boolean
  queue: AsyncQueue<HarnessEvent>
  startedToolIds: Set<string>
  handledDynamicToolIds: Set<string>
  latestPlanExplanation: string | null
  latestPlanSteps: TurnPlanStep[]
  latestPlanText: string | null
  planTextByItemId: Map<string, string>
  liveBlocks: CodexLiveBlocks
  todoSequence: number
  pendingWebSearchResultToolId: string | null
  lastUsageSnapshot?: ContextWindowUsageSnapshot
  onToolRequest: (request: HarnessToolRequest) => Promise<JsonValue>
  onApprovalRequest?: CodexApprovalAsk
}
