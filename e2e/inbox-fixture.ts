import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

const HOUR = 3_600_000
const HANDLER_CHAT = "fixture-handler-chat"

export const INBOX_THREADS = {
  build: { id: "thread-build-42", sender: "ci-bot", preview: "Build 42 failed on main", summary: "Build 42 fails on main; decide whether to revert the merge" },
  deploy: { id: "thread-deploy-7", sender: "deploy-bot", preview: "Deploy 7 finished", summary: "Deploy 7 finished without errors" },
  quota: { id: "thread-quota", sender: "billing-bot", preview: "Quota at 90 percent", summary: "The storage quota needs a decision this week" },
  reply: { id: "thread-reply-fail", sender: "support-desk", preview: "Customer asked for an invoice copy", summary: "A customer is waiting for an invoice copy" },
} as const

export async function seedInbox(home: string, now = Date.now()): Promise<void> {
  const dataDir = join(home, ".kanna", "data")
  await mkdir(dataDir, { recursive: true })
  const header = (thread: { id: string; sender: string }) => ({ id: thread.id, sourceKind: "webhook", sourceId: "hook-fixture", sourceName: "Fixture hook", threadKey: thread.id, sender: thread.sender })
  const message = (thread: { id: string; sender: string; preview: string }, ts: number) => ({ v: 1, ts, kind: "inbox_thread_message_added", thread: header(thread), message: { id: `${thread.id}-m1`, deliveryId: `${thread.id}-d1`, ts, payload: { text: thread.preview }, preview: thread.preview, text: thread.preview } })
  const report = (thread: { id: string; summary: string }, verdict: "needs_you" | "fyi", ts: number) => ({ v: 1, ts, kind: "inbox_thread_reported", threadId: thread.id, report: { verdict, summary: thread.summary, at: ts, chatId: HANDLER_CHAT } })
  const { build, deploy, quota, reply } = INBOX_THREADS
  const events = [
    message(build, now - 4 * HOUR), report(build, "needs_you", now - 4 * HOUR + 1),
    { v: 1, ts: now - 4 * HOUR + 2, kind: "inbox_thread_chat_bound", threadId: build.id, chatId: HANDLER_CHAT },
    message(deploy, now - 3 * HOUR), report(deploy, "fyi", now - 3 * HOUR + 1),
    message(quota, now - 2 * HOUR), report(quota, "needs_you", now - 2 * HOUR + 1),
    { v: 1, ts: now - 2 * HOUR + 2, kind: "inbox_thread_snoozed", threadId: quota.id, until: now + 48 * HOUR },
    message(reply, now - HOUR), report(reply, "needs_you", now - HOUR + 1),
    { v: 1, ts: now - HOUR + 1, kind: "inbox_thread_chat_bound", threadId: reply.id, chatId: HANDLER_CHAT },
    { v: 1, ts: now - HOUR + 2, kind: "inbox_thread_outbound_queued", threadId: reply.id, outbound: { id: "outbound-invoice-1", ts: now - HOUR + 2, text: "Sending the invoice copy now.", by: "you" } },
    { v: 1, ts: now - HOUR + 3, kind: "inbox_thread_outbound_settled", threadId: reply.id, outboundId: "outbound-invoice-1", status: "failed", error: "Fixture hook has no reply route", at: now - HOUR + 3 },
  ]
  await writeFile(join(dataDir, "inbox.jsonl"), events.map((event) => JSON.stringify(event)).join("\n") + "\n")
}
