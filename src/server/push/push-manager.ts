import { createHash } from "node:crypto"
import { sendNotification } from "web-push"
import { log } from "#shared/log.ts"
import { isRecord } from "#shared/errors.ts"
import { APP_NAME } from "#shared/branding.ts"
import type { PushRegistration } from "#shared/commands/push.ts"
import { INBOX_PUSH_SEND_ACTION, inboxPushPreview } from "#shared/inbox/push.ts"
import type { InboxActivityItem, InboxProposal, InboxThread } from "#shared/inbox/types.ts"
import {
  activityNotificationKind,
  INBOX_PATH,
  isReportedByItsChat,
  isSilenced,
  NOTIFICATIONS,
  notificationHeadline,
  PRESENCE_LEASE_MS,
  UPDATE_PATH,
  updateTitle,
  type NotificationKind,
} from "#shared/notifications.ts"
import type {
  KannaStatus,
  PushPayload,
  PushPreferences,
  PushSubscriptionRecord,
} from "#shared/types.ts"
import type { PushEvent, PushEventStore } from "#server/push/events.ts"
import type { VapidKeypair } from "#server/push/vapid.adapter.ts"

export type TurnOutcome = "finished" | "failed" | "cancelled"

export interface ObservedChat {
  chatId: string
  projectLocalPath: string
  projectTitle: string
  chatTitle: string
  status: KannaStatus
  hasPendingWork: boolean
}

export interface WebPushSendOptions {
  TTL: number
  urgency: "very-low" | "low" | "normal" | "high"
  topic: string
  vapidDetails: { subject: string; publicKey: string; privateKey: string }
}

export interface WebPushSubscriptionShape {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export interface WebPushSender {
  send(
    subscription: WebPushSubscriptionShape,
    payload: string,
    options: WebPushSendOptions,
  ): Promise<void>
}

export interface PushManagerArgs {
  store: PushEventStore
  sender: WebPushSender
  vapid: VapidKeypair
  getContactSubject?: () => string
  now?: () => number
}

export interface PushConnection {
  pushDeviceId?: string | null
}

const TOPIC_MAX_CHARS = 32

function topicFor(tag: string): string {
  return createHash("sha256").update(tag).digest("base64url").slice(0, TOPIC_MAX_CHARS)
}

function deviceTitle(source: string): string {
  return `${APP_NAME} • ${source}`
}

export class PushManager {
  private readonly store: PushEventStore
  private readonly sender: WebPushSender
  private readonly vapid: VapidKeypair
  private readonly getContactSubject: () => string
  private readonly now: () => number
  private readonly subscriptions = new Map<string, PushSubscriptionRecord>()
  private readonly mutedProjects = new Set<string>()
  private readonly mutedChats = new Set<string>()
  private readonly expiredDeviceIds = new Set<string>()
  private readonly announcedVersions = new Set<string>()
  private readonly observedByChat = new Map<string, ObservedChat>()
  private readonly heldCompletions = new Set<string>()
  private readonly latestOutcomeByChat = new Map<string, TurnOutcome>()
  private seeded = false
  private readonly dedupKeyToTs = new Map<string, number>()
  private readonly presenceLeases = new Map<PushConnection, number>()
  private readonly lastSeenWriteByDevice = new Map<string, number>()

  constructor(args: PushManagerArgs) {
    this.store = args.store
    this.sender = args.sender
    this.vapid = args.vapid
    this.getContactSubject = args.getContactSubject ?? (() => this.vapid.subject)
    this.now = args.now ?? Date.now
  }

  async initialize(): Promise<void> {
    const events = await this.store.loadPushEvents()
    for (const event of events) {
      this.applyEvent(event)
    }
  }

  private applyEvent(event: PushEvent) {
    switch (event.kind) {
      case "subscription_added":
        this.subscriptions.set(event.id, event.record)
        break
      case "subscription_removed":
        this.subscriptions.delete(event.id)
        if (event.reason === "expired") this.expiredDeviceIds.add(event.id)
        break
      case "subscription_seen": {
        const existing = this.subscriptions.get(event.id)
        if (existing) existing.lastSeenAt = event.ts
        break
      }
      case "project_mute_set":
        if (event.muted) this.mutedProjects.add(event.localPath)
        else this.mutedProjects.delete(event.localPath)
        break
      case "chat_mute_set":
        if (event.muted) this.mutedChats.add(event.chatId)
        else this.mutedChats.delete(event.chatId)
        break
      case "update_announced":
        this.announcedVersions.add(event.version)
        break
    }
  }

  setPresence(connection: PushConnection, inFront: boolean): void {
    if (inFront) this.presenceLeases.set(connection, this.now() + PRESENCE_LEASE_MS)
    else this.clearPresence(connection)
  }

