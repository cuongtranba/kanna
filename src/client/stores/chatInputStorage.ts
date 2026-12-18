import type { StateStorage } from "zustand/middleware"
import { isJsonArray, isJsonObject, safeJsonParse, type JsonObject, type JsonValue } from "../../shared/json"
import type { StoragePort } from "../ports/storagePort"

const DRAFTS_FIELD = "drafts"
const FILES_FIELD = "attachmentDrafts"
const SENDS_FIELD = "sends"
const OTHERS_FIELD = "otherDrafts"
const SENDER_FIELD = "sentByTab"
const GONE_FIELD = "goneDrafts"
const GONE_KEPT = 32
const LEGACY_SLOT = "legacy"

interface Snapshot {
  readonly state: JsonObject
  readonly version: JsonValue
}

type ReadResult = { readonly ok: true; readonly text: string | null } | { readonly ok: false }

interface Unit {
  readonly draft: JsonValue | undefined
  readonly files: JsonValue | undefined
}

interface Claim {
  readonly slot: string
  readonly unit: Unit
}

type MarkSend = (send: JsonObject) => JsonObject

export interface OwnerStorage extends StateStorage {
  claim: (owner: string, slot: string) => boolean
  discard: (owner: string, slot: string) => boolean
  forget: (owners: readonly string[]) => void
}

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

function withEntry(record: JsonObject, key: string, value: JsonValue | undefined): JsonObject {
  const rest = Object.fromEntries(Object.entries(record).filter(([entry]) => entry !== key))
  return value === undefined ? rest : { ...rest, [key]: value }
}

function isLegacyDraft(value: JsonValue): boolean {
  return typeof value === "string" || (isJsonObject(value) && (typeof value.text === "string" || value.lexicalState !== undefined))
}

function slotsIn(value: JsonValue | undefined, legacy: (value: JsonValue) => boolean): JsonObject {
  if (value === undefined || value === null) return {}
  if (legacy(value)) return { [LEGACY_SLOT]: value }
  return isJsonObject(value) ? value : {}
}

function draftSlots(state: JsonObject, owner: string): JsonObject {
  return slotsIn(objectAt(state, DRAFTS_FIELD)[owner], isLegacyDraft)
}

function fileSlots(state: JsonObject, owner: string): JsonObject {
  return slotsIn(objectAt(state, FILES_FIELD)[owner], isJsonArray)
}

function slotIdsOf(state: JsonObject, owner: string): readonly string[] {
  return [...new Set([...Object.keys(draftSlots(state, owner)), ...Object.keys(fileSlots(state, owner))])]
}

function unitAt(state: JsonObject, owner: string, slot: string): Unit {
  return { draft: draftSlots(state, owner)[slot], files: fileSlots(state, owner)[slot] }
}

function isEmptyUnit(unit: Unit): boolean {
  return unit.draft === undefined && unit.files === undefined
}

function sameUnit(a: Unit, b: Unit): boolean {
  return sameValue(a.draft, b.draft) && sameValue(a.files, b.files)
}

