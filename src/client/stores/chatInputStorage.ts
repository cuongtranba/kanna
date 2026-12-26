import type { StateStorage } from "zustand/middleware"
import { isJsonArray, isJsonObject, safeJsonParse, type JsonObject, type JsonValue } from "#shared/json.ts"
import type { StoragePort } from "#client/ports/storagePort.ts"

const DRAFTS_FIELD = "drafts"
const FILES_FIELD = "attachmentDrafts"
const VERSIONS_FIELD = "draftVersions"
const SENDS_FIELD = "sends"
const OTHERS_FIELD = "otherDrafts"
const SENDER_FIELD = "sentByTab"
const HOLDERS_FIELD = "inheritedDrafts"
const RETIRED_FIELDS = ["goneDrafts", "consumedDrafts"]
const LEGACY_SLOT = "legacy"
const DRAFT_KEYS = ["text", "lexicalState"]
const CLOSED_SLOT_PREFIX = "closed:"

interface Snapshot {
  readonly state: JsonObject
  readonly version: JsonValue
}

type ReadResult = { readonly ok: true; readonly text: string | null } | { readonly ok: false }

interface Unit {
  readonly draft: JsonValue | undefined
  readonly files: JsonValue | undefined
  readonly version: string | undefined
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
  prune: (liveTabs: ReadonlySet<string>) => void
  leave: () => void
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

function withNested(state: JsonObject, field: string, owner: string, slot: string, value: JsonValue | undefined): JsonObject {
  const inner = withEntry(objectAt(objectAt(state, field), owner), slot, value)
  return { ...state, [field]: withEntry(objectAt(state, field), owner, Object.keys(inner).length === 0 ? undefined : inner) }
}

function isDraft(value: JsonValue): boolean {
  return typeof value === "string" || (isJsonObject(value) && (typeof value.text === "string" || value.lexicalState !== undefined))
}

function withoutNestedCopies(draft: JsonValue): JsonValue {
  if (!isJsonObject(draft)) return draft
  return Object.fromEntries(Object.entries(draft).filter(([key]) => DRAFT_KEYS.includes(key)))
}

function slottedDrafts(value: JsonValue): JsonObject {
  if (!isJsonObject(value)) return isDraft(value) ? { [LEGACY_SLOT]: value } : {}
  const slots = Object.entries(value)
    .filter(([key, held]) => !DRAFT_KEYS.includes(key) && isDraft(held))
    .map(([slot, held]): [string, JsonValue] => [slot, withoutNestedCopies(held)])
  if (!isDraft(value)) return Object.fromEntries(slots)
  const legacy = withoutNestedCopies(value)
  const distinct = slots.filter(([slot, held]) => !slot.startsWith(CLOSED_SLOT_PREFIX) || !sameValue(held, legacy))
  return Object.fromEntries([[LEGACY_SLOT, legacy], ...distinct])
}

function slottedFiles(value: JsonValue): JsonObject {
  if (isJsonArray(value)) return { [LEGACY_SLOT]: value }
  return isJsonObject(value) ? value : {}
}

function withSlottedOwners(state: JsonObject): JsonObject {
  const slotted = (field: string, slotsOf: (value: JsonValue) => JsonObject) =>
    Object.fromEntries(Object.entries(objectAt(state, field)).map(([owner, value]) => [owner, slotsOf(value)]))
  return { ...state, [DRAFTS_FIELD]: slotted(DRAFTS_FIELD, slottedDrafts), [FILES_FIELD]: slotted(FILES_FIELD, slottedFiles) }
}

function storedSnapshot(text: string | null): Snapshot {
  const { state, version } = snapshotOf(text)
  return { state: withSlottedOwners(state), version }
}

function draftSlots(state: JsonObject, owner: string): JsonObject {
  return objectAt(objectAt(state, DRAFTS_FIELD), owner)
}

function fileSlots(state: JsonObject, owner: string): JsonObject {
  return objectAt(objectAt(state, FILES_FIELD), owner)
}

function holdersOf(state: JsonObject, owner: string): JsonObject {
  return objectAt(objectAt(state, HOLDERS_FIELD), owner)
}

function slotIdsOf(state: JsonObject, owner: string): readonly string[] {
  return [...new Set([...Object.keys(draftSlots(state, owner)), ...Object.keys(fileSlots(state, owner))])]
}

function unitAt(state: JsonObject, owner: string, slot: string): Unit {
  const draft = draftSlots(state, owner)[slot]
  const files = fileSlots(state, owner)[slot]
  if (draft === undefined && files === undefined) return { draft, files, version: undefined }
  const stored = objectAt(objectAt(state, VERSIONS_FIELD), owner)[slot]
  return { draft, files, version: typeof stored === "string" ? stored : `slot:${slot}` }
}

function isEmptyUnit(unit: Unit): boolean {
  return unit.draft === undefined && unit.files === undefined
}

function sameContent(a: Unit, b: Unit): boolean {
  return sameValue(a.draft, b.draft) && sameValue(a.files, b.files)
}

function sameUnit(a: Unit, b: Unit): boolean {
  return sameContent(a, b) && a.version === b.version
}

function withSlot(state: JsonObject, owner: string, slot: string, unit: Unit | undefined): JsonObject {
  const kept = unit === undefined || isEmptyUnit(unit) ? undefined : unit
  const drafts = withNested(state, DRAFTS_FIELD, owner, slot, kept?.draft)
  const files = withNested(drafts, FILES_FIELD, owner, slot, kept?.files)
  return withNested(files, VERSIONS_FIELD, owner, slot, kept?.version)
}

function withHolder(state: JsonObject, owner: string, slot: string, version: string | undefined): JsonObject {
  return withNested(state, HOLDERS_FIELD, owner, slot, version)
}

function movedOut(state: JsonObject, owner: string, slot: string, version: string | undefined): JsonObject {
  return withHolder(withSlot(state, owner, slot, undefined), owner, slot, slot.startsWith(CLOSED_SLOT_PREFIX) ? undefined : version)
}

function withRenamedKey(record: JsonObject, from: string, to: string): JsonObject {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key === from ? to : key, value]))
}

