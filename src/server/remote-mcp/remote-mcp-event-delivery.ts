import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { toError } from "#shared/errors.ts"
import { isJsonObject, safeJsonParse, type JsonObject } from "#shared/json.ts"
import { log } from "#shared/log.ts"
import type { BusEnvelope } from "#shared/service-bus/envelope.ts"
import {
  CALLBACK_VERIFICATION_REUSE_MS,
  CHAT_EVENT,
  CHAT_STATUS_BY_SUBJECT,
  OPERATION_EVENT,
  PREVIOUS_SECRET_GRACE_MS,
  subscriptionIdOf,
} from "#server/remote-mcp/remote-mcp-event-protocol.ts"
import type { EventSubscriptionStorage, SubscriptionRecord } from "#server/remote-mcp/remote-mcp-event-subscription-record.ts"
import { isTerminalOperation, parseOperationId, type OperationStatus, type OperationView } from "#server/remote-mcp/remote-mcp-operations.ts"
import { postSigned, randomMessageId, type CallbackFailureReason } from "#server/remote-mcp/remote-mcp-webhook-post.ts"
import type { WebhookEgress } from "#server/remote-mcp/webhook-egress.adapter.ts"

export const DEFAULT_WEBHOOK_RETRY_DELAYS_MS: readonly number[] = [0, 5_000, 30_000, 120_000, 600_000]

export const MAX_EVENT_BODY_BYTES = 256 * 1024

const SNAPSHOT_DEFER_MS = 250
const EVENT_ID_HEX_CHARS = 32

export interface EventSubscribeRequest {
  principal: string
  name: string
  arguments: JsonObject
  url: string
  secret: string
  ttlMs: number
}

export type EventSubscribeOutcome =
  | { ok: true; id: string; refreshBefore: number }
  | { ok: false; reason: CallbackFailureReason | "challenge_failed" }

export interface EventSubscriptionKey {
  principal: string
  name: string
  arguments: JsonObject
  url: string
}

export interface EventDelivery {
  start(): Promise<void>
  stop(): Promise<void>
  subscribe(request: EventSubscribeRequest): Promise<EventSubscribeOutcome>
  unsubscribe(key: EventSubscriptionKey): Promise<void>
  handleEnvelope(envelope: BusEnvelope): void
  recheckChat(chatId: string): void
}

export interface EventDeliveryPorts {
  egress: WebhookEgress
  storage: EventSubscriptionStorage
  enabled: () => boolean
  readOperation: (operationId: string) => OperationView | null
  retryDelaysMs?: readonly number[]
  now?: () => number
}

interface Live {
  record: SubscriptionRecord
  scheduled: OperationStatus | undefined
  tail: Promise<void>
}

interface Job {
  occurrenceKey: string
  occurredAt: number
  data: JsonObject
  deliver: boolean
  status?: OperationStatus
  startDelayMs: number
}

type DeliveryOutcome = "delivered" | "failed" | "aborted"

function needsAttention(status: OperationStatus): boolean {
  return status === "input_required" || isTerminalOperation(status)
}

function operationIdOf(record: SubscriptionRecord): string | null {
  const id = record.arguments.operationId
  return record.name === OPERATION_EVENT && typeof id === "string" ? id : null
}

function matchesChat(record: SubscriptionRecord, envelope: BusEnvelope): boolean {
  const { chatId, projectId } = record.arguments
  return (chatId === undefined || chatId === envelope.chatId) && (projectId === undefined || projectId === envelope.projectId)
}

