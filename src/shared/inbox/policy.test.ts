import { expect, test } from "vite-plus/test"
import type { JsonValue } from "#shared/json.ts"
import { isAttention, inboxTab, raisesNotification, threadSentByAgent } from "#shared/inbox/policy.ts"
import type { InboxActivityItem, InboxThread, InboxThreadState } from "#shared/inbox/types.ts"

function thread(state: InboxThreadState): InboxThread {
  return {
    id: "t",
    sourceKind: "webhook",
    sourceId: "h",
    sourceName: "CI",
    threadKey: "k",
    sender: "s",
    messages: [],
    outbound: [],
    drafts: [],
    state,
    unread: true,
    lastMessageAt: 1,
    replyCount: 0,
    muted: false,
  }
}

function item(attention: boolean): InboxActivityItem {
  return {
    id: "i",
    ts: 1,
    subject: "kanna.turn.failed",
    source: { kind: "store", log: "turns" },
    title: "t",
    preview: "p",
    payload: {},
    attention,
    unread: true,
  }
}

function attention(subject: string, payload: JsonValue): boolean {
  return isAttention({ subject, payload })
}

test("failed turns and failed subagents ask for attention", () => {
  expect(attention("kanna.turn.failed", {})).toBe(true)
  expect(attention("kanna.subagent.failed", {})).toBe(true)
  expect(attention("kanna.turn.finished", {})).toBe(false)
})

test("only tool requests the policy left to the user ask for attention", () => {
  expect(attention("kanna.toolRequest.put", { request: { id: "r1", policyVerdict: "ask" } })).toBe(true)
  expect(attention("kanna.toolRequest.put", { request: { id: "r2", policyVerdict: "auto-allow" } })).toBe(false)
  expect(attention("kanna.toolRequest.put", { request: { id: "r3", policyVerdict: "auto-deny" } })).toBe(false)
})

test("cron and loop outcomes ask for attention only when they failed", () => {
  expect(attention("kanna.cron.runOutcome", { ok: false })).toBe(true)
  expect(attention("kanna.cron.runOutcome", { ok: true })).toBe(false)
  expect(attention("kanna.loop.runOutcome", { ok: false })).toBe(true)
  expect(attention("kanna.loop.runOutcome", { ok: true })).toBe(false)
})

test("the Inbox tab lists open threads and attention items only", () => {
  expect(inboxTab(thread("new"))).toBe(true)
  expect(inboxTab(thread("needs_you"))).toBe(true)
  expect(inboxTab(thread("fyi"))).toBe(true)
  expect(inboxTab(thread("handled"))).toBe(false)
  expect(inboxTab(thread("replied"))).toBe(false)
  expect(inboxTab(thread("archived"))).toBe(false)
  expect(inboxTab(item(true))).toBe(true)
  expect(inboxTab(item(false))).toBe(false)
})

test("only a needs_you thread raises a notification", () => {
  expect(raisesNotification(thread("needs_you"))).toBe(true)
  expect(raisesNotification(thread("fyi"))).toBe(false)
})

test("a thread counts as sent by the agent when any outbound message was sent by it", () => {
  const base = thread("replied")
  const outbound = { id: "o", ts: 1, text: "hi", status: "sent" as const }
  expect(threadSentByAgent(base)).toBe(false)
  expect(threadSentByAgent({ outbound: [{ ...outbound, by: "you" }, { ...outbound, id: "o2", by: "approved" }] })).toBe(false)
  expect(threadSentByAgent({ outbound: [{ ...outbound, by: "you" }, { ...outbound, id: "o3", by: "agent" }] })).toBe(true)
})

test("a muted thread stays out of the Inbox tab whatever its state", () => {
  expect(inboxTab({ ...thread("new"), muted: true })).toBe(false)
  expect(inboxTab({ ...thread("needs_you"), muted: true })).toBe(false)
})