function withClosedSlots(state: JsonObject, tab: string): JsonObject {
  return [DRAFTS_FIELD, FILES_FIELD, VERSIONS_FIELD].reduce((next, field) => ({
    ...next,
    [field]: Object.fromEntries(Object.entries(objectAt(next, field)).map(([owner, slots]) => [owner, isJsonObject(slots) ? withRenamedKey(slots, tab, CLOSED_SLOT_PREFIX + tab) : slots])),
  }), state)
}

function consumed(state: JsonObject, owner: string, version: string, keep: string): JsonObject {
  let next = state
  for (const slot of slotIdsOf(state, owner)) {
    if (slot !== keep && unitAt(state, owner, slot).version === version) next = withSlot(next, owner, slot, undefined)
  }
  for (const [slot, held] of Object.entries(holdersOf(state, owner))) {
    if (slot !== keep && held === version) next = withHolder(next, owner, slot, undefined)
  }
  return next
}

function withoutClosedTabs(state: JsonObject, liveTabs: ReadonlySet<string>): JsonObject {
  let next = state
  for (const [owner, holders] of Object.entries(objectAt(state, HOLDERS_FIELD))) {
    for (const slot of Object.keys(isJsonObject(holders) ? holders : {})) {
      if (!liveTabs.has(slot)) next = withHolder(next, owner, slot, undefined)
    }
  }
  return next
}

