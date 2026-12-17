import { randomUUID } from "node:crypto"
import type { ServerWebSocket } from "bun"
import type { JsonValue } from "#shared/json.ts"
import {
  SCOPE_SYNC_PROTOCOL,
  UPDATE_PROTOCOL,
  type BeaconFrame,
  type BeaconRequest,
  type BeaconResponseFrame,
  type BeaconUpdateStatus,
} from "#shared/beacon-protocol.ts"
import type { BeaconScope } from "#shared/beacon-scope.ts"
import { TRANSFER_PROTOCOL } from "#shared/beacon-transfer.ts"
import type { BeaconLiveState } from "#shared/beacon-status.ts"
import type { BeaconUpdateResult } from "#shared/beacon-config.ts"
import { createBeaconTransferTickets, type BeaconTransferHost } from "#server/beacon-transfer-tickets.ts"
import type { BeaconSocketState } from "#server/ws-router-utils.ts"

export const PING_INTERVAL_MS = 15_000
export const STALE_MS = 45_000

export type BeaconSocket = Pick<ServerWebSocket<BeaconSocketState>, "send" | "close">

export interface BeaconRequestSink {
  onStdout?(chunk: string): void
  onStderr?(chunk: string): void
  onResult?(result: JsonValue): void
  onExit?(code: number): void
  onError?(message: string): void
}

export interface BeaconRegistry {
  readonly transfer: BeaconTransferHost
  connect(args: {
    beaconId: string
    socket: BeaconSocket
    beaconVersion: string
    protocolVersion: number
    scope: BeaconScope
  }): void
  disconnect(beaconId: string): void
  disconnectIfCurrent(beaconId: string, socket: BeaconSocket): void
  revoke(beaconId: string): void
  heartbeat(beaconId: string): void
  isOnline(beaconId: string): boolean
  live(): BeaconLiveState[]
  send(beaconId: string, frame: BeaconFrame): boolean
  pushScope(beaconId: string, scope: BeaconScope, options?: { force?: boolean }): void
  dispatch(beaconId: string, request: BeaconRequest, sink: BeaconRequestSink): { requestId: string; cancel(): void }
  routeInbound(beaconId: string, frame: BeaconResponseFrame): void
  setUpdateStatus(beaconId: string, status: BeaconUpdateStatus): void
  requestUpdate(beaconId: string): BeaconUpdateResult
  subscribe(cb: () => void): () => void
  sweep(): void
}

interface BeaconEntry {
  socket: BeaconSocket | null
  online: boolean
  lastSeenAt: number
  beaconVersion: string
  protocolVersion: number
  sentScope: string
  updateStatus: BeaconUpdateStatus | null
}

interface PendingRequest {
  beaconId: string
  sink: BeaconRequestSink
}

const UPDATE_OFFLINE = "this beacon is offline; start it on that machine, then update it"

const UPDATE_UNSUPPORTED =
  "this beacon is too old to update itself; reinstall it once on that machine and later updates will be one click"

const TRANSFER_UNSUPPORTED =
  "this beacon is too old to transfer files; update the beacon on that machine and reconnect it"

function isTransferRequest(request: BeaconRequest): boolean {
  return request.op === "upload" || request.op === "download"
}