function sameDigest(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function createEventDelivery(deps: EventDeliveryPorts): EventDelivery {
  const now = deps.now ?? Date.now
  const delays = deps.retryDelaysMs ?? DEFAULT_WEBHOOK_RETRY_DELAYS_MS
  const live = new Map<string, Live>()
  const verifiedAt = new Map<string, number>()
  const stopper = new AbortController()
  let persisting: Promise<void> = Promise.resolve()
  let markReady: () => void = () => {}
  const ready = new Promise<void>((resolve) => {
    markReady = resolve
  })

  function persist() {
    const snapshot = [...live.values()].map((entry) => ({ ...entry.record }))
    persisting = persisting
      .then(() => deps.storage.save(snapshot))
      .catch((error) => log.warn("[remote-mcp] event subscriptions not saved", toError(error).message))
  }

  function pause(ms: number): Promise<boolean> {
    if (stopper.signal.aborted) return Promise.resolve(false)
    if (ms <= 0) return Promise.resolve(true)
    return new Promise((resolve) => {
      const onAbort = () => {
        clearTimeout(timer)
        resolve(false)
      }
      const timer = setTimeout(() => {
        stopper.signal.removeEventListener("abort", onAbort)
        resolve(true)
      }, ms)
      stopper.signal.addEventListener("abort", onAbort, { once: true })
    })
  }

  function secretsOf(record: SubscriptionRecord): string[] {
    const previous = record.previousSecret !== undefined && (record.previousSecretUntil ?? 0) > now() ? [record.previousSecret] : []
    return [record.secret, ...previous]
  }

  function isDeliverable(entry: Live): boolean {
    return deps.enabled() && live.get(entry.record.id) === entry && entry.record.verifiedAt > 0 && now() < entry.record.refreshBefore
  }

  async function verifyCallback(id: string, url: string, secret: string): Promise<EventSubscribeOutcome | null> {
    const challenge = randomBytes(24).toString("base64url")
    const result = await postSigned(deps.egress, {
      url,
      id: randomMessageId("msg_verification_"),
      body: JSON.stringify({ type: "verification", challenge }),
      secrets: [secret],
      subscriptionId: id,
      now,
      signal: stopper.signal,
    })
    if (!result.ok) return { ok: false, reason: result.failure.reason }
    const echoed = safeJsonParse(result.body)
    const echo = echoed !== null && isJsonObject(echoed) ? echoed.challenge : undefined
    return typeof echo === "string" && sameDigest(echo, challenge) ? null : { ok: false, reason: "challenge_failed" }
  }

  async function deliver(entry: Live, job: Job): Promise<DeliveryOutcome> {
    const { id, name, url } = entry.record
    const eventId = `evt_${createHash("sha256").update(`${id}|${job.occurrenceKey}`).digest("hex").slice(0, EVENT_ID_HEX_CHARS)}`
    const body = JSON.stringify({ eventId, name, timestamp: new Date(job.occurredAt).toISOString(), data: job.data, cursor: null })
    if (Buffer.byteLength(body) > MAX_EVENT_BODY_BYTES) return "failed"
    for (const delay of delays) {
      if (!(await pause(delay)) || !isDeliverable(entry)) return "aborted"
      const result = await postSigned(deps.egress, {
        url,
        id: eventId,
        body,
        secrets: secretsOf(entry.record),
        subscriptionId: id,
        now,
        signal: stopper.signal,
      })
      if (result.ok) return "delivered"
      if (!result.failure.retryable) return "failed"
    }
    return "failed"
  }

  function remove(id: string) {
    if (live.delete(id)) persist()
  }

  async function run(entry: Live, job: Job): Promise<void> {
    if (!(await pause(job.startDelayMs)) || live.get(entry.record.id) !== entry) return
    const outcome = job.deliver ? await deliver(entry, job) : "delivered"
    if (outcome === "aborted") {
      entry.scheduled = entry.record.lastStatus
      return
    }
    if (outcome === "failed") log.warn("[remote-mcp] gave up delivering an event", entry.record.id)
    if (job.status !== undefined) {
      entry.record.lastStatus = job.status
      persist()
    }
  }

  function enqueue(entry: Live, job: Job) {
    entry.tail = entry.tail.then(() => run(entry, job)).catch((error) => log.warn("[remote-mcp] event delivery failed", toError(error).message))
  }

  function checkOperation(entry: Live, startDelayMs = 0) {
    const operationId = operationIdOf(entry.record)
    const parsed = operationId === null ? null : parseOperationId(operationId)
    if (operationId === null || parsed === null) return
    const view = deps.readOperation(operationId)
    const dequeued = view === null && entry.scheduled === "queued"
    if (view === null && !dequeued) return
    const status: OperationStatus = view?.status ?? "cancelled"
    if (status === entry.scheduled) return
    const reason = view === null ? "dequeued" : view.reason
    const updatedAt = view?.updatedAt ?? now()
    entry.scheduled = status
    enqueue(entry, {
      occurrenceKey: `${operationId}|${status}|${updatedAt}`,
      occurredAt: updatedAt,
      data: {
        operationId,
        chatId: parsed.chatId,
        status,
        ...(reason === undefined ? {} : { reason }),
        updatedAt: new Date(updatedAt).toISOString(),
      },
      deliver: needsAttention(status),
      status,
      startDelayMs,
    })
  }

  function isOperationOnChat(record: SubscriptionRecord, chatId: string): boolean {
    const operationId = operationIdOf(record)
    return operationId !== null && parseOperationId(operationId)?.chatId === chatId
  }

  function dispatchEnvelope(envelope: BusEnvelope) {
    const { chatId } = envelope
    const status = CHAT_STATUS_BY_SUBJECT.get(envelope.subject)
    if (chatId === undefined || status === undefined) return
    for (const entry of [...live.values()]) {
      if (now() >= entry.record.refreshBefore) {
        remove(entry.record.id)
      } else if (entry.record.name === CHAT_EVENT && matchesChat(entry.record, envelope)) {
        enqueue(entry, {
          occurrenceKey: envelope.idempotencyKey,
          occurredAt: envelope.ts,
          data: { chatId, ...(envelope.projectId === undefined ? {} : { projectId: envelope.projectId }), status },
          deliver: true,
          startDelayMs: 0,
        })
      } else if (isOperationOnChat(entry.record, chatId)) {
        checkOperation(entry)
      }
    }
  }

  return {
    async start() {
      try {
        const t = now()
        for (const record of await deps.storage.load()) {
          if (record.refreshBefore <= t) continue
          live.set(record.id, { record, scheduled: record.lastStatus, tail: Promise.resolve() })
          verifiedAt.set(`${record.principal}\0${record.url}`, record.verifiedAt)
        }
        persist()
      } catch (error) {
        log.warn("[remote-mcp] event subscriptions not loaded", toError(error).message)
      }
      markReady()
      for (const entry of live.values()) checkOperation(entry)
    },

    async stop() {
      stopper.abort()
      await Promise.all([...live.values()].map((entry) => entry.tail))
      await persisting
    },

    async subscribe(request) {
      await ready
      const { principal, name, url, secret } = request
      const id = subscriptionIdOf(principal, url, name, request.arguments)
      const cacheKey = `${principal}\0${url}`
      const previouslyVerified = verifiedAt.get(cacheKey)
      let stamp = now()
      if (previouslyVerified !== undefined && stamp - previouslyVerified < CALLBACK_VERIFICATION_REUSE_MS) {
        stamp = previouslyVerified
      } else {
        const refused = await verifyCallback(id, url, secret)
        if (refused !== null) return refused
        verifiedAt.set(cacheKey, stamp)
      }
      const existing = live.get(id)
      const prior = existing?.record
      const rotated = prior !== undefined && prior.secret !== secret
      const kept = prior?.previousSecret !== undefined && (prior.previousSecretUntil ?? 0) > now() ? prior : undefined
      const record: SubscriptionRecord = {
        id,
        principal,
        name,
        arguments: request.arguments,
        url,
        secret,
        ...(rotated ? { previousSecret: prior.secret, previousSecretUntil: now() + PREVIOUS_SECRET_GRACE_MS } : {}),
        ...(!rotated && kept !== undefined ? { previousSecret: kept.previousSecret, previousSecretUntil: kept.previousSecretUntil } : {}),
        refreshBefore: now() + request.ttlMs,
        verifiedAt: stamp,
        ...(prior?.lastStatus === undefined ? {} : { lastStatus: prior.lastStatus }),
      }
      const entry = existing ?? { record, scheduled: undefined, tail: Promise.resolve() }
      entry.record = record
      live.set(id, entry)
      persist()
      checkOperation(entry, SNAPSHOT_DEFER_MS)
      return { ok: true, id, refreshBefore: record.refreshBefore }
    },

    async unsubscribe(key) {
      await ready
      remove(subscriptionIdOf(key.principal, key.url, key.name, key.arguments))
    },

    handleEnvelope(envelope) {
      if (stopper.signal.aborted) return
      void ready.then(() => dispatchEnvelope(envelope))
    },

    recheckChat(chatId) {
      if (stopper.signal.aborted) return
      void ready.then(() => {
        for (const entry of live.values()) {
          if (isOperationOnChat(entry.record, chatId)) checkOperation(entry)
        }
      })
    },
  }
}
