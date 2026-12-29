import type { CollectionPatch } from "#shared/app-settings-types.ts"

export interface CollectionCrud<Entry, CreateInput, EntryPatch> {
  create: (input: CreateInput, current: readonly Entry[]) => Entry
  update: (existing: Entry, patch: EntryPatch, current: readonly Entry[]) => Entry
  notFound: (id: string) => Error
}

export function applyCollectionPatch<Entry extends { id: string }, CreateInput, EntryPatch>(
  current: readonly Entry[],
  patch: CollectionPatch<CreateInput, EntryPatch> | undefined,
  crud: CollectionCrud<Entry, CreateInput, EntryPatch>,
): Entry[] | undefined {
  if (patch?.create) return [...current, crud.create(patch.create, current)]
  if (patch?.update) {
    const { id, patch: entryPatch } = patch.update
    const index = current.findIndex((entry) => entry.id === id)
    if (index < 0) throw crud.notFound(id)
    const updated = crud.update(current[index]!, entryPatch, current)
    return [...current.slice(0, index), updated, ...current.slice(index + 1)]
  }
  if (patch?.delete) {
    const removedId = patch.delete.id
    return current.filter((entry) => entry.id !== removedId)
  }
  return undefined
}
