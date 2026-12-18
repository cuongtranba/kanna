import type { StateStorage } from "zustand/middleware"
import { isJsonArray, isJsonObject, safeJsonParse, type JsonObject, type JsonValue } from "../../shared/json"
import type { StoragePort } from "../ports/storagePort"

const RECORD_FIELDS = ["drafts", "attachmentDrafts"] as const
const SENDS_FIELD = "sends"
const SENDER_FIELD = "sentByTab"

interface Snapshot {
  readonly state: JsonObject
  readonly version: JsonValue
}

interface UnsavedChange {
  readonly from: JsonObject
  readonly to: JsonObject
}

type MarkSend = (send: JsonObject) => JsonObject

function snapshotOf(text: string | null): Snapshot {
  const parsed = text === null ? null : safeJsonParse(text)
  const root = parsed !== null && isJsonObject(parsed) ? parsed : {}
  const state = root.state !== undefined && isJsonObject(root.state) ? root.state : {}
  return { state, version: root.version ?? 0 }
}

function objectAt(source: JsonObject, field: string): JsonObject {
  const value = source[field]
  return value !== undefined && isJsonObject(value) ? value : {}
}

function sendsIn(value: JsonValue | undefined): readonly JsonObject[] {
  return value !== undefined && isJsonArray(value) ? value.filter(isJsonObject) : []
}

function sendIdOf(send: JsonObject): string {
  return typeof send.sendId === "string" ? send.sendId : ""
}

function sameValue(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return JSON.stringify(a) === JSON.stringify(b)
}

function ownersOf(...records: readonly JsonObject[]): Set<string> {
  return new Set(records.flatMap((record) => Object.keys(record)))
}

function withEntry(record: JsonObject, owner: string, value: JsonValue | undefined): JsonObject {
  const rest = Object.fromEntries(Object.entries(record).filter(([key]) => key !== owner))
  return value === undefined ? rest : { ...rest, [owner]: value }
}

function withRecordChanges(target: JsonObject, from: JsonObject, to: JsonObject): JsonObject {
  let next = target
  for (const owner of ownersOf(from, to)) {
    if (!sameValue(from[owner], to[owner])) next = withEntry(next, owner, to[owner])
  }
  return next
}

function withSendChanges(target: JsonObject, from: JsonObject, to: JsonObject, mark: MarkSend): JsonObject {
  let next = target
  for (const owner of ownersOf(from, to)) {
    const before = new Map(sendsIn(from[owner]).map((send) => [sendIdOf(send), send]))
    const after = sendsIn(to[owner])
    const kept = new Set(after.map(sendIdOf))
    let stored = sendsIn(next[owner]).filter((send) => !before.has(sendIdOf(send)) || kept.has(sendIdOf(send)))
    for (const send of after) {
      const id = sendIdOf(send)
      const previous = before.get(id)
      if (previous !== undefined && sameValue(previous, send)) continue
      const present = stored.some((held) => sendIdOf(held) === id)
      if (present) stored = stored.map((held) => (sendIdOf(held) === id ? mark(send) : held))
      else if (previous === undefined) stored = [...stored, mark(send)]
    }
    next = withEntry(next, owner, stored.length === 0 ? undefined : stored)
  }
  return next
}

function withChanges(target: JsonObject, from: JsonObject, to: JsonObject, mark: MarkSend): JsonObject {
  let next = target
  for (const field of RECORD_FIELDS) next = { ...next, [field]: withRecordChanges(objectAt(target, field), objectAt(from, field), objectAt(to, field)) }
  return { ...next, [SENDS_FIELD]: withSendChanges(objectAt(target, SENDS_FIELD), objectAt(from, SENDS_FIELD), objectAt(to, SENDS_FIELD), mark) }
}

function withoutSender(send: JsonObject): JsonObject {
  return Object.fromEntries(Object.entries(send).filter(([key]) => key !== SENDER_FIELD))
}

function viewOfSends(sends: JsonObject, tab: string): JsonObject {
  return Object.fromEntries(Object.entries(sends).map(([owner, held]) => [owner, sendsIn(held).map((send) => {
    const view = withoutSender(send)
    return view.status === "pending" && send[SENDER_FIELD] !== tab ? { ...view, status: "unconfirmed" } : view
  })]))
}

const keepSend: MarkSend = (send) => send

export function mergingOwnerStorage(storage: StoragePort, tab: string, reportSaved: (saved: boolean) => void): StateStorage {
  let known: JsonObject = {}
  let unsaved: UnsavedChange | null = null
  const read = (name: string): string | null => {
    try {
      return storage.getItem(name)
    } catch {
      return null
    }
  }
  const markForStorage: MarkSend = (send) => (send.status === "pending" ? { ...withoutSender(send), [SENDER_FIELD]: tab } : withoutSender(send))
  return {
    getItem: (name) => {
      const stored = snapshotOf(read(name))
      const view: JsonObject = { ...stored.state, [SENDS_FIELD]: viewOfSends(objectAt(stored.state, SENDS_FIELD), tab) }
      known = view
      const shown = unsaved === null ? view : withChanges(view, unsaved.from, unsaved.to, keepSend)
      return JSON.stringify({ state: shown, version: stored.version })
    },
    setItem: (name, value) => {
      const next = snapshotOf(value)
      const current = snapshotOf(read(name))
      const written = withChanges(current.state, known, next.state, markForStorage)
      try {
        storage.setItem(name, JSON.stringify({ state: written, version: next.version }))
        known = next.state
        unsaved = null
        reportSaved(true)
      } catch {
        unsaved = { from: known, to: next.state }
        reportSaved(false)
      }
    },
    removeItem: (name) => {
      try {
        storage.removeItem(name)
      } catch {
        reportSaved(false)
      }
    },
  }
}