  clearPresence(connection: PushConnection): void {
    this.presenceLeases.delete(connection)
  }

  private isInFront(deviceId: string): boolean {
    const now = this.now()
    return [...this.presenceLeases].some(([connection, expiresAt]) => connection.pushDeviceId === deviceId && expiresAt > now)
  }

  registrationOf(deviceId: string | null): { registration: PushRegistration; vapidPublicKey: string } {
    return { registration: this.registrationState(deviceId), vapidPublicKey: this.vapid.publicKey }
  }

  private registrationState(deviceId: string | null): PushRegistration {
    if (deviceId === null) return "removed"
    if (this.subscriptions.has(deviceId)) return "active"
    return this.expiredDeviceIds.has(deviceId) ? "expired" : "removed"
  }

  async addSubscription(args: {
    subscription: WebPushSubscriptionShape
    label: string
    userAgent: string
  }): Promise<{ id: string }> {
    const ts = this.now()
    const existing = [...this.subscriptions.values()].find((candidate) => candidate.endpoint === args.subscription.endpoint)
    const id = existing?.id ?? crypto.randomUUID()
    const record: PushSubscriptionRecord = {
      id,
      endpoint: args.subscription.endpoint,
      keys: args.subscription.keys,
      label: args.label,
      userAgent: args.userAgent,
      createdAt: existing?.createdAt ?? ts,
      lastSeenAt: ts,
    }
    await this.commit({ kind: "subscription_added", ts, id, record })
    log.info("[kanna/push] subscribe: ok", {
      id,
      endpoint: safeEndpointHost(record.endpoint),
      label: args.label,
      renewed: existing !== undefined,
    })
    return { id }
  }

  private async commit(event: PushEvent): Promise<void> {
    this.applyEvent(event)
    await this.store.appendPushEvent(event)
  }

  async removeSubscription(
    id: string,
    reason: "user_revoked" | "expired" | "replaced",
  ): Promise<void> {
    if (!this.subscriptions.has(id)) return
    const event: PushEvent = { kind: "subscription_removed", ts: this.now(), id, reason }
    await this.commit(event)
  }

  async setProjectMute(localPath: string, muted: boolean): Promise<void> {
    const event: PushEvent = {
      kind: "project_mute_set",
      ts: this.now(),
      localPath,
      muted,
    }
    await this.commit(event)
  }

  async setChatMute(chatId: string, muted: boolean): Promise<void> {
    const event: PushEvent = {
      kind: "chat_mute_set",
      ts: this.now(),
      chatId,
      muted,
    }
    await this.commit(event)
  }

  isChatMuted(chatId: string): boolean {
    return this.mutedChats.has(chatId)
  }

  async recordDeviceSeen(id: string): Promise<void> {
    const sub = this.subscriptions.get(id)
    if (!sub) return
    const ts = this.now()
    const SEEN_WRITE_INTERVAL_MS = 60 * 60 * 1000
    const lastWrite = this.lastSeenWriteByDevice.get(id)
    if (lastWrite !== undefined && ts - lastWrite < SEEN_WRITE_INTERVAL_MS) return
    const event: PushEvent = { kind: "subscription_seen", ts, id }
    this.lastSeenWriteByDevice.set(id, ts)
    await this.commit(event)
  }

  async sendTest(id: string): Promise<void> {
    const sub = this.subscriptions.get(id)
    if (!sub) {
      log.warn("[kanna/push] sendTest: no subscription for id", { id })
      return
    }
    log.info("[kanna/push] sendTest: delivering test push", {
      id,
      endpoint: safeEndpointHost(sub.endpoint),
      label: sub.label,
    })
    await this.deliver(sub, {
      v: 1,
      kind: "completed",
      title: APP_NAME,
      body: "Test notification",
      tag: "test",
      projectLocalPath: "kanna",
      projectTitle: APP_NAME,
      chatId: "test",
      chatTitle: "Test notification",
      chatUrl: "/",
      ts: this.now(),
    })
  }

  listDevices(): PushSubscriptionRecord[] {
    return [...this.subscriptions.values()]
  }

  getPreferences(): PushPreferences {
    return {
      globalEnabled: true,
      mutedProjectPaths: [...this.mutedProjects],
      mutedChatIds: [...this.mutedChats],
    }
  }

  getConfigSnapshot(currentDeviceId: string | null): {
    vapidPublicKey: string
    preferences: PushPreferences
    devices: Array<{
      id: string
      label: string
      userAgent: string
      createdAt: number
      lastSeenAt: number
      isCurrentDevice: boolean
    }>
  } {
    return {
      vapidPublicKey: this.vapid.publicKey,
      preferences: this.getPreferences(),
      devices: this.listDevices().map((sub) => ({
        id: sub.id,
        label: sub.label,
        userAgent: sub.userAgent,
        createdAt: sub.createdAt,
        lastSeenAt: sub.lastSeenAt,
        isCurrentDevice: currentDeviceId === sub.id,
      })),
    }
  }

