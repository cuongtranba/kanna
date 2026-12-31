import type { AgentProvider, NormalizedToolCall, PendingToolResolution } from "#shared/types.ts"
import type { JsonObject, JsonValue } from "#shared/json.ts"
import { STORE_VERSION } from "#shared/core-types.ts"
import type { EventStore } from "#server/event-store.ts"
import type { StartTurnDeps } from "#server/claude-turn-starter-types.ts"
import type { HarnessToolRequest } from "#server/harness-types.ts"
import { toJsonObject } from "#server/json-boundary.ts"

export function discardedToolResult(
  tool: NormalizedToolCall & { toolKind: "ask_user_question" | "exit_plan_mode" }
): JsonObject {
  if (tool.toolKind === "ask_user_question") {
    return {
      discarded: true,
      answers: {},
    }
  }

  return {
    discarded: true,
  }
}

export interface ParkedTool {
  toolUseId: string
  provider: AgentProvider
  tool: NormalizedToolCall & { toolKind: "ask_user_question" | "exit_plan_mode" }
  parkedAt: number
  resolve: (result: JsonValue) => void
}

export interface PendingToolObserver {
  onParked(chatId: string, parked: ParkedTool): void
  onSettled(chatId: string, parked: ParkedTool, resolution: PendingToolResolution): void
}

export class PendingToolSlots {
  private readonly slots = new Map<string, ParkedTool>()

  constructor(private readonly observer?: PendingToolObserver) {}

  park(chatId: string, parked: ParkedTool): ParkedTool {
    this.discardWith(chatId, "superseded")
    this.slots.set(chatId, parked)
    this.observer?.onParked(chatId, parked)
    return parked
  }

  get(chatId: string): ParkedTool | null {
    return this.slots.get(chatId) ?? null
  }

  has(chatId: string): boolean {
    return this.slots.has(chatId)
  }

  chatIds(): IterableIterator<string> {
    return this.slots.keys()
  }

  take(chatId: string, toolUseId: string, resolution: PendingToolResolution = "user"): ParkedTool | null {
    const parked = this.slots.get(chatId)
    if (!parked || parked.toolUseId !== toolUseId) return null
    this.slots.delete(chatId)
    this.observer?.onSettled(chatId, parked, resolution)
    return parked
  }

  takeAny(chatId: string): ParkedTool | null {
    const parked = this.slots.get(chatId)
    if (!parked) return null
    this.slots.delete(chatId)
    this.observer?.onSettled(chatId, parked, "interrupted")
    return parked
  }

  discard(chatId: string): { parked: ParkedTool; result: JsonObject } | null {
    return this.discardWith(chatId, "interrupted")
  }

  private discardWith(
    chatId: string,
    resolution: PendingToolResolution,
  ): { parked: ParkedTool; result: JsonObject } | null {
    const parked = this.slots.get(chatId)
    if (!parked) return null
    this.slots.delete(chatId)
    this.observer?.onSettled(chatId, parked, resolution)
    const result = discardedToolResult(parked.tool)
    parked.resolve(result)
    return { parked, result }
  }
}

export type AskUser = (request: HarnessToolRequest, answeredElsewhere?: AbortSignal) => Promise<JsonValue>

export function askInChat(
  deps: Pick<StartTurnDeps, "activeTurns" | "pendingTools" | "runs" | "emitStateChange">,
  chatId: string,
  provider: AgentProvider,
): AskUser {
  return async ({ tool }, answeredElsewhere) => {
    const active = deps.activeTurns.get(chatId)
    if (active) {
      active.status = "waiting_for_user"
      active.waitStartedAt = Date.now()
    }
    deps.emitStateChange(chatId)
    answeredElsewhere?.addEventListener("abort", () => {
      const parked = deps.pendingTools.take(chatId, tool.toolId, "superseded")
      if (!parked) return
      const waiting = deps.activeTurns.get(chatId)
      if (waiting) {
        waiting.status = "running"
        waiting.waitStartedAt = null
      }
      parked.resolve(discardedToolResult(parked.tool))
      deps.emitStateChange(chatId)
    }, { once: true })
    return deps.runs.whileBlocked(chatId, "needs_answer", () => new Promise<JsonValue>((resolve) => {
      deps.pendingTools.park(chatId, { toolUseId: tool.toolId, provider, tool, parkedAt: Date.now(), resolve })
    }))
  }
}

export function chatToolEventObserver(
  getStore: () => Pick<EventStore, "appendChatToolEvent">,
): PendingToolObserver {
  return {
    onParked: (chatId, parked) => {
      getStore().appendChatToolEvent({
        v: STORE_VERSION,
        type: "chat_tool_pending",
        timestamp: Date.now(),
        chatId,
        toolUseId: parked.toolUseId,
        toolKind: parked.tool.toolKind,
        input: toJsonObject(parked.tool.input),
      })
    },
    onSettled: (chatId, parked, resolution) => {
      getStore().appendChatToolEvent({
        v: STORE_VERSION,
        type: "chat_tool_resolved",
        timestamp: Date.now(),
        chatId,
        toolUseId: parked.toolUseId,
        resolution,
      })
    },
  }
}
