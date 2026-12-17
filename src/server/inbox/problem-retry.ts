import {
  cleanHarnessProblemRetryNote,
  harnessProblemRetryTakesNote,
  renderHarnessProblemRetryMessage,
  type HarnessProblemRetryRoute,
  type ReportedHarnessProblem,
} from "#shared/harness-problem.ts"
import { reportedProblemOf } from "#shared/inbox/policy.ts"
import type { AgentCoordinator } from "#server/agent-coordinator.ts"
import type { EventStore } from "#server/event-store.ts"
import { addCounter, HARNESS_PROBLEM_RETRIES } from "#server/observability.ts"
import { createSerialQueue } from "#server/serial-lane.ts"
import type { InboxRegistry } from "#server/inbox/inbox-registry.ts"

export type ProblemRetryResult = { ok: true; route: HarnessProblemRetryRoute } | { ok: false; error: string }

interface ProblemRetryPorts {
  inbox: Pick<InboxRegistry, "getItem" | "markRead">
  store: Pick<EventStore, "getChat" | "recordHarnessProblemRetry">
  agent: Pick<AgentCoordinator, "enqueueMessage" | "maybeStartNextQueuedMessage" | "fireCronJob" | "isLoopArmed" | "resumeLoop">
}

export type ProblemRetry = (itemId: string, note?: string) => Promise<ProblemRetryResult>

export function createProblemRetry({ inbox, store, agent }: ProblemRetryPorts): ProblemRetry {
  const lane = createSerialQueue()

  async function sendToChat(problem: ReportedHarnessProblem, note: string | undefined): Promise<void> {
    await agent.enqueueMessage(problem.chatId, renderHarnessProblemRetryMessage(problem, note), [])
    await agent.maybeStartNextQueuedMessage(problem.chatId)
  }

  async function retryLoop(problem: ReportedHarnessProblem): Promise<HarnessProblemRetryRoute> {
    if (agent.isLoopArmed(problem.chatId) !== null) return "loop_running"
    const resumed = await agent.resumeLoop(problem.chatId)
    if (resumed.resumed) return "loop_resumed"
    if (resumed.reason === "already_armed") return "loop_running"
    await sendToChat(problem, undefined)
    return "chat"
  }

  async function retryCron(problem: ReportedHarnessProblem, note: string | undefined): Promise<HarnessProblemRetryRoute> {
    const { cronRun } = problem
    if (cronRun !== undefined && (await agent.fireCronJob(cronRun.originChatId, cronRun.jobId, note)) === "fired") return "cron"
    await sendToChat(problem, note)
    return cronRun === undefined ? "chat" : "cron_chat_fallback"
  }

  async function route(problem: ReportedHarnessProblem, note: string | undefined): Promise<HarnessProblemRetryRoute> {
    if (problem.origin === "loop") return retryLoop(problem)
    if (problem.origin === "cron") return retryCron(problem, note)
    await sendToChat(problem, note)
    return "chat"
  }

  async function retry(itemId: string, rawNote: string | undefined): Promise<ProblemRetryResult> {
    const item = inbox.getItem(itemId)
    const problem = item === null ? null : reportedProblemOf(item)
    if (item === null || problem === null) return { ok: false, error: "Unknown problem report" }
    if (item.retried !== undefined) return { ok: false, error: "This problem was already retried" }
    if (!store.getChat(problem.chatId)) return { ok: false, error: "The chat no longer exists" }
    const note = harnessProblemRetryTakesNote(problem.origin) ? cleanHarnessProblemRetryNote(rawNote) : undefined
    const taken = await route(problem, note)
    await store.recordHarnessProblemRetry(problem.chatId, { reportedAt: problem.reportedAt, route: taken, ...(note === undefined ? {} : { note }) })
    await inbox.markRead([itemId])
    addCounter(HARNESS_PROBLEM_RETRIES, 1, { origin: problem.origin, route: taken })
    return { ok: true, route: taken }
  }

  return (itemId, note) => lane.run(() => retry(itemId, note))
}