  noteTurnOutcome(chatId: string, outcome: TurnOutcome): void {
    this.latestOutcomeByChat.set(chatId, outcome)
  }

  async observeStatuses(snapshot: readonly ObservedChat[]): Promise<void> {
    if (!this.seeded) {
      for (const chat of snapshot) {
        this.observedByChat.set(chat.chatId, chat)
      }
      this.seeded = true
      return
    }
    for (const chat of snapshot) {
      const prev = this.observedByChat.get(chat.chatId)?.status
      this.observedByChat.set(chat.chatId, chat)
      const kind = this.resolveKind(chat, prev)
      if (!kind) continue
      if (this.isDuplicate(`${chat.chatId}:${kind}`)) continue
      if (isSilenced({ chatId: chat.chatId, projectPath: chat.projectLocalPath }, this.getPreferences())) continue
      const payload = this.buildPayload(chat, kind)
      await this.fanOut(payload)
    }
  }

  private resolveKind(chat: ObservedChat, prev: KannaStatus | undefined): NotificationKind | null {
    const cancelled = this.latestOutcomeByChat.get(chat.chatId) === "cancelled"
    const kind = this.resolveStatusKind(chat, prev)
    if (chat.status !== "running" && chat.status !== "starting") {
      this.latestOutcomeByChat.delete(chat.chatId)
    }
    if (cancelled && chat.status === "idle") {
      this.heldCompletions.delete(chat.chatId)
      return null
    }
    return kind
  }

  private resolveStatusKind(chat: ObservedChat, prev: KannaStatus | undefined): NotificationKind | null {
    const kind = this.detectTransition(prev, chat.status)
    if (chat.status === "waiting_for_user" || chat.status === "failed") {
      this.heldCompletions.delete(chat.chatId)
      return kind
    }
    if (kind === "completed" && chat.hasPendingWork) {
      this.heldCompletions.add(chat.chatId)
      return null
    }
    const releasesHeldCompletion =
      kind === null
      && chat.status === "idle"
      && !chat.hasPendingWork
      && this.heldCompletions.has(chat.chatId)
    if (kind === "completed" || releasesHeldCompletion) {
      this.heldCompletions.delete(chat.chatId)
      return "completed"
    }
    return kind
  }

  private detectTransition(
    prev: KannaStatus | undefined,
    next: KannaStatus,
  ): NotificationKind | null {
    if (next === "waiting_for_user" && prev !== "waiting_for_user") return "waiting_for_user"
    if (next === "failed" && prev !== "failed") return "failed"
    if (next === "idle" && prev === "running") return "completed"
    return null
  }

  private buildPayload(chat: ObservedChat, kind: NotificationKind): PushPayload {
    return {
      v: 1,
      kind,
      title: deviceTitle(chat.projectTitle),
      body: notificationHeadline(kind, chat.chatTitle.slice(0, 80)),
      tag: chat.chatId,
      projectLocalPath: chat.projectLocalPath,
      projectTitle: chat.projectTitle,
      chatId: chat.chatId,
      chatTitle: chat.chatTitle.slice(0, 80),
      chatUrl: `/chat/${chat.chatId}`,
      ts: this.now(),
    }
  }

  private isDuplicate(key: string): boolean {
    const ts = this.now()
    const last = this.dedupKeyToTs.get(key)
    if (last !== undefined && ts - last <= 2000) return true
    this.dedupKeyToTs.set(key, ts)
    return false
  }

  async notifyInbox(thread: InboxThread, withPreview = false): Promise<void> {
    if (this.isDuplicate(`inbox:${thread.id}:${thread.lastMessageAt}`)) return
    const preview = withPreview ? inboxPushPreview(thread.messages.at(-1)?.preview ?? "") : ""
    await this.fanOut({
      ...this.inboxPayload(thread, "inbox"),
      ...(preview.length > 0 ? { body: preview } : {}),
    })
  }

  async notifyInboxProposal(
    thread: InboxThread,
    proposal: InboxProposal,
    options: { withPreview: boolean; withSendAction: boolean },
  ): Promise<void> {
    if (this.isDuplicate(`inbox-proposal:${proposal.id}`)) return
    await this.fanOut({
      ...this.inboxPayload(thread, "inbox_proposal"),
      proposalId: proposal.id,
      ...(options.withPreview ? { body: inboxPushPreview(proposal.text) } : {}),
      ...(options.withSendAction ? { actions: [INBOX_PUSH_SEND_ACTION] } : {}),
    })
  }