function withoutTabHolders(state: JsonObject, tab: string): JsonObject {
  return Object.keys(objectAt(state, HOLDERS_FIELD)).reduce((next, owner) => withHolder(next, owner, tab, undefined), state)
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

function sentVersions(from: JsonObject, to: JsonObject): ReadonlyMap<string, readonly string[]> {
  const sent = new Map<string, readonly string[]>()
  for (const owner of ownersOf(from, to)) {
    const before = new Set(sendsIn(from[owner]).map(sendIdOf))
    const versions = sendsIn(to[owner]).flatMap((send) => (!before.has(sendIdOf(send)) && typeof send.draftVersion === "string" ? [send.draftVersion] : []))
    if (versions.length > 0) sent.set(owner, versions)
  }
  return sent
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
  const offered = { slot, text, attachments, version: unit.version ?? `slot:${slot}` }
  return lexicalState === undefined ? offered : { ...offered, lexicalState }
}

function newestSlot(state: JsonObject, owner: string, tab: string): string | undefined {
  const others = (slots: JsonObject) => Object.keys(slots).filter((slot) => slot !== tab)
  return others(draftSlots(state, owner)).at(-1) ?? others(fileSlots(state, owner)).at(-1)
}

function withoutRetired(state: JsonObject): JsonObject {
  return RETIRED_FIELDS.reduce((next, field) => withEntry(next, field, undefined), state)
}

function withoutOwners(state: JsonObject, owners: readonly string[]): JsonObject {
  return [DRAFTS_FIELD, FILES_FIELD, VERSIONS_FIELD, HOLDERS_FIELD].reduce((next, field) => ({
    ...next,
    [field]: Object.fromEntries(Object.entries(objectAt(next, field)).filter(([owner]) => !owners.includes(owner))),
  }), state)
}

export function mergingOwnerStorage(storage: StoragePort, key: string, tab: string, reportSaved: (saved: boolean) => void, reportGone: (owners: readonly string[]) => void): OwnerStorage {
  let known: JsonObject = {}
  let pending: Snapshot | null = null
  let adopted = false
  let left = false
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
    if (left) return false
    return storage.setItem(name, JSON.stringify({ state: withoutRetired(state), version }))
  }

  const adoptNewest = (stored: JsonObject): JsonObject => {
    if (adopted) return stored
    adopted = true
    let next = withoutTabHolders(stored, tab)
    for (const owner of ownersOf(objectAt(stored, DRAFTS_FIELD), objectAt(stored, FILES_FIELD))) {
      if (slotIdsOf(stored, owner).includes(tab)) continue
      const slot = newestSlot(stored, owner, tab)
      if (slot === undefined) continue
      const unit = unitAt(stored, owner, slot)
      next = withSlot(movedOut(next, owner, slot, unit.version), owner, tab, unit)
    }
    return next
  }

  const heldBefore = (owner: string): Unit | undefined => {
    const stored = objectAt(known, VERSIONS_FIELD)[owner]
    const unit: Unit = { draft: objectAt(known, DRAFTS_FIELD)[owner], files: objectAt(known, FILES_FIELD)[owner], version: typeof stored === "string" ? stored : undefined }
    return isEmptyUnit(unit) ? undefined : unit
  }

  const viewOf = (stored: JsonObject) => {
    const drafts: Record<string, JsonValue> = {}
    const files: Record<string, JsonValue> = {}
    const versions: Record<string, JsonValue> = {}
    const others: Record<string, JsonValue> = {}
    const nextOffered = new Map<string, Map<string, Unit>>()
    const lost = new Map<string, Unit>()
    const gone: string[] = []
    const owners = ownersOf(objectAt(stored, DRAFTS_FIELD), objectAt(stored, FILES_FIELD), objectAt(known, DRAFTS_FIELD), objectAt(known, FILES_FIELD))
    for (const owner of owners) {
      const slots = slotIdsOf(stored, owner)
      let shown: Unit | undefined = slots.includes(tab) ? unitAt(stored, owner, tab) : undefined
      const held = heldBefore(owner)
      if (shown === undefined && held !== undefined) {
        const liveElsewhere = slots.some((slot) => unitAt(stored, owner, slot).version === held.version)
        const stillOurs = held.version === undefined || holdersOf(stored, owner)[tab] === held.version
        if (liveElsewhere) shown = held
        else if (stillOurs) {
          shown = held
          lost.set(owner, held)
        } else gone.push(owner)
      }
      if (shown?.draft !== undefined) drafts[owner] = shown.draft
      if (shown?.files !== undefined) files[owner] = shown.files
      if (shown?.version !== undefined) versions[owner] = shown.version
      const theirs = new Map<string, Unit>()
      for (const slot of [...slots].reverse()) {
        if (slot === tab) continue
        const unit = unitAt(stored, owner, slot)
        if (isEmptyUnit(unit)) continue
        if (shown !== undefined && (unit.version === shown.version || sameContent(unit, shown))) continue
        theirs.set(slot, unit)
      }
      if (theirs.size > 0) {
        nextOffered.set(owner, theirs)
        others[owner] = [...theirs].map(([slot, unit]) => offeredDraft(slot, unit))
      }
    }
    offered = nextOffered
    const view = { [DRAFTS_FIELD]: drafts, [FILES_FIELD]: files, [VERSIONS_FIELD]: versions, [SENDS_FIELD]: viewOfSends(objectAt(stored, SENDS_FIELD), tab), [OTHERS_FIELD]: others }
    return { view, lost, gone }
  }

  const markForStorage: MarkSend = (send) => (send.status === "pending" ? { ...withoutSender(send), [SENDER_FIELD]: tab } : withoutSender(send))

  const unitIn = (record: JsonObject, owner: string): Unit => {
    const version = objectAt(record, VERSIONS_FIELD)[owner]
    return { draft: objectAt(record, DRAFTS_FIELD)[owner], files: objectAt(record, FILES_FIELD)[owner], version: typeof version === "string" ? version : undefined }
  }

  const applyChanges = (stored: JsonObject, from: JsonObject, to: JsonObject): JsonObject => {
    let next = stored
    for (const owner of ownersOf(objectAt(from, DRAFTS_FIELD), objectAt(to, DRAFTS_FIELD), objectAt(from, FILES_FIELD), objectAt(to, FILES_FIELD), objectAt(from, VERSIONS_FIELD), objectAt(to, VERSIONS_FIELD))) {
      const before = unitIn(from, owner)
      const after = unitIn(to, owner)
      if (sameUnit(before, after)) continue
      next = withHolder(withSlot(next, owner, tab, after), owner, tab, undefined)
      const claim = claims.get(owner)
      if (claim === undefined) continue
      claims.delete(owner)
      const claimed = [claim.slot, CLOSED_SLOT_PREFIX + claim.slot].find((slot) => sameUnit(unitAt(next, owner, slot), claim.unit))
      if (after.version === claim.unit.version && claimed !== undefined) next = movedOut(next, owner, claimed, claim.unit.version)
    }
    for (const [owner, versions] of sentVersions(objectAt(from, SENDS_FIELD), objectAt(to, SENDS_FIELD))) {
      for (const version of versions) next = consumed(next, owner, version, tab)
    }
    return { ...next, [SENDS_FIELD]: withSendChanges(objectAt(next, SENDS_FIELD), objectAt(from, SENDS_FIELD), objectAt(to, SENDS_FIELD), markForStorage) }
  }

  const overlay = (view: JsonObject, from: JsonObject, to: JsonObject): JsonObject => ({
    ...view,
    [DRAFTS_FIELD]: withRecordChanges(objectAt(view, DRAFTS_FIELD), objectAt(from, DRAFTS_FIELD), objectAt(to, DRAFTS_FIELD)),
    [FILES_FIELD]: withRecordChanges(objectAt(view, FILES_FIELD), objectAt(from, FILES_FIELD), objectAt(to, FILES_FIELD)),
    [VERSIONS_FIELD]: withRecordChanges(objectAt(view, VERSIONS_FIELD), objectAt(from, VERSIONS_FIELD), objectAt(to, VERSIONS_FIELD)),
    [SENDS_FIELD]: withSendChanges(objectAt(view, SENDS_FIELD), objectAt(from, SENDS_FIELD), objectAt(to, SENDS_FIELD), (send) => send),
  })

  const flush = (name: string, current: ReadResult): boolean => {
    if (pending === null) return true
    if (!current.ok) {
      reportSaved(false)
      return false
    }
    const stored = storedSnapshot(current.text).state
    if (!write(name, applyChanges(stored, known, pending.state), pending.version)) {
      reportSaved(false)
      return false
    }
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
    const snapshot = storedSnapshot(current.text)
    const next = change(snapshot.state)
    if (next === null) return false
    if (!write(name, next, snapshot.version)) {
      reportSaved(false)
      return false
    }
    return true
  }

  const settleView = (stored: JsonObject, lost: ReadonlyMap<string, Unit>): JsonObject => {
    let next = stored
    for (const [owner, unit] of lost) {
      if (!slotIdsOf(next, owner).includes(tab)) next = withHolder(withSlot(next, owner, tab, unit), owner, tab, undefined)
    }
    return next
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
      const stored = storedSnapshot(current.text)
      const wasAdopted = adopted
      const state = adoptNewest(stored.state)
      if (!wasAdopted && state !== stored.state) write(name, state, stored.version)
      const { view, lost, gone } = viewOf(state)
      if (pending !== null) {
        pending = { state: overlay(view, known, pending.state), version: pending.version }
      }
      known = view
      if (gone.length > 0) reportGone(gone)
      if (lost.size > 0) rewrite(name, (latest) => settleView(latest, lost))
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
      if (unit === undefined || unit.version === undefined) return false
      const version = unit.version
      return rewrite(key, (stored) => (sameUnit(unitAt(stored, owner, slot), unit) ? consumed(stored, owner, version, tab) : null))
    },
    forget: (owners) => {
      for (const owner of owners) claims.delete(owner)
      known = withoutOwners(known, owners)
      rewrite(key, (stored) => withoutOwners(stored, owners))
    },
    prune: (liveTabs) => {
      rewrite(key, (stored) => withoutClosedTabs(stored, new Set([...liveTabs, tab])))
    },
    leave: () => {
      flush(key, read(key))
      rewrite(key, (stored) => withClosedSlots(withoutTabHolders(stored, tab), tab))
      left = true
    },
  }
}