function withSlot(state: JsonObject, owner: string, slot: string, unit: Unit | undefined): JsonObject {
  const drafts = withEntry(draftSlots(state, owner), slot, unit?.draft)
  const files = withEntry(fileSlots(state, owner), slot, unit?.files)
  return {
    ...state,
    [DRAFTS_FIELD]: withEntry(objectAt(state, DRAFTS_FIELD), owner, Object.keys(drafts).length === 0 ? undefined : drafts),
    [FILES_FIELD]: withEntry(objectAt(state, FILES_FIELD), owner, Object.keys(files).length === 0 ? undefined : files),
  }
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

function withoutSender(send: JsonObject): JsonObject {
  return Object.fromEntries(Object.entries(send).filter(([key]) => key !== SENDER_FIELD))
}

function viewOfSends(sends: JsonObject, tab: string): JsonObject {
  return Object.fromEntries(Object.entries(sends).map(([owner, held]) => [owner, sendsIn(held).map((send) => {
    const view = withoutSender(send)
    return view.status === "pending" && send[SENDER_FIELD] !== tab ? { ...view, status: "unconfirmed" } : view
  })]))
}

function draftText(draft: JsonValue | undefined): string {
  if (typeof draft === "string") return draft
  return draft !== undefined && isJsonObject(draft) && typeof draft.text === "string" ? draft.text : ""
}

function offeredDraft(slot: string, unit: Unit): JsonObject {
  const draft = unit.draft
  const text = draftText(draft)
  const lexicalState = draft !== undefined && isJsonObject(draft) ? draft.lexicalState : undefined
  const attachments = unit.files !== undefined && isJsonArray(unit.files) ? unit.files : []
  return lexicalState === undefined ? { slot, text, attachments } : { slot, text, lexicalState, attachments }
}

function fileIdsOf(files: JsonValue | undefined): readonly string[] {
  if (files === undefined || !isJsonArray(files)) return []
  return files.filter(isJsonObject).flatMap((file) => (typeof file.id === "string" ? [file.id] : []))
}

function goneIn(state: JsonObject): readonly JsonObject[] {
  const value = state[GONE_FIELD]
  return value !== undefined && isJsonArray(value) ? value.filter(isJsonObject) : []
}

function coveredBy(entry: JsonObject, owner: string, unit: Unit): boolean {
  if (entry.owner !== owner || entry.text !== draftText(unit.draft)) return false
  const taken = entry.files !== undefined && isJsonArray(entry.files) ? entry.files : []
  return fileIdsOf(unit.files).every((id) => taken.includes(id))
}

function isGone(state: JsonObject, owner: string, unit: Unit): boolean {
  if (isEmptyUnit(unit)) return false
  return goneIn(state).some((entry) => coveredBy(entry, owner, unit))
}

function withGone(state: JsonObject, owner: string, text: string, files: readonly string[]): JsonObject {
  const kept = goneIn(state).filter((entry) => entry.owner !== owner || entry.text !== text || !sameValue(entry.files, [...files]))
  return { ...state, [GONE_FIELD]: [...kept, { owner, text, files: [...files] }].slice(-GONE_KEPT) }
}

function withoutGone(state: JsonObject, drop: (entry: JsonObject) => boolean): JsonObject {
  const gone = goneIn(state)
  const kept = gone.filter((entry) => !drop(entry))
  if (kept.length === gone.length) return state
  return kept.length === 0 ? withEntry(state, GONE_FIELD, undefined) : { ...state, [GONE_FIELD]: kept }
}

function withSentGone(state: JsonObject, from: JsonObject, to: JsonObject): JsonObject {
  let next = state
  for (const owner of ownersOf(from, to)) {
    const before = new Set(sendsIn(from[owner]).map(sendIdOf))
    for (const send of sendsIn(to[owner])) {
      if (before.has(sendIdOf(send))) continue
      next = withGone(next, owner, typeof send.text === "string" ? send.text : "", fileIdsOf(send.attachments))
    }
  }
  return next
}

function newestSlot(state: JsonObject, owner: string): string | undefined {
  const withText = Object.keys(draftSlots(state, owner))
  return withText.at(-1) ?? Object.keys(fileSlots(state, owner)).at(-1)
}

export function mergingOwnerStorage(storage: StoragePort, key: string, tab: string, reportSaved: (saved: boolean) => void, reportGone: (owners: readonly string[]) => void): OwnerStorage {
  let known: JsonObject = {}
  let pending: Snapshot | null = null
  let adopted = false
  const claims = new Map<string, Claim>()
  let offered = new Map<string, Map<string, Unit>>()

  const read = (name: string): ReadResult => {
    try {
      return { ok: true, text: storage.getItem(name) }
    } catch {
      return { ok: false }
    }
  }

  const write = (name: string, state: JsonObject, version: JsonValue): boolean => {
    try {
      storage.setItem(name, JSON.stringify({ state, version }))
      return true
    } catch {
      return false
    }
  }

  const adoptNewest = (stored: JsonObject) => {
    if (adopted) return
    adopted = true
    for (const owner of ownersOf(objectAt(stored, DRAFTS_FIELD), objectAt(stored, FILES_FIELD))) {
      if (slotIdsOf(stored, owner).includes(tab)) continue
      const slot = newestSlot(stored, owner)
      if (slot !== undefined) claims.set(owner, { slot, unit: unitAt(stored, owner, slot) })
    }
  }

  const reclaim = (stored: JsonObject, owner: string, slots: readonly string[], held: Unit): Claim | undefined => {
    const slot = [...slots].reverse().find((candidate) => sameUnit(unitAt(stored, owner, candidate), held))
    if (slot === undefined) return undefined
    const claim = { slot, unit: held }
    claims.set(owner, claim)
    return claim
  }

  const heldBefore = (owner: string): Unit | undefined => {
    const unit: Unit = { draft: objectAt(known, DRAFTS_FIELD)[owner], files: objectAt(known, FILES_FIELD)[owner] }
    return isEmptyUnit(unit) ? undefined : unit
  }

  const viewOf = (stored: JsonObject): { readonly view: JsonObject; readonly lost: ReadonlyMap<string, Unit>; readonly gone: readonly string[]; readonly spent: ReadonlyMap<string, Unit> } => {
    const drafts: Record<string, JsonValue> = {}
    const files: Record<string, JsonValue> = {}
    const others: Record<string, JsonValue> = {}
    const nextOffered = new Map<string, Map<string, Unit>>()
    const lost = new Map<string, Unit>()
    const gone: string[] = []
    const spent = new Map<string, Unit>()
    const owners = new Set([...ownersOf(objectAt(stored, DRAFTS_FIELD), objectAt(stored, FILES_FIELD), objectAt(known, DRAFTS_FIELD), objectAt(known, FILES_FIELD)), ...claims.keys()])
    for (const owner of owners) {
      const slots = slotIdsOf(stored, owner)
      let claim = claims.get(owner)
      const own = slots.includes(tab) ? unitAt(stored, owner, tab) : undefined
      let shown = own ?? claim?.unit ?? heldBefore(owner)
      if (own !== undefined && isGone(stored, owner, own)) {
        shown = undefined
        gone.push(owner)
        spent.set(owner, own)
      } else if (own === undefined && shown !== undefined && (claim === undefined || !sameUnit(unitAt(stored, owner, claim.slot), claim.unit))) {
        claims.delete(owner)
        claim = reclaim(stored, owner, slots, shown)
        if (claim === undefined && isGone(stored, owner, shown)) {
          shown = undefined
          gone.push(owner)
        } else if (claim === undefined) lost.set(owner, shown)
      }
      if (shown?.draft !== undefined) drafts[owner] = shown.draft
      if (shown?.files !== undefined) files[owner] = shown.files
      const theirs = new Map<string, Unit>()
      for (const slot of [...slots].reverse()) {
        if (slot === tab) continue
        const unit = unitAt(stored, owner, slot)
        if (isEmptyUnit(unit)) continue
        if (shown !== undefined && sameUnit(unit, shown)) continue
        theirs.set(slot, unit)
      }
      if (theirs.size > 0) {
        nextOffered.set(owner, theirs)
        others[owner] = [...theirs].map(([slot, unit]) => offeredDraft(slot, unit))
      }
    }
    offered = nextOffered
    return { view: { [DRAFTS_FIELD]: drafts, [FILES_FIELD]: files, [SENDS_FIELD]: viewOfSends(objectAt(stored, SENDS_FIELD), tab), [OTHERS_FIELD]: others }, lost, gone, spent }
  }

  const markForStorage: MarkSend = (send) => (send.status === "pending" ? { ...withoutSender(send), [SENDER_FIELD]: tab } : withoutSender(send))

  const applyChanges = (stored: JsonObject, from: JsonObject, to: JsonObject): { readonly state: JsonObject; readonly settled: readonly string[] } => {
    let next = stored
    const settled: string[] = []
    const fromDrafts = objectAt(from, DRAFTS_FIELD)
    const toDrafts = objectAt(to, DRAFTS_FIELD)
    const fromFiles = objectAt(from, FILES_FIELD)
    const toFiles = objectAt(to, FILES_FIELD)
    for (const owner of ownersOf(fromDrafts, toDrafts, fromFiles, toFiles)) {
      const before: Unit = { draft: fromDrafts[owner], files: fromFiles[owner] }
      const after: Unit = { draft: toDrafts[owner], files: toFiles[owner] }
      if (sameUnit(before, after)) continue
      if (!isEmptyUnit(after)) next = withoutGone(next, (entry) => coveredBy(entry, owner, after))
      next = withSlot(next, owner, tab, isEmptyUnit(after) ? undefined : after)
      const claim = claims.get(owner)
      if (claim === undefined) continue
      if (sameUnit(unitAt(next, owner, claim.slot), claim.unit)) next = withSlot(next, owner, claim.slot, undefined)
      settled.push(owner)
    }
    const sends = withSendChanges(objectAt(next, SENDS_FIELD), objectAt(from, SENDS_FIELD), objectAt(to, SENDS_FIELD), markForStorage)
    return { state: { ...withSentGone(next, objectAt(from, SENDS_FIELD), objectAt(to, SENDS_FIELD)), [SENDS_FIELD]: sends }, settled }
  }

  const overlay = (view: JsonObject, from: JsonObject, to: JsonObject): JsonObject => ({
    ...view,
    [DRAFTS_FIELD]: withRecordChanges(objectAt(view, DRAFTS_FIELD), objectAt(from, DRAFTS_FIELD), objectAt(to, DRAFTS_FIELD)),
    [FILES_FIELD]: withRecordChanges(objectAt(view, FILES_FIELD), objectAt(from, FILES_FIELD), objectAt(to, FILES_FIELD)),
    [SENDS_FIELD]: withSendChanges(objectAt(view, SENDS_FIELD), objectAt(from, SENDS_FIELD), objectAt(to, SENDS_FIELD), (send) => send),
  })

  const flush = (name: string, current: ReadResult): boolean => {
    if (pending === null) return true
    if (!current.ok) {
      reportSaved(false)
      return false
    }
    const stored = snapshotOf(current.text).state
    const changed = applyChanges(stored, known, pending.state)
    if (!write(name, changed.state, pending.version)) {
      reportSaved(false)
      return false
    }
    for (const owner of changed.settled) claims.delete(owner)
    known = pending.state
    pending = null
    reportSaved(true)
    return true
  }

  const rewrite = (name: string, change: (stored: JsonObject) => JsonObject | null): boolean => {
    const current = read(name)
    if (!current.ok) {
      reportSaved(false)
      return false
    }
    const snapshot = snapshotOf(current.text)
    const next = change(snapshot.state)
    if (next === null) return false
    if (!write(name, next, snapshot.version)) {
      reportSaved(false)
      return false
    }
    return true
  }

  return {
    getItem: (name) => {
      const first = read(name)
      if (!first.ok) {
        if (pending !== null) reportSaved(false)
        return null
      }
      const current = pending !== null && flush(name, first) ? read(name) : first
      if (!current.ok) return null
      const stored = snapshotOf(current.text)
      adoptNewest(stored.state)
      const { view, lost, gone, spent } = viewOf(stored.state)
      if (pending !== null) {
        pending = { state: overlay(view, known, pending.state), version: pending.version }
      }
      known = view
      if (gone.length > 0) reportGone(gone)
      if (spent.size > 0) rewrite(name, (latest) => [...spent].reduce((next, [owner, unit]) => (sameUnit(unitAt(next, owner, tab), unit) ? withSlot(next, owner, tab, undefined) : next), latest))
      if (lost.size > 0) rewrite(name, (latest) => [...lost].reduce((next, [owner, unit]) => (slotIdsOf(next, owner).includes(tab) ? next : withSlot(next, owner, tab, unit)), latest))
      return JSON.stringify({ state: pending === null ? view : { ...pending.state, [OTHERS_FIELD]: view[OTHERS_FIELD] ?? {} }, version: stored.version })
    },
    setItem: (name, value) => {
      pending = snapshotOf(value)
      flush(name, read(name))
    },
    removeItem: (name) => {
      try {
        storage.removeItem(name)
      } catch {
        reportSaved(false)
      }
    },
    claim: (owner, slot) => {
      const unit = offered.get(owner)?.get(slot)
      if (unit === undefined) return false
      claims.set(owner, { slot, unit })
      return true
    },
    discard: (owner, slot) => {
      const unit = offered.get(owner)?.get(slot)
      if (unit === undefined) return false
      return rewrite(key, (stored) => (sameUnit(unitAt(stored, owner, slot), unit) ? withGone(withSlot(stored, owner, slot, undefined), owner, draftText(unit.draft), fileIdsOf(unit.files)) : null))
    },
    forget: (owners) => {
      for (const owner of owners) claims.delete(owner)
      known = { ...known, [DRAFTS_FIELD]: Object.fromEntries(Object.entries(objectAt(known, DRAFTS_FIELD)).filter(([owner]) => !owners.includes(owner))), [FILES_FIELD]: Object.fromEntries(Object.entries(objectAt(known, FILES_FIELD)).filter(([owner]) => !owners.includes(owner))) }
      rewrite(key, (stored) => ({
        ...withoutGone(stored, (entry) => typeof entry.owner === "string" && owners.includes(entry.owner)),
        [DRAFTS_FIELD]: Object.fromEntries(Object.entries(objectAt(stored, DRAFTS_FIELD)).filter(([owner]) => !owners.includes(owner))),
        [FILES_FIELD]: Object.fromEntries(Object.entries(objectAt(stored, FILES_FIELD)).filter(([owner]) => !owners.includes(owner))),
      }))
    },
  }
}