  async notifyActivity(item: InboxActivityItem): Promise<void> {
    if (!item.attention || isReportedByItsChat(item)) return
    const chat = item.chatId === undefined ? undefined : this.observedByChat.get(item.chatId)
    if (chat?.status === "failed") return
    const chatId = item.chatId ?? null
    if (isSilenced({ chatId, projectPath: chat?.projectLocalPath ?? null }, this.getPreferences())) return
    const kind = activityNotificationKind(item)
    const source = chat?.projectTitle ?? "Inbox"
    await this.fanOut({
      v: 1,
      kind,
      title: deviceTitle(source),
      body: notificationHeadline(kind, chat ? `${item.title} · ${chat.chatTitle.slice(0, 80)}` : item.title),
      tag: `${kind}:${chatId ?? item.id}`,
      projectLocalPath: chat?.projectLocalPath ?? "",
      projectTitle: source,
      chatId: chatId ?? "",
      chatTitle: chat?.chatTitle.slice(0, 80) ?? "",
      chatUrl: INBOX_PATH,
      ts: this.now(),
    })
  }

  async notifyUpdate(version: string): Promise<void> {
    if (this.announcedVersions.has(version)) return
    await this.commit({ kind: "update_announced", ts: this.now(), version })
    await this.fanOut({
      v: 1,
      kind: "update",
      title: APP_NAME,
      body: notificationHeadline("update", updateTitle(version)),
      tag: "update",
      projectLocalPath: "",
      projectTitle: APP_NAME,
      chatId: "",
      chatTitle: "",
      chatUrl: UPDATE_PATH,
      ts: this.now(),
    })
  }

  private inboxPayload(thread: InboxThread, kind: "inbox" | "inbox_proposal"): PushPayload {
    return {
      v: 1,
      kind,
      title: deviceTitle(thread.sourceName),
      body: notificationHeadline(kind, thread.sender.slice(0, 80)),
      tag: thread.id,
      projectLocalPath: "",
      projectTitle: thread.sourceName,
      chatId: thread.chatId ?? "",
      chatTitle: `${thread.sender}`.slice(0, 80),
      chatUrl: `${INBOX_PATH}/${thread.id}`,
      threadId: thread.id,
      ts: this.now(),
    }
  }

  private async fanOut(payload: PushPayload): Promise<void> {
    for (const sub of [...this.subscriptions.values()]) {
      if (this.isInFront(sub.id)) continue
      await this.deliver(sub, payload)
    }
  }

  private async deliver(sub: PushSubscriptionRecord, payload: PushPayload): Promise<void> {
    const body = JSON.stringify(payload)
    const endpointHost = safeEndpointHost(sub.endpoint)
    const subject = this.getContactSubject()
    log.info("[kanna/push] deliver: sending", {
      id: sub.id,
      endpoint: endpointHost,
      kind: payload.kind,
      vapidSubject: subject,
      vapidPublicKeyHead: this.vapid.publicKey.slice(0, 12),
    })
    try {
      await this.sender.send(sub, body, {
        TTL: NOTIFICATIONS[payload.kind].device.lifetimeSeconds,
        urgency: NOTIFICATIONS[payload.kind].device.urgency,
        topic: topicFor(payload.tag),
        vapidDetails: {
          subject,
          publicKey: this.vapid.publicKey,
          privateKey: this.vapid.privateKey,
        },
      })
      log.info("[kanna/push] deliver: ok", { id: sub.id, endpoint: endpointHost })
    } catch (error) {
      const errRec = isRecord(error) ? error : {}
      const status = typeof errRec.statusCode === "number" ? errRec.statusCode : undefined
      const headers = isRecord(errRec.headers) ? errRec.headers : undefined
      const responseBody = typeof errRec.body === "string" ? errRec.body : undefined
      log.warn("[kanna/push] deliver: failed", {
        id: sub.id,
        endpoint: endpointHost,
        status,
        headers,
        responseBody,
        message: error instanceof Error ? error.message : String(error),
      })
      if (status === 410 || status === 404) {
        await this.removeSubscription(sub.id, "expired")
      } else if (status === 401 || status === 403) {
        log.error(
          "[kanna/push] VAPID auth rejected — check push contact subject in Settings; subscription kept",
          { id: sub.id, endpoint: endpointHost, status, vapidSubject: subject },
        )
      }
    }
  }
}

function safeEndpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).host
  } catch {
    return "<invalid>"
  }
}

export const realWebPushSender: WebPushSender = {
  async send(sub, payload, opts) {
    await sendNotification(
      { endpoint: sub.endpoint, keys: sub.keys },
      payload,
      {
        TTL: opts.TTL,
        urgency: opts.urgency,
        topic: opts.topic,
        vapidDetails: opts.vapidDetails,
      },
    )
  },
}

