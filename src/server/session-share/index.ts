import type {
  ChatSnapshot,
  MintRequest,
  MintResponse,
  RevokeRequest,
  ShareError,
  ShareSummary,
} from "#shared/session-share/types.ts"
import {
  applyShareEvent,
  buildShareProjection,
  classifyShare,
  type ShareEvent,
  type ShareProjection,
} from "#server/session-share/share-projection.ts"
import type { SnapshotStore } from "#server/session-share/snapshot-store.adapter.ts"
import { generateShareToken } from "#server/session-share/token.ts"

export interface ShareEventSink {
  appendShareEvent(event: ShareEvent): Promise<void>
  getShareEvents(): ShareEvent[]
}

export interface SessionShareDeps {
  events: ShareEventSink
  snapshotStore: SnapshotStore
  buildSnapshot: (chatId: string) => Promise<ChatSnapshot | null>
  getDefaultTtlHours: () => number
  now?: () => number
  owner: () => string
}

export type ShareResult<T> = { ok: true; data: T } | { ok: false; error: ShareError }

const HARD_SIZE_CAP = 50 * 1024 * 1024

export class SessionShareService {
  private projection: ShareProjection
  private readonly deps: SessionShareDeps
  private readonly now: () => number

  constructor(deps: SessionShareDeps) {
    this.deps = deps
    this.now = deps.now ?? (() => Date.now())
    this.projection = buildShareProjection(deps.events.getShareEvents())
  }

  async mintToken(req: MintRequest, baseUrl: string): Promise<ShareResult<MintResponse>> {
    const snapshot = await this.deps.buildSnapshot(req.chatId)
    if (snapshot === null) return { ok: false, error: { kind: "chat_not_found", chatId: req.chatId } }

    const bodyBytes = Buffer.byteLength(JSON.stringify(snapshot), "utf8")
    if (bodyBytes > HARD_SIZE_CAP) {
      return { ok: false, error: { kind: "snapshot_too_large", sizeBytes: bodyBytes } }
    }

    const tokenId = generateShareToken()
    const ttlHours = req.ttlHours ?? this.deps.getDefaultTtlHours()
    const createdAt = this.now()
    const expiresAt = createdAt + ttlHours * 3600 * 1000

    try {
      await this.deps.snapshotStore.writeSnapshot(tokenId, snapshot)
    } catch (err) {
      return { ok: false, error: { kind: "snapshot_write_failed", message: err instanceof Error ? err.message : String(err) } }
    }

    const event: ShareEvent = {
      v: 1,
      kind: "share.token_minted",
      tokenId,
      chatId: req.chatId,
      expiresAt,
      createdAt,
      createdBy: this.deps.owner(),
    }
    await this.deps.events.appendShareEvent(event)
    applyShareEvent(this.projection, event)

    const summary: ShareSummary = {
      tokenId,
      chatId: req.chatId,
      url: formatShareUrl(baseUrl, tokenId),
      expiresAt,
      createdAt,
      revoked: false,
    }
    return { ok: true, data: { summary } }
  }

  async revokeToken(req: RevokeRequest): Promise<ShareResult<{ tokenId: string }>> {
    const record = this.projection.get(req.tokenId)
    if (!record) return { ok: false, error: { kind: "not_found" } }
    const event: ShareEvent = {
      v: 1,
      kind: "share.token_revoked",
      tokenId: req.tokenId,
      revokedAt: this.now(),
    }
    await this.deps.events.appendShareEvent(event)
    applyShareEvent(this.projection, event)
    await this.deps.snapshotStore.deleteSnapshot(req.tokenId)
    return { ok: true, data: { tokenId: req.tokenId } }
  }

  async revokeSharesForChat(chatId: string): Promise<void> {
    const tokenIds = [...this.projection.values()]
      .filter((record) => record.chatId === chatId && !record.revoked)
      .map((record) => record.tokenId)
    for (const tokenId of tokenIds) await this.revokeToken({ tokenId })
  }

  async getShare(
    tokenId: string,
    now: number = this.now(),
  ): Promise<ShareResult<{ snapshot: ChatSnapshot }>> {
    const status = classifyShare(this.projection, tokenId, now)
    if (status.kind === "not_found") return { ok: false, error: { kind: "not_found" } }
    if (status.kind === "revoked") return { ok: false, error: { kind: "revoked" } }
    if (status.kind === "expired")
      return { ok: false, error: { kind: "expired", expiredAt: status.record.expiresAt } }
    const snapshot = await this.deps.snapshotStore.readSnapshot(tokenId)
    if (!snapshot)
      return { ok: false, error: { kind: "snapshot_read_failed", message: "snapshot missing" } }
    return { ok: true, data: { snapshot } }
  }

  listSharesForChat(chatId: string, baseUrl: string): ShareSummary[] {
    const out: ShareSummary[] = []
    for (const record of this.projection.values()) {
      if (record.chatId !== chatId) continue
      out.push({
        tokenId: record.tokenId,
        chatId: record.chatId,
        url: formatShareUrl(baseUrl, record.tokenId),
        expiresAt: record.expiresAt,
        createdAt: record.createdAt,
        revoked: record.revoked,
      })
    }
    return out
  }

  async runSweep(now: number = this.now()): Promise<number> {
    let removed = 0
    for (const record of this.projection.values()) {
      if (record.revoked) continue
      if (record.expiresAt > now) continue
      await this.deps.snapshotStore.deleteSnapshot(record.tokenId)
      removed++
    }
    return removed
  }
}

function formatShareUrl(baseUrl: string, tokenId: string): string {
  const trimmed = baseUrl.replace(/\/$/, "")
  return `${trimmed}/share/${tokenId}`
}