export function createBeaconRegistry(deps: { now?: () => number; transfer?: BeaconTransferHost } = {}): BeaconRegistry {
  const now = deps.now ?? Date.now
  const transfer: BeaconTransferHost = deps.transfer ?? {
    tickets: createBeaconTransferTickets(),
    maxPullBytes: () => undefined,
  }
  const entries = new Map<string, BeaconEntry>()
  const pending = new Map<string, PendingRequest>()
  const listeners = new Set<() => void>()

  function notify(): void {
    for (const listener of [...listeners]) listener()
  }

  function send(beaconId: string, frame: BeaconFrame): boolean {
    const entry = entries.get(beaconId)
    if (!entry || !entry.socket) return false
    entry.socket.send(JSON.stringify(frame))
    return true
  }

  function failPending(beaconId: string, message: string): void {
    for (const [requestId, request] of [...pending]) {
      if (request.beaconId !== beaconId) continue
      pending.delete(requestId)
      request.sink.onError?.(message)
    }
  }

  function deliver(request: PendingRequest, requestId: string, frame: BeaconResponseFrame): void {
    switch (frame.kind) {
      case "stdout":
        request.sink.onStdout?.(frame.chunk)
        return
      case "stderr":
        request.sink.onStderr?.(frame.chunk)
        return
      case "result":
        pending.delete(requestId)
        request.sink.onResult?.(frame.result)
        return
      case "exit":
        pending.delete(requestId)
        request.sink.onExit?.(frame.code)
        return
      case "error":
        pending.delete(requestId)
        request.sink.onError?.(frame.message)
    }
  }

  function disconnect(beaconId: string): void {
    const entry = entries.get(beaconId)
    if (entry) {
      entry.online = false
      entry.socket = null
    }
    failPending(beaconId, "beacon disconnected")
    notify()
  }

  return {
    transfer,
    connect({ beaconId, socket, beaconVersion, protocolVersion, scope }) {
      entries.set(beaconId, {
        socket,
        online: true,
        lastSeenAt: now(),
        beaconVersion,
        protocolVersion,
        sentScope: JSON.stringify(scope),
        updateStatus: null,
      })
      notify()
    },
    disconnect,
    revoke(beaconId) {
      const socket = entries.get(beaconId)?.socket ?? null
      entries.delete(beaconId)
      failPending(beaconId, "beacon revoked")
      socket?.close()
      notify()
    },
    disconnectIfCurrent(beaconId, socket) {
      if (entries.get(beaconId)?.socket !== socket) return
      disconnect(beaconId)
    },
    heartbeat(beaconId) {
      const entry = entries.get(beaconId)
      if (!entry) return
      entry.lastSeenAt = now()
      notify()
    },
    isOnline(beaconId) {
      return entries.get(beaconId)?.online ?? false
    },
    live() {
      return [...entries].map(([beaconId, entry]) => ({
        beaconId,
        online: entry.online,
        lastSeenAt: entry.lastSeenAt,
        beaconVersion: entry.beaconVersion,
        canSelfUpdate: entry.protocolVersion >= UPDATE_PROTOCOL,
        updateStatus: entry.updateStatus,
      }))
    },
    send,
    pushScope(beaconId, scope, options) {
      const entry = entries.get(beaconId)
      if (!entry || !entry.socket || entry.protocolVersion < SCOPE_SYNC_PROTOCOL) return
      const serialized = JSON.stringify(scope)
      if (serialized === entry.sentScope && options?.force !== true) return
      entry.sentScope = serialized
      send(beaconId, { kind: "scope", scope })
    },
    dispatch(beaconId, request, sink) {
      const requestId = randomUUID()
      const cancel = () => {
        pending.delete(requestId)
      }
      const entry = entries.get(beaconId)
      if (entry && isTransferRequest(request) && entry.protocolVersion < TRANSFER_PROTOCOL) {
        sink.onError?.(TRANSFER_UNSUPPORTED)
        return { requestId, cancel }
      }
      pending.set(requestId, { beaconId, sink })
      if (!send(beaconId, { kind: "request", id: requestId, request })) {
        pending.delete(requestId)
        sink.onError?.("beacon offline")
      }
      return { requestId, cancel }
    },
    routeInbound(beaconId, frame) {
      const request = pending.get(frame.id)
      if (!request || request.beaconId !== beaconId) return
      deliver(request, frame.id, frame)
    },
    setUpdateStatus(beaconId, status) {
      const entry = entries.get(beaconId)
      if (!entry) return
      entry.updateStatus = status
      notify()
    },
    requestUpdate(beaconId) {
      const entry = entries.get(beaconId)
      if (!entry || !entry.socket) return { ok: false, error: UPDATE_OFFLINE }
      if (entry.protocolVersion < UPDATE_PROTOCOL) return { ok: false, error: UPDATE_UNSUPPORTED }
      send(beaconId, { kind: "update" })
      return { ok: true }
    },
    sweep() {
      const current = now()
      for (const [beaconId, entry] of [...entries]) {
        if (!entry.online) continue
        if (current - entry.lastSeenAt > STALE_MS) {
          disconnect(beaconId)
          continue
        }
        send(beaconId, { kind: "ping" })
      }
    },
    subscribe(cb) {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
  }
}
