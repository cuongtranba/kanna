import type { InboundHandler } from "#shared/inbound/handler.ts"
import { renderInstructPrompt, renderReplyPrompt } from "#shared/inbound/reply-prompt.ts"
import { inboxInstructScheduleId, inboxReplyScheduleId } from "#shared/inbound/handler-turn.ts"
import type { InboxThread } from "#shared/inbox/types.ts"
import type { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import { queueHandlerTurn, type InboundDeliveryAgent, type InboundDeliveryStore } from "#server/inbound/deliver-inbound.ts"

export type InboxReplyStore = Pick<InboundDeliveryStore, "getChat">
export type InboxReplyAgent = Pick<InboundDeliveryAgent, "enqueueMessage" | "maybeStartNextQueuedMessage">
export type InboundHandlerResolver = (thread: InboxThread) => InboundHandler | null

export type InboxReplyResult = { ok: true; chatId: string } | { ok: false; error: string }

interface ThreadTarget {
  thread: InboxThread
  chatId: string
  handler: InboundHandler | null
}

function resolveTarget(
  store: InboxReplyStore,
  inbox: InboxRegistry,
  resolveHandler: InboundHandlerResolver,
  threadId: string,
): ThreadTarget | string {
  const thread = inbox.getThread(threadId)
  if (!thread) return `Unknown inbox thread ${threadId}`
  if (!thread.chatId) return "This thread has no handler chat"
  if (!store.getChat(thread.chatId)) return "The handler chat no longer exists"
  return { thread, chatId: thread.chatId, handler: resolveHandler(thread) }
}

function latestPayload(thread: InboxThread) {
  return thread.messages.at(-1)?.payload ?? null
}

export async function replyToInboxThread(
  store: InboxReplyStore,
  agent: InboxReplyAgent,
  inbox: InboxRegistry,
  resolveHandler: InboundHandlerResolver,
  threadId: string,
  text: string,
): Promise<InboxReplyResult> {
  const target = resolveTarget(store, inbox, resolveHandler, threadId)
  if (typeof target === "string") return { ok: false, error: target }
  const scheduleId = inboxReplyScheduleId(threadId, target.thread.replyCount + 1)
  const prompt = renderReplyPrompt({
    sourceName: target.thread.sourceName,
    replyHint: target.handler?.replyHint ?? "",
    latestMessage: latestPayload(target.thread),
    text,
  })
  await queueHandlerTurn(agent, target.chatId, target.handler, prompt, scheduleId)
  await inbox.markReplied(threadId, target.chatId, scheduleId)
  return { ok: true, chatId: target.chatId }
}

export async function instructInboxThread(
  store: InboxReplyStore,
  agent: InboxReplyAgent,
  inbox: InboxRegistry,
  resolveHandler: InboundHandlerResolver,
  threadId: string,
  text: string,
  draft?: string,
  now: () => number = Date.now,
): Promise<InboxReplyResult> {
  const target = resolveTarget(store, inbox, resolveHandler, threadId)
  if (typeof target === "string") return { ok: false, error: target }
  if (target.thread.state === "archived") return { ok: false, error: "This thread is archived" }
  const scheduleId = inboxInstructScheduleId(threadId, now())
  const prompt = renderInstructPrompt({
    sourceName: target.thread.sourceName,
    threadId,
    latestMessage: latestPayload(target.thread),
    text,
    ...(draft === undefined ? {} : { draft }),
  })
  await inbox.markPending(threadId, scheduleId, text)
  await queueHandlerTurn(agent, target.chatId, target.handler, prompt, scheduleId)
  return { ok: true, chatId: target.chatId }
}
